import {NextResponse} from 'next/server';import {z} from 'zod';
import {logEvent} from '@/lib/observability'; // dec31-next143
import {strictNumber} from '@/lib/validation';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireOwner,logActivity} from '@/lib/auth';
import {sendMail} from '@/lib/mailer';import {escapeHtml} from '@/lib/utils';
import {normalizeMeta,serializeBody,parseAnnouncement} from '@/lib/announcements';
import {normalizePlanName,ensureDefaultPlans} from '@/lib/plans';import {isPlatformOwner} from '@/lib/suspension';import {isOwnerEmail,PLATFORM_OTP_PURPOSES} from '@/lib/owner-role';
import {clearDeletedAccountBlocks} from '@/lib/abuse-guard';
import {validateSetting} from '@/lib/owner-settings';
import {jsonRoute} from '@/lib/api-error';
import {hashPassword,verifyPassword} from '@/lib/password';import {sharedRateLimited} from '@/lib/auth-guard';
import {makePlatformOwner,removePlatformOwner,assertOwnerFresh} from '@/lib/owner-admin';
import {ensureWebhookCreatedByColumn} from '@/lib/schema-lock';
// A suspended/deleted user who was staff/admin on SOMEONE ELSE'S store
// kept live API keys + webhook subscriptions there (createdBy=email;
// v1 auth checks the key + store owner, never the creator's status).
// Own-store keys are gated by owner status / cascade-deleted with the
// store, so only other stores' credentials are revoked here.
async function revokeForeignCredentials(client:any,email:string,ownerId:string){
 await (client as any).apiKey.updateMany({where:{createdBy:email,revokedAt:null,store:{ownerId:{not:ownerId}}},data:{revokedAt:new Date()}});
 await (client as any).webhookSubscription.deleteMany({where:{createdBy:email,store:{ownerId:{not:ownerId}}}});}

