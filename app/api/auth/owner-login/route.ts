import {NextResponse} from 'next/server';import {hashPassword,verifyPassword,needsRehash,DUMMY_PASSWORD_HASH} from '@/lib/password';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';
import {createSession,issueOtp,proveOtp,consumeOtpProof,clearOtpBudget,logActivity,isOwnerEmail,ownerEmail,verifyBootstrapToken} from '@/lib/auth';
import {authRateLimited,sameOriginOk,requestIp} from '@/lib/auth-guard';
import {jsonRoute} from '@/lib/api-error';
import {logEvent} from '@/lib/observability'; // next143
import {ensureOwnerBootstrapColumn} from '@/lib/schema-lock';

/**
 * Dedicated owner login, separate from seller /login + /signup.
 * Owner identity is OWNER_EMAIL from env only (unset = fail closed, this
 * route does nothing). There is NO public status/setup probe: nothing
 * here reveals whether an owner account exists.
 *
 * - login: normal email+password, only for an existing verified account
 *   with role OWNER. Email match alone never grants/promotes owner.
 * - setup (bootstrap): only while no verified OWNER account exists for
 *   OWNER_EMAIL, and only with the one-time OWNER_BOOTSTRAP_TOKEN env
 *   secret (>=32 chars, constant-time compare) + a password the owner
 *   sets. The account stays unverified/non-owner until the emailed code
 *   is verified, so a squatted/unverified row can be reclaimed by the
 *   token holder and nobody can squat the owner password. Once a verified
 *   OWNER exists the token is dead (single-use); remove it from env.
 * - verify: emailed code -> role OWNER + session to /owner.
 * - resend: requires the correct password or the bootstrap token, so
 *   strangers cannot spam codes to the owner mailbox.
 */
const S=z.object({
 action:z.enum(['login','setup','verify','resend']),
 email:z.string().trim().toLowerCase().email().max(254),
 name:z.string().trim().min(2).max(80).optional(),
 password:z.string().min(1).max(200).optional(),
 code:z.string().regex(/^\d{6}$/).optional(),
 bootstrapToken:z.string().min(1).max(500).optional(),
});
const DUMMY_HASH=DUMMY_PASSWORD_HASH; // next142 scrypt dummy, same KDF cost
const invalid=()=>NextResponse.json({error:'Invalid owner email or password.'},{status:401});
const mailFailed=()=>NextResponse.json({error:'The verification email could not be sent. Check SMTP settings and try again.',needsVerify:true},{status:502});

async function sendCode(owner:string){
 try{
  const r=await issueOtp(owner,'verify');
  return NextResponse.json({ok:true,needsVerify:true,cooldown:r.cooldown,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})});
 }catch{return mailFailed()}
}

