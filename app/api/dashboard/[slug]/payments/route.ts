import {assertStoreWritable,requireWritableStore} from '@/lib/tenant';
import {readJsonCapped} from '@/lib/capped-body';
// Seller payment providers API. Owner/admin only. Credentials are accepted
// once, encrypted at rest, and NEVER returned (masked status only).
// Saving keys = "keys_saved" (ready-to-connect), not a fake "connected":
// only a verified webhook/charge can mark a provider connected.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireStore,logActivity} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {ALL_PROVIDERS,PROVIDER_META,marketsFromSettings,providerUnavailableReason,providerKeysUnavailableReason,type ProviderId} from '@/lib/markets';
import {CREDENTIAL_FIELDS,REQUIRED_FIELDS,connectionStatuses,credentialsComplete,encryptCredentials,getCredentials} from '@/lib/payment-connections';
import {jsonRoute} from '@/lib/api-error';
import {sharedRateLimited} from '@/lib/auth-guard';
import {passwordReauthError} from '@/lib/password-reauth'; // dec31-next124

async function ctx(slug:string){
  const c=await requireStore(slug);
  if(!c)return{error:NextResponse.json({error:'Not allowed'},{status:403})};
  if(!['owner','admin'].includes(c.role))
    return{error:NextResponse.json({error:'Owner/admin only.'},{status:403})};
  return{c};
}
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
  const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;
  const settings=parseJSON<any>(c!.store.settings,{});
  const {businessCountry}=marketsFromSettings(settings);
  const statuses=await connectionStatuses(c!.store.id);
  const byProvider=Object.fromEntries(statuses.map(s=>[s.provider,s]));
  return NextResponse.json({ok:true,businessCountry,
    codEnabled:settings.codEnabled===undefined?true
      :(settings.codEnabled===true||settings.codEnabled==='true'||settings.codEnabled===1),
    bankTransferEnabled:settings.bankTransferEnabled===true||settings.bankTransferEnabled==='true'||settings.bankTransferEnabled===1,
    bankReady:!!String(settings.bankDetails||'').trim(),
    providers:ALL_PROVIDERS.filter(p=>PROVIDER_META[p].kind==='online').map(p=>({
      provider:p,label:PROVIDER_META[p].label,
      unavailableReason:providerUnavailableReason(p,businessCountry),
      keysUnavailableReason:providerKeysUnavailableReason(p,businessCountry),
      liveCheckout:PROVIDER_META[p].liveCheckout,
      fields:(CREDENTIAL_FIELDS[p]||[]).map(f=>({key:f.key,label:f.label,secret:f.secret})),
      status:byProvider[p]?.status||'ready',
      mode:byProvider[p]?.mode||'live',
      publicLabel:byProvider[p]?.publicLabel||'',
      hasCredentials:!!byProvider[p]?.hasCredentials,
    }))});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
  const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;
  const body:any=await readJsonCapped(req,1048576);
  const provider=String(body?.provider||'') as ProviderId;
  const action=String(body?.action||'save');
  if(!ALL_PROVIDERS.includes(provider)||PROVIDER_META[provider].kind!=='online')
    return NextResponse.json({error:'Unknown provider.'},{status:400});
  const settings=parseJSON<any>(c!.store.settings,{});
  const {businessCountry}=marketsFromSettings(settings);
  const db=(prisma as any).storePaymentConnection;
  // Suspended store: no payment changes at all, disconnect included.
  // (Plan-paused sellers keep disconnect below; save/test stay gated.)
  const __sw=requireWritableStore((c as any)?.store,{suspendedOnly:true});if(!__sw.ok)return NextResponse.json({error:__sw.error,code:__sw.code},{status:__sw.status});
  // Disconnect otherwise always works, even if the provider later became
  // unavailable in the store's country — sellers can always remove keys.
  if(action==='disconnect'){
    // dec31-next124: disconnecting the real provider needs the actor's
    // own password — a hijacked/left-open session alone must not cut
    // off payment confirmation (bank destination next123, store delete
    // next121 already reauth). Before the pending-count probe, so an
    // unauthenticated-password session learns nothing either.
    const denied=await passwordReauthError(req,c!.user,body?.password,'payments-disconnect-reauth');
    if(denied)return denied;
    // No .catch(()=>0): a failed count read as "no unpaid orders" and
    // disconnected without the force warning that protects their payment confirmation.
    const pending=await prisma.order.count({where:{storeId:c!.store.id,paymentMethod:provider,paymentStatus:{in:['awaiting_payment','failed']}}});
    if(pending>0&&body?.force!==true)return NextResponse.json({error:`${pending} unpaid order(s) use ${provider}. Disconnecting stops their payment confirmation. Confirm to force.`,pending},{status:409});
    await db.deleteMany({where:{storeId:c!.store.id,provider}});
    await logActivity(c!.user.email,'store.payments.disconnect',`${slug} ${provider}`);
    return NextResponse.json({ok:true,provider,status:'ready'});
  }
  const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  if(action==='test'){
    if(await sharedRateLimited(null,'payments-test',c!.store.id,10,3600_000))
      return NextResponse.json({error:'Too many test attempts. Try again later.'},{status:429});
    const existing=await getCredentials(c!.store.id,provider); // DB error != "no keys saved"
    if(!existing)return NextResponse.json({error:'Save keys first, then test.'},{status:400});
    // Complete set only (dec29-next77): an incomplete stored set read
    // as "Keys saved and complete" (non-Stripe) and a secret-only
    // Stripe row was marked connected — dashboard claimed connected
    // while checkout refused the same row for missing webhook secret.
    if(!credentialsComplete(provider,existing))
      return NextResponse.json({ok:false,error:'Saved keys are incomplete — save the full set of keys, then test.'},{status:400});
    if(provider==='stripe'){try{const r=await fetch('https://api.stripe.com/v1/balance',{headers:{Authorization:`Bearer ${existing.secretKey}`},signal:AbortSignal.timeout(15_000)});
      // dec31-next129: failure must not ride HTTP 200 (false success for
      // every status-based consumer; owner billing test already 400s).
      // error+message both set: panel reads error on non-200, older
      // clients reading message keep the same copy.
      if(!r.ok)return NextResponse.json({ok:false,error:'Stripe rejected these keys — check you pasted the right secret key. Nothing was changed.',message:'Stripe rejected these keys — check you pasted the right secret key. Nothing was changed.'},{status:400});
      const now=new Date();
      // Pin usable status + count: a disconnect/disable landing during
      // the Stripe ping was reported back as "connected" (and a
      // disabled row resurrected) by the unconditional updateMany.
      const marked=await db.updateMany({where:{storeId:c!.store.id,provider,status:{in:['keys_saved','connected']}},data:{status:'connected',lastVerifiedAt:now}});
      if(marked.count!==1)return NextResponse.json({ok:false,error:'Connection changed while testing — refresh and try again.'},{status:409});
      return NextResponse.json({ok:true,status:'connected',lastVerifiedAt:now.toISOString(),message:'Stripe keys verified with Stripe.'});
     }catch{return NextResponse.json({ok:false,error:'Could not reach Stripe — try again in a moment. Nothing was changed.',message:'Could not reach Stripe — try again in a moment. Nothing was changed.'},{status:502});}}
    return NextResponse.json({ok:true,message:'Keys saved and complete. Live proof comes from the first verified webhook.'});
  }
  if(action!=='save')return NextResponse.json({error:'Unknown action.'},{status:400});
  // Keys-ready: credentials may be saved for any provider that operates
  // in the seller's country. Providers without a live checkout stay out
  // of markets/checkout (lib/markets) until their adapter is enabled —
  // saving keys never makes them chargeable.
  const reason=providerKeysUnavailableReason(provider,businessCountry);
  if(reason)return NextResponse.json({error:reason},{status:400});
  const fields=CREDENTIAL_FIELDS[provider]||[];
  // Present-but-wrong-type is rejected, never coerced (dec29-next77,
  // next76 platform-integrations sibling): String({})='[object Object]'
  // passed the weak-secret length check and saved as a Safepay secret,
  // arrays/numbers coerced through. Absent/null/blank = keep previous,
  // exactly as before; legit strings unchanged.
  const rawCreds=body?.credentials;
  if(rawCreds!==undefined&&rawCreds!==null
    &&(typeof rawCreds!=='object'||Array.isArray(rawCreds)
      ||fields.some(f=>{const v=rawCreds[f.key];
        return v!==undefined&&v!==null&&typeof v!=='string'})))
    return NextResponse.json({error:'Payment keys must be text — paste each key and try again.'},{status:400});
  // No .catch(()=>null): blank fields mean "keep previous" — a failed
  // prev-read silently dropped stored fields from the overwritten connection.
  const prev=await getCredentials(c!.store.id,provider)||{};
  const creds:Record<string,string>={};
  for(const f of fields){
    const v=String(body?.credentials?.[f.key]||'').trim().slice(0,500);
    creds[f.key]=v||prev[f.key]||'';
    if(!creds[f.key])delete creds[f.key];
  }
  // All required fields, webhook secret included where the provider signs
  // webhooks — a half-saved connection must never reach checkout.
  const requiredKeys=REQUIRED_FIELDS[provider]||fields.map(f=>f.key);
  const missing=requiredKeys.find(k=>!creds[k]);
  if(missing){
    const label=fields.find(f=>f.key===missing)?.label||missing;
    return NextResponse.json({error:`Add your ${PROVIDER_META[provider].label} ${label.toLowerCase()}.`},{status:400});
  }
  if(provider==='stripe'&&!/^(sk|rk)_(live|test)_/.test(creds.secretKey||''))
    return NextResponse.json({error:'That does not look like a Stripe secret key.'},{status:400});
  // Webhook-signing secrets are the only proof a "paid" event is real:
  // a short/guessable one lets anyone forge a paid webhook and take
  // goods free. Stripe issues whsec_… (32+ chars after the prefix);
  // other providers' signing secrets must at least be long.
  if(provider==='stripe'&&!/^whsec_[A-Za-z0-9]{16,}$/.test(creds.webhookSecret||''))
    return NextResponse.json({error:'That does not look like a Stripe webhook signing secret (whsec_…). Copy it from Stripe → Developers → Webhooks.'},{status:400});
  const weakSecret=fields.find(f=>f.secret&&creds[f.key]&&creds[f.key].length<8);
  if(weakSecret)
    return NextResponse.json({error:`The ${weakSecret.label.toLowerCase()} looks too short — paste the full value from ${PROVIDER_META[provider].label}.`},{status:400});
  const mode=body?.mode==='test'||/^(sk|rk)_test_/.test(creds.secretKey||'')?'test':'live';
  // dec31-next124: saving/replacing provider keys redirects where card
  // money settles — the actor's own password is required, a hijacked/
  // left-open session alone is not enough. After key validation (a typo
  // in the keys must not burn a reauth attempt), before any mutation.
  const denied=await passwordReauthError(req,c!.user,body?.password,'payments-keys-reauth');
  if(denied)return denied;
  let encrypted:string;
  try{encrypted=encryptCredentials(creds)}
  catch{return NextResponse.json({error:'Payment encryption is not configured on the server yet.'},{status:503})}
  const publicLabel=creds.merchantId||creds.storeId||'';
  await db.upsert({
    where:{storeId_provider:{storeId:c!.store.id,provider}},
    create:{storeId:c!.store.id,provider,status:'keys_saved',mode,encryptedCredentials:encrypted,publicLabel},
    update:{status:'keys_saved',mode,encryptedCredentials:encrypted,publicLabel,lastVerifiedAt:null},
  });
  await logActivity(c!.user.email,'store.payments.keys',`${slug} ${provider} ${mode}`);
  return NextResponse.json({ok:true,provider,status:'keys_saved',mode,publicLabel,liveCheckout:PROVIDER_META[provider].liveCheckout});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