// Owner blast with marketing compliance: suppression honoured (recipient-
// scoped, fail-closed), hard recipient cap (refuse, never truncate),
// shared daily campaign budget claimed atomically BEFORE sending
// (rate/count/log), queued idempotent delivery, signed unsubscribe
// footer + one-click headers. Previously this path had no daily cap at
// all — announcement/newsletter blasts could repeat unlimited times.
// Memory-bounded audience load for blasts: resolveAudience stops at
// cap+1 accepted recipients (suppression-filtered per page) instead of
// an unpaged findMany loading every user/subscriber, then cap-checking.
async function blastAudience(kind:'users'|'platform'):Promise<{emails:string[]}|{error:string,status:number}>{
 const {resolveAudience,AudienceTooLargeError}=await import('@/lib/newsletter-campaigns');
 try{return{emails:await resolveAudience(kind)}}
 catch(e:any){
  if(e instanceof AudienceTooLargeError)return{error:e.message,status:413};
  throw e;
 }
}
async function ownerBlast(actor:string,emails:string[],subject:string,bodyHtml:string,bodyText:string,source='blast'){
 const {makeConsentToken}=await import('@/lib/marketing-core');
 const {siteUrl}=await import('@/lib/site-url');
 const {OWNER_CAMPAIGN_MAX_RECIPIENTS,OWNER_CAMPAIGN_MAX_PER_DAY}=await import('@/lib/tenant');
 const {platformSuppressedEmails,claimOwnerCampaignSlot}=await import('@/lib/newsletter-campaigns');
 const {createHash}=await import('node:crypto');
 const unique=[...new Set(emails.map(e=>e.toLowerCase().trim()).filter(e=>e.includes('@')))];
 const suppressed=await platformSuppressedEmails(unique);
 const {canonicalEmailIdentity}=await import('@/lib/email-identity');
 const recipients=unique.filter(e=>!suppressed.has(canonicalEmailIdentity(e))); // canonical suppression set (next57)
 if(!recipients.length)return {error:'This audience has no recipients yet.',status:400};
 if(recipients.length>OWNER_CAMPAIGN_MAX_RECIPIENTS)
  return {error:`Audience has ${recipients.length} recipients — over the ${OWNER_CAMPAIGN_MAX_RECIPIENTS} per-campaign cap. Nothing sent.`,status:413};
 const claimed=await claimOwnerCampaignSlot(actor,`blast recipients=${recipients.length} subject=${subject.slice(0,120)}`);
 if(!claimed)
  return {error:`Campaign limit reached (${OWNER_CAMPAIGN_MAX_PER_DAY} per day across campaigns and blasts). Try tomorrow.`,status:429};
 const day=new Date().toISOString().slice(0,10);
 // Hash covers source/audience + HTML too: changing only the link
 // (bodyText unchanged) must not dedupe as the same blast.
 const blastKey=createHash('sha256').update([day,source,subject,bodyText,bodyHtml].join('\n')).digest('hex').slice(0,24);
 let sent=0,queued=0,failed=0;
 for(const to of recipients){
  const token=makeConsentToken('unsubscribe','',to);
  const page=`${siteUrl()}/newsletter/unsubscribe?t=${token}`;
  const r=await sendMail(to,subject,
   `${bodyHtml}<hr style="border:0;border-top:1px solid #e5e7eb;margin:24px 0 12px"><p style="color:#6b7280;font-size:12px">You are receiving this because you subscribed to Storvia or created a Storvia account. <a href="${page}" style="color:#6b7280">Unsubscribe</a></p>`,
   `${bodyText}\n\nUnsubscribe: ${page}`,
   {queue:true,kind:'newsletter',idempotencyKey:`owner-blast:${blastKey}:${to}`,
    headers:{'List-Unsubscribe':`<${siteUrl()}/api/newsletter/unsubscribe?t=${token}>`,'List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}}).catch(()=>null);
  if((r as any)?.sent)sent++;else if((r as any)?.queued)queued++;else failed++;
 }
 return {sent,queued,failed,recipients:recipients.length,suppressed:unique.length-recipients.length};
}
const S=z.object({action:z.string().max(60),id:z.string().max(100).optional().default(''),
 name:z.string().max(120).optional().default(''),body:z.string().max(5000).optional().default(''),
 price:strictNumber(z.number().min(0).max(10000000).optional().default(0)),productLimit:strictNumber(z.number().int().min(0).max(1000000).optional().default(0)),
 features:z.string().max(1000).optional().default(''),plan:z.string().max(60).optional().default(''),
 key:z.string().max(80).optional().default(''),value:z.string().max(1000).optional().default(''),
 subject:z.string().max(200).optional().default(''),
 level:z.enum(['info','success','warning','critical']).optional().default('info'),
 audience:z.enum(['all','sellers','owner']).optional().default('all'),
 linkUrl:z.string().max(500).optional().default(''),linkLabel:z.string().max(60).optional().default(''),
 pinned:z.boolean().optional().default(false),password:z.string().max(200).optional().default(''),
 startsAt:z.string().max(40).optional().default(''),expiresAt:z.string().max(40).optional().default('')});
async function POSTHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Invalid input.'},{status:400});
 const d=p.data;const actor=owner.email;
 // Fresh-bind EVERY action, not only SENSITIVE: a demoted/suspended/reset
 // owner snapshot could still setting.save, plan.create/update/delete/
 // toggle, store.plan (free plan assign), store.activate, announcement.*
 // and subscriber.delete — silent6/7 fresh-bound the other owner routes,
 // this main route only checked inside the reauth branch.
 const stale0=await assertOwnerFresh(owner);
 if(stale0&&!stale0.ok)return NextResponse.json({error:stale0.error},{status:stale0.status});
 const SENSITIVE=['user.delete','user.suspend','user.makeOwner','user.removeOwner','store.delete','store.suspend','plan.create','plan.update','plan.delete','announcement.email','newsletter.send'];
 if(SENSITIVE.includes(d.action)){
  // Durable bucket: in-memory reset per serverless instance, so a stolen
  // owner session could guess the reauth password far past 20/hour by
  // spreading attempts across instances (newsletter reauth already durable).
  if(await sharedRateLimited(null,'owner-reauth',owner.id,20,3600_000))return NextResponse.json({error:'Too many attempts. Try later.'},{status:429});
  const okPw=!!(owner as any).passwordHash&&await verifyPassword(d.password||'',(owner as any).passwordHash);
  if(!okPw)return NextResponse.json({error:'Enter your owner password to confirm this action.'},{status:401});
  // Reauth was against a snapshot: demoted/suspended/reset since
  // requireOwner must not proceed (make/remove re-check in-tx too).
  const stale=await assertOwnerFresh(owner);
  if(stale&&!stale.ok)return NextResponse.json({error:stale.error},{status:stale.status});
 }
 try{
  switch(d.action){
   case 'user.suspend':case 'user.activate':case 'user.unblock':{ // unblock = activate (unsuspend)
     if(!d.id)return NextResponse.json({error:'User id required.'},{status:400});
     const target=await prisma.user.findUnique({where:{id:d.id}});
     if(!target)return NextResponse.json({error:'User not found.'},{status:404});
     if(d.action==='user.suspend'&&(d.id===owner.id||isPlatformOwner(target as any)||isOwnerEmail(target.email)))
       return NextResponse.json({error:'The platform owner cannot be suspended.'},{status:400});
     const status=d.action==='user.suspend'?'suspended':'active';
     if(status==='suspended'){await ensureWebhookCreatedByColumn();
       try{await revokeForeignCredentials(prisma,target.email,target.id)}
       catch(e:any){logEvent('error','owner.suspend_revoke_failed',{refId:target.id,err:e?.code||'',message:e instanceof Error?e.message:String(e)});
         return NextResponse.json({error:'Could not revoke this user\'s API keys/webhooks on other stores, so they were not suspended. Try again.'},{status:502});}}
     // Conditional write: a target promoted to OWNER between the read
     // above and this write must not be suspended by the stale check.
     const r=await prisma.user.updateMany({where:status==='suspended'
       ?{id:d.id,role:{not:'OWNER'}} as any:{id:d.id},
       data:status==='suspended'?{status,tokenVersion:{increment:1}} as any:{status} as any});
     if(!r.count)return NextResponse.json({error:'The platform owner cannot be suspended.'},{status:400});
     if(status==='suspended')await prisma.otpCode.updateMany({where:{email:target.email,purpose:{in:PLATFORM_OTP_PURPOSES},usedAt:null},data:{usedAt:new Date()}});
     await logActivity(actor,d.action,`${target.email} -> ${status}`);
     return NextResponse.json({ok:true,user:{id:target.id,email:target.email,status}});}
   case 'user.delete':{
     if(!d.id)return NextResponse.json({error:'User id required.'},{status:400});
     if(d.id===owner.id)return NextResponse.json({error:'You cannot delete your own account.'},{status:400});
     const target=await prisma.user.findUnique({where:{id:d.id}});
     if(!target)return NextResponse.json({error:'User not found — it may already be deleted.'},{status:404});
     if(isPlatformOwner(target as any)||isOwnerEmail(target.email))
       return NextResponse.json({error:'The platform owner cannot be deleted.'},{status:400});
     // Owner-deleted emails CAN sign up again (Muzammil, Dec 24 reversal):
     // no blocklist row is written, and any legacy blocks are cleared.
     // Remove OTPs/staff invites, then the user row (stores cascade-delete).
     // Conditional delete inside the transaction: if the target was
     // promoted to OWNER after the read above, nothing is deleted
     // (the throw rolls back the OTP/staff cleanup too).
     // Capture slug/domain/blob state before the cascade so deletion
     // cleanup (slug reservation, domain detach, CDN purge) can run.
     const {captureStoreForDelete,cleanupDeletedStore,writeSlugReservationMarkers,assertCapturesFresh}=await import('@/lib/store-delete');
     await ensureWebhookCreatedByColumn();
     const ownedStores=await prisma.store.findMany({where:{ownerId:target.id},select:{id:true}});
     const captures=(await Promise.all(ownedStores.map(s=>captureStoreForDelete(s.id))))
       .filter(Boolean) as any[];
     await prisma.$transaction(async tx=>{
       // Slug-claim lock FIRST, before the owned-store reread: create and
       // rename hold this lock across their insert/write, so a store
       // created after the capture list cannot commit between the reread
       // below and writeSlugReservationMarkers taking the lock — that
       // gap cascade-deleted the new store with no marker/detach/purge.
       await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'storvia:slug-claim'}))`;
       // Reread owned stores inside the tx, fail closed on any drift:
       // a store created after the capture list would cascade-delete
       // with NO slug marker/domain detach/blob purge. Exact set match
       // or nothing deletes (retry recaptures).
       const nowOwned=await tx.store.findMany({where:{ownerId:target.id},select:{id:true}});
       const capturedIds=new Set(captures.map((c:any)=>c.storeId));
       if(nowOwned.length!==capturedIds.size||nowOwned.some((st:any)=>!capturedIds.has(st.id)))
         throw Object.assign(new Error('Stores changed while deleting. Try again.'),{code:'STORE_CHANGED'});
       // Slug markers atomic with the cascade delete (same tx + slug
       // lock): a marker failure rolls back, never frees the slugs.
       await writeSlugReservationMarkers(tx,captures,actor);
       await assertCapturesFresh(tx,captures,actor);
       await tx.otpCode.deleteMany({where:{email:target.email,purpose:{in:PLATFORM_OTP_PURPOSES}}});
       await tx.staff.deleteMany({where:{email:target.email}});
       await revokeForeignCredentials(tx,target.email,target.id);
       const del=await tx.user.deleteMany({where:{id:target.id,role:{not:'OWNER'}} as any});
       if(!del.count)throw new Error('owner-protected');
     },{maxWait:15_000,timeout:60_000}).catch((e:any)=>{if(e?.message==='owner-protected')throw Object.assign(new Error('The platform owner cannot be deleted.'),{ownerProtected:true});
       if(e?.code==='STORE_CHANGED')throw Object.assign(new Error(e.message),{storeChanged:true});throw e});
     await clearDeletedAccountBlocks().catch(()=>{});
     for(const cap of captures)await cleanupDeletedStore(cap,actor,{markerWritten:true})
      .catch((e:any)=>{logEvent('error','owner.store_cleanup_failed',{slug:cap.slug,err:e?.code||'',message:e instanceof Error?e.message:String(e)});return[]});
     await logActivity(actor,d.action,`${target.email} deleted — email can sign up again, trial resumes (no reset)`);
     return NextResponse.json({ok:true,deleted:target.email});}
   // Primary-only make/remove with cap + conditional write + token bump
   // (lib/owner-admin.ts); password reauth already enforced above.
   case 'user.makeOwner':{
     const r=await makePlatformOwner(owner,d.id);
     if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
     if(r.already)return NextResponse.json({error:'Already an owner.'},{status:400});
     await logActivity(actor,d.action,r.email);break}
   case 'user.removeOwner':{
     const r=await removePlatformOwner(owner,d.id);
     if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
     await logActivity(actor,d.action,r.email);break}
   case 'store.suspend':case 'store.activate':case 'store.delete':{
     const st=await prisma.store.findUnique({where:{id:d.id}});
     if(!st)return NextResponse.json({error:'Store not found — it may already be deleted.'},{status:404});
     if(d.action==='store.delete'){const {deleteStoreCleanly}=await import('@/lib/store-delete');
       await deleteStoreCleanly(d.id,actor);}
     else await prisma.store.update({where:{id:d.id},data:{status:d.action==='store.suspend'?'suspended':'active'} as any});
     break}
   case 'store.plan':{const name=normalizePlanName(d.plan);if(!name)return NextResponse.json({error:'Choose a plan.'},{status:400});await ensureDefaultPlans();
     const pl=await prisma.plan.findUnique({where:{name}});
     if(!pl||!pl.active)return NextResponse.json({error:`Plan "${name}" does not exist or is inactive.`},{status:400});
     await prisma.store.update({where:{id:d.id},data:{plan:name} as any});break}
   case 'plan.create':{const name=normalizePlanName(d.name);
     if(!name)return NextResponse.json({error:'Plan name is required (letters/numbers).'},{status:400});
     if(await prisma.plan.findUnique({where:{name}}))return NextResponse.json({error:`Plan "${name}" already exists — edit it below.`},{status:409});
     await prisma.plan.create({data:{name,price:d.price,productLimit:0,features:d.features.trim()}});break}
   case 'plan.update':{const name=normalizePlanName(d.name);
     if(!d.id||!name)return NextResponse.json({error:'Plan name is required.'},{status:400});
     const cur=await prisma.plan.findUnique({where:{id:d.id}});
     if(!cur)return NextResponse.json({error:'Plan not found.'},{status:404});
     const clash=name!==cur.name?await prisma.plan.findUnique({where:{name}}):null;
     if(clash)return NextResponse.json({error:`Plan "${name}" already exists.`},{status:409});
     await prisma.$transaction(async tx=>{
       await tx.plan.update({where:{id:d.id},data:{name,price:d.price,productLimit:0,features:d.features.trim()}});
       if(name!==cur.name)await tx.store.updateMany({where:{plan:cur.name} as any,data:{plan:name} as any});
     });break}
   case 'plan.toggle':{const pl=await prisma.plan.findUnique({where:{id:d.id}});if(!pl)return NextResponse.json({error:'Plan not found.'},{status:404});
     // CAS on the value read: two parallel toggles both wrote !active
     // from the same stale read (net one flip, both reported ok).
     const r=await prisma.plan.updateMany({where:{id:d.id,active:pl.active},data:{active:!pl.active}});
     if(!r.count)return NextResponse.json({error:'Plan just changed. Refresh and retry.'},{status:409});break}
   case 'plan.delete':{const pl=await prisma.plan.findUnique({where:{id:d.id}});
     if(!pl)return NextResponse.json({error:'Plan not found.'},{status:404});
     await ensureDefaultPlans();
     await prisma.$transaction(async tx=>{
       await tx.store.updateMany({where:{plan:pl.name} as any,data:{plan:'trial'} as any});
       await tx.plan.delete({where:{id:d.id}});
     });break}
   case 'announcement.create':
   case 'announcement.update':{
     const title=d.name.trim();if(!title)return NextResponse.json({error:'Announcement title is required.'},{status:400});
     const meta=normalizeMeta(d);
     // Present-but-unparseable schedule date must reject, not normalise
     // to '' (dec29-next76): a scheduled announcement went live at once
     // and an expiring one never expired. Blank = no schedule, as before.
     if(d.startsAt.trim()&&!meta.startsAt)return NextResponse.json({error:'Start time is not a valid date.'},{status:400});
     if(d.expiresAt.trim()&&!meta.expiresAt)return NextResponse.json({error:'Expiry time is not a valid date.'},{status:400});
     if(meta.startsAt&&meta.expiresAt&&meta.expiresAt<=meta.startsAt)return NextResponse.json({error:'Expiry must be after the start time.'},{status:400});
     if(d.linkUrl.trim()&&!meta.linkUrl)return NextResponse.json({error:'Button link must be an internal /path or an https:// URL.'},{status:400});
     const data={title,body:serializeBody(d.body,meta)};
     if(d.action==='announcement.create')await prisma.announcement.create({data});
     else{const ex=await prisma.announcement.findUnique({where:{id:d.id}});if(!ex)return NextResponse.json({error:'Announcement not found.'},{status:404});
       await prisma.announcement.update({where:{id:d.id},data});}
     break}
   case 'announcement.toggle':{const a=await prisma.announcement.findUnique({where:{id:d.id}});if(!a)return NextResponse.json({error:'Announcement not found.'},{status:404});
     const r=await prisma.announcement.updateMany({where:{id:d.id,active:a.active},data:{active:!a.active}});
     if(!r.count)return NextResponse.json({error:'Announcement just changed. Refresh and retry.'},{status:409});break}
   case 'announcement.delete':{const r=await prisma.announcement.deleteMany({where:{id:d.id}});if(!r.count)return NextResponse.json({error:'Announcement not found.'},{status:404});break}
   case 'announcement.email':{
     const row=await prisma.announcement.findUnique({where:{id:d.id}});
     if(!row)return NextResponse.json({error:'Announcement not found.'},{status:404});
     const a=parseAnnouncement(row);
     const aud=await blastAudience('users');
     if('error' in aud)return NextResponse.json({error:aud.error},{status:aud.status});
     const html=`<div style="font-family:sans-serif"><h2>${escapeHtml(a.title)}</h2><p>${escapeHtml(a.body).replace(/\n/g,'<br>')}</p>${a.linkUrl?`<p>${escapeHtml(a.linkUrl)}</p>`:''}<p style="color:#6b7280">— Storvia</p></div>`;
     const r=await ownerBlast(actor,aud.emails,a.title,html,`${a.title}\n\n${a.body}`,'announcement:'+a.id);
     if('error' in r)return NextResponse.json({error:r.error},{status:(r as any).status||413});
     await logActivity(actor,d.action,`id=${a.id} sent=${r.sent} queued=${r.queued} failed=${r.failed} recipients=${r.recipients}`);
     return NextResponse.json({ok:true,...r});
   }
   case 'setting.save':{ // allowlist only: arbitrary keys could overwrite mail/integration/billing config rows
     const v=validateSetting(d.key,d.value);
     if(!v.ok)return NextResponse.json({error:v.error},{status:400});
     await prisma.platformSetting.upsert({where:{key:d.key},update:{value:v.value},create:{key:d.key,value:v.value}});
     await logActivity(actor,'setting.save',d.key); // audit key only, never the value
     return NextResponse.json({ok:true});}
   case 'newsletter.send':{
     const aud=await blastAudience('platform');
     if('error' in aud)return NextResponse.json({error:aud.error},{status:aud.status});
     const html=`<div style="font-family:sans-serif">${escapeHtml(d.body).replace(/\n/g,'<br>')}</div>`;
     const r=await ownerBlast(actor,aud.emails,d.subject||'Storvia news',html,d.body,'newsletter:platform');
     if('error' in r)return NextResponse.json({error:r.error},{status:(r as any).status||413});
     await logActivity(actor,d.action,`sent=${r.sent} queued=${r.queued} failed=${r.failed} recipients=${r.recipients}`);
     return NextResponse.json({ok:true,...r});
   }
   case 'subscriber.delete':{const sub=await prisma.subscriber.findUnique({where:{id:d.id}});if(!sub)return NextResponse.json({error:'Subscriber not found.'},{status:404});
     // Deleting an unsubscribed platform row would erase the only
     // suppression record and re-enable owner campaigns to them.
     // Suppression clears only via their fresh confirm, never deletion.
     if(sub.status!=='subscribed'&&sub.status!=='pending')
      return NextResponse.json({error:'This address unsubscribed. The suppression record must be kept; it clears only if they re-subscribe and confirm.'},{status:409});
     // Pin the checked status in the delete: an unsubscribe landing
     // between read and delete must not lose its suppression row
     // (dashboard subscriber delete was pinned in silent10; owner wasn't).
     const r=await prisma.subscriber.deleteMany({where:{id:d.id,status:{in:['subscribed','pending']}}});
     if(!r.count)return NextResponse.json({error:'This address unsubscribed. The suppression record must be kept; it clears only if they re-subscribe and confirm.'},{status:409});break}
   default:return NextResponse.json({error:'Unknown action.'},{status:400});
  }
 }catch(e:any){
   if(e?.storeChanged)return NextResponse.json({error:'Stores changed while deleting. Nothing was deleted — try again.'},{status:409});
   if(e?.ownerProtected)return NextResponse.json({error:'The platform owner cannot be deleted.'},{status:400});
   return NextResponse.json({error:'Could not complete action.'},{status:400})}
 await logActivity(actor,d.action,d.id||d.name||d.key);
 return NextResponse.json({ok:true});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