async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,16384));
 if(!p.success)return NextResponse.json({error:'Check email and password.'},{status:400});
 const {action,email}=p.data;
 const owner=ownerEmail();
 // Split buckets: password/setup attempts must not burn the OTP
 // verify/resend budget (anyone who knows the owner email could
 // otherwise lock the owner out of code entry for 15 minutes), and
 // code guesses must not burn the password budget. Verify is already
 // bounded by the per-code guess cap + delay buckets in lib/auth;
 // resend requires password/token proof + the 30s same-code gap.
 const otpAction=action==='verify'||action==='resend';
 if(await authRateLimited(req,otpAction?'owner-otp':'owner-login',email,otpAction?60:10,15*60_000))
  return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
 // Fail closed when OWNER_EMAIL is unset; never reveal the configured value.
 if(!owner||!isOwnerEmail(email))return invalid();

 // Column ensure first, under the schema lock, fail-closed: the old
 // unlocked ALTER ran AFTER this full-row select (missing column 500'd
 // before the heal) and swallowed its own failure.
 await ensureOwnerBootstrapColumn();
 const user=await prisma.user.findUnique({where:{email:owner}});
 const verifiedOwner=!!user&&!!user.emailVerifiedAt&&user.role==='OWNER';
 // Fail closed: a DB error here must not read as 'no owner exists'
 // and reopen bootstrap. Throw -> jsonRoute 500, retryable.
 const anyOwner=await prisma.user.findFirst({where:{role:'OWNER'},select:{id:true}});
 const pendingBootstrap=!!user&&user.role==='USER'&&!user.emailVerifiedAt&&(user as any).status==='active'&&!!(user as any).ownerBootstrapPendingAt&&!anyOwner;

 if(action==='setup'){
  if(anyOwner||!verifyBootstrapToken(p.data.bootstrapToken))
   return NextResponse.json({error:'Owner setup is not available.'},{status:403});
  const password=p.data.password||'';
  if(password.length<8||Buffer.byteLength(password)>72)
   return NextResponse.json({error:'Set a password of 8+ characters.'},{status:400});
  const passwordHash=await hashPassword(password);
  // Pending state: unverified + non-owner until the emailed code verifies.
  // Overwriting an unverified/non-owner row is safe here because the
  // bootstrap token holder is the operator; it also undoes any squat.
  // Pin under the platform-owners lock (same lock make/remove/verify
  // use): anyOwner was read before bcrypt, so recount inside the lock
  // and pin the exact row snapshot (id+email+role+tokenVersion). A row
  // promoted to OWNER, reset, or re-setup meanwhile is never demoted,
  // unverified, or password-overwritten by this stale write.
  let setupReason='';
  const pinned=await prisma.$transaction(async tx=>{
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'platform-owners'},0))`;
   if(await tx.user.findFirst({where:{role:'OWNER'},select:{id:true}})){setupReason='owner-exists';return 0}
   if(user){
    // Exact snapshot pin (batch62): passwordHash/status/verified/
    // pendingAt too — tokenVersion alone let a password/status change
    // that did not bump tv be silently overwritten by this stale setup.
    const r=await tx.user.updateMany({where:{id:user.id,email:owner,role:{not:'OWNER'},
     passwordHash:user.passwordHash,status:(user as any).status,
     emailVerifiedAt:user.emailVerifiedAt,
     ownerBootstrapPendingAt:(user as any).ownerBootstrapPendingAt,
     tokenVersion:(user as any).tokenVersion} as any,data:{
     name:p.data.name||user.name,passwordHash,role:'USER',status:'active',
     emailVerifiedAt:null,ownerBootstrapPendingAt:new Date(),tokenVersion:{increment:1}} as any});
    if(!r.count){setupReason='pin-lost';return 0}
   }else{
    // No inner catch: a P2002 inside the tx leaves Postgres in aborted
    // state, so returning 0 from the callback asked Prisma to COMMIT
    // an aborted tx (500, not the exact create-race 403). Let it throw
    // to the outer catch below, which maps P2002 -> create-race.
    await tx.user.create({data:{name:p.data.name||'Owner',email:owner,passwordHash,role:'USER',ownerBootstrapPendingAt:new Date()} as any});
   }
   // Burn outstanding platform codes in the SAME tx as the pin: after
   // commit there was a gap where a pre-setup code could still verify
   // against the just-overwritten password/pending state.
   const purged=await tx.otpCode.updateMany({where:{email:owner,purpose:{in:['verify','login','reset']},usedAt:null},data:{usedAt:new Date()}});
   setupReason=`pinned purge=${purged.count}`;
   return 1;
  }).catch((e:any)=>{if(e?.code==='P2002'){setupReason='create-race';return 0}
   logEvent('error','auth.owner_login.bootstrap_setup_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)});throw e});
  if(!pinned){logEvent('error','auth.owner_login.bootstrap_setup_not_applied',{reason:setupReason||'unknown'});
   return NextResponse.json({error:'Owner setup is not available.'},{status:403});}
  logEvent('info','auth.owner_login.bootstrap_setup',{reason:setupReason});
  // Post-commit: the pin already landed. A log write failure must not
  // 500 as if setup failed (retry would re-pin/re-issue confusingly);
  // log exact server-side and still send the code.
  await logActivity(owner,'owner.setup','Owner bootstrap started, awaiting email verification')
   .catch((e:any)=>logEvent('error','auth.owner_login.bootstrap_setup_log_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)}));
  return sendCode(owner);
 }

 if(action==='verify'){
  if(!p.data.code)return NextResponse.json({error:'Enter the 6-digit code.'},{status:400});
  // Prove WITHOUT consuming: consumption, promotion pin and the
  // platform-code purge commit or roll back together. The old flow
  // burned the code in verifyOtp first, then swallowed promotion-tx
  // errors as "invalid code" — a transient DB failure stranded the
  // owner with a dead code and no honest error. Tx failure now logs
  // server-side, answers the same generic invalid (no validity
  // oracle), and the same code stays valid for retry.
  const proof=pendingBootstrap&&user
   ?await proveOtp(owner,'verify',p.data.code,requestIp(req)):null;
  if(!proof||!user)return NextResponse.json({error:'Invalid or expired code.'},{status:400});
  let promotedCount=0;let promoteReason='';
  try{
   promotedCount=await prisma.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'platform-owners'},0))`;
    // Re-check under the same lock owner-admin uses: another owner minted
    // while setup was pending closes bootstrap, even mid-verify.
    if(await tx.user.findFirst({where:{role:'OWNER'},select:{id:true}})){promoteReason='owner-exists';return 0}
    if(!(await consumeOtpProof(tx,proof))){promoteReason='code-consume-lost';return 0}
    // Pin email+passwordHash+status+verified(null)+tokenVersion + the exact pending timestamp: a re-setup
    // (new password, tv bump, fresh pending stamp) between code proof
    // and promotion must not be promoted by the old code. Bump tv on
    // promotion so no pre-promotion token can ever become an owner one.
    // A lost pin throws: rollback un-consumes the code too.
    const r=await tx.user.updateMany({where:{id:user.id,email:owner,role:'USER',
     passwordHash:user.passwordHash,
     emailVerifiedAt:null,status:'active',
     tokenVersion:(user as any).tokenVersion,
     ownerBootstrapPendingAt:(user as any).ownerBootstrapPendingAt} as any,
     data:{emailVerifiedAt:new Date(),role:'OWNER',status:'active',ownerBootstrapPendingAt:null,
      tokenVersion:{increment:1}} as any});
    if(r.count!==1)throw new Error('bootstrap-pin-lost');
    // Purge pin atomic: burn every other outstanding platform code in
    // the SAME tx as promotion (setup already did) — a pre-bootstrap
    // login/reset code must not survive into the owner era.
    const purged=await tx.otpCode.updateMany({where:{email:owner,
     purpose:{in:['verify','login','reset']},usedAt:null},data:{usedAt:new Date()}});
    promoteReason=`promoted purge=${purged.count}`;
    return r.count;
   });
  }catch(e:any){
   // Exact error server-side only (name+Prisma code+message): the client
   // answer stays the generic invalid below, no validity oracle, and
   // the code is not burned (tx rolled back) so retry can succeed.
   logEvent('error','auth.owner_login.bootstrap_promotion_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)});
   await clearOtpBudget(proof).catch(()=>{});
   return NextResponse.json({error:'Invalid or expired code.'},{status:400});
  }
  await clearOtpBudget(proof).catch(()=>{});
  if(!promotedCount){
   logEvent('error','auth.owner_login.bootstrap_promotion_not_applied',{reason:promoteReason||'unknown'});
   return NextResponse.json({error:'Invalid or expired code.'},{status:400});}
  logEvent('info','auth.owner_login.bootstrap_complete',{reason:promoteReason});
  const verified=await prisma.user.findUnique({where:{id:user.id}}).catch((e:any)=>{
   logEvent('error','auth.owner_login.bootstrap_post_commit_read_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)});return null});
  if(!verified||verified.role!=='OWNER'||!verified.emailVerifiedAt||(verified as any).status!=='active')
   return NextResponse.json({error:'Owner setup finished. Sign in with your password.'},{status:409});
  // Post-commit (batch63): promotion + code consumption already
  // committed, so a log/session failure here is NOT a failed verify —
  // the old uncaught throw answered a generic 500, the code was dead,
  // and retry read as "invalid code" with no path forward named.
  // Log exact server-side; session failure answers the honest 409
  // sign-in path (password login works), never ok without a session.
  await logActivity(owner,'owner.verify','Owner email verified; bootstrap complete, remove OWNER_BOOTSTRAP_TOKEN from env')
   .catch((e:any)=>logEvent('error','auth.owner_login.bootstrap_verify_log_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)}));
  try{await createSession(verified)}
  catch(e:any){logEvent('error','auth.owner_login.bootstrap_session_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)});
   return NextResponse.json({error:'Owner setup finished. Sign in with your password.'},{status:409});}
  return NextResponse.json({ok:true,redirect:'/owner'});
 }

 if(action==='resend'){
  // Only someone who knows the password (or holds the bootstrap token
  // while setup is pending) may trigger another code.
  const okPw=!!user&&await verifyPassword(p.data.password||'',user.passwordHash);
  const okToken=pendingBootstrap&&verifyBootstrapToken(p.data.bootstrapToken);
  if(!pendingBootstrap||!user||(!okPw&&!okToken))return invalid();
  return sendCode(owner);
 }

 // action === 'login': normal login for the verified OWNER account only.
 const ok=await verifyPassword(p.data.password||'',user?.passwordHash||DUMMY_HASH);
 if(!user||!ok)return invalid();
 if(!user.emailVerifiedAt){
  if(!pendingBootstrap)return invalid();
  // Bootstrap-created account that has not verified yet (password proven).
  try{
   const r=await issueOtp(owner,'verify');
   return NextResponse.json({error:r.cooldown?'Verify your email first. Your code was already sent and is still valid.':'Verify your email first. Code sent.',needsVerify:true,cooldown:r.cooldown,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})},{status:403});
  }catch{return mailFailed()}
 }
 if(user.role!=='OWNER'||(user as any).status!=='active')return invalid(); // role+verified+active
 if(needsRehash(user.passwordHash))try{await prisma.user.updateMany({where:{id:user.id,passwordHash:user.passwordHash},data:{passwordHash:await hashPassword(p.data.password||'')}})}catch(e:any){logEvent('error','auth.owner_login.rehash_failed',{err:e?.code||''})}
 await createSession(user);
 return NextResponse.json({ok:true,redirect:'/owner'});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
