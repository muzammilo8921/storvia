// Owner plan-billing server wiring: Prisma deps for lib/billing.ts core and
// the Stripe subscription adapter. Owner billing is Stripe ONLY: sellers
// pay their Storvia plan by Stripe subscription on the owner's Stripe
// account. Stripe does not onboard Pakistan-registered businesses, so the
// owner needs a supported-country Stripe account — this is stated in the
// provider label and must never be sold as "works from Pakistan".
// Legacy safepay/payfast/bank_transfer credentials/payments are ignored
// for new checkouts (historical pending rows can only be rejected by the
// owner, never verified into a plan); no new connection/checkout/webhook
// accepts them. Plan state changes only from signed Stripe webhooks (or
// owner verification of a Stripe pending row) — never a browser redirect.
import {prisma} from './prisma';
import {encryptCredentials,decryptCredentials,verifyStripeSignature,expireStripeCheckoutSession,credentialsComplete} from './payment-connections';
import {planRecordFromStore,trialEndsAt,type PlanRecord} from './plan-state';
import {claimWebhookEventFenced,markWebhookEvent} from './payment-webhook-claim';
import {sendMail} from './mailer';import {formatMoney} from './markets';import {escapeHtml} from './utils';import {siteUrl} from './site-url';
import {mutatePlatformSetting,clearPlatformSetting} from './platform-setting-cas';
import type {BillingDeps,BillingProviderId,NormalizedPaymentEvent,PlanId,ProviderAdapter} from './billing';

export const BILLING_PROVIDERS:{id:BillingProviderId;label:string;fields:{key:string;label:string}[];hosted:boolean}[]=[
 {id:'stripe',label:'Stripe subscription (supported-country account only — not Pakistan)',hosted:true,fields:[{key:'secretKey',label:'Secret key'},{key:'webhookSecret',label:'Webhook signing secret'}]},
];
const ENV_KEYS:Partial<Record<BillingProviderId,Record<string,string>>>={
 stripe:{secretKey:'STRIPE_SECRET_KEY',webhookSecret:'STRIPE_WEBHOOK_SECRET'},
};
const settingKey=(p:string)=>`billing:provider:${p}`;
export const stripeMode=(k='')=>/_test_/.test(k)?'test':'live';
// No catch-to-null: a failed credentials read read as "not test-blocked"
// and, if the adapter read then succeeded, minted a test-mode checkout
// in production whose webhook is rejected (paid test card, no plan).
export const stripeTestBlocked=async()=>{const c=await ownerProviderCredentials('stripe');return !!c&&stripeMode(c.secretKey)==='test'&&process.env.NODE_ENV==='production'&&process.env.STRIPE_BILLING_ALLOW_TEST!=='1';};

/** Complete Stripe credentials only. Any other provider returns null:
 *  owner billing is Stripe-only even if legacy keys are still stored. */
export async function ownerProviderCredentials(provider:BillingProviderId):Promise<Record<string,string>|null>{
 if(provider!=='stripe')return null;
 // No catch-to-null: a failed saved-credentials read fell through to
 // ENV keys, resurrecting rotated-away credentials for webhook
 // verification/checkout. Throw — webhook 401s for provider retry,
 // checkout reports not-connected; env-only setups unaffected (row
 // query succeeds with null).
 const row=await prisma.platformSetting.findUnique({where:{key:settingKey(provider)}});
 if(row?.value){const c=decryptCredentials(row.value);
  if(credentialsComplete(provider,c))return c;
  // Saved-but-undecryptable/incomplete is not "nothing saved": falling
  // through resurrected ENV Stripe keys for webhook verification and
  // checkout (same class as the read-failure fix above). Throw —
  // webhook 401s for retry, checkout reports not-connected, and
  // re-saving full keys in Owner Settings is the recovery path.
  throw new Error('Saved Stripe keys could not be decrypted. Re-save them in Owner Settings.');}
 const env=ENV_KEYS[provider];if(!env)return null;
 const out:Record<string,string>={};
 for(const [k,name] of Object.entries(env))if(process.env[name])out[k]=process.env[name] as string;
 return credentialsComplete(provider,out)?out:null;
}
/** Masked status only — safe for the owner browser. Never returns values. */
export async function ownerProviderStatuses(){
 return Promise.all(BILLING_PROVIDERS.map(async p=>{
  // No catch-to-null: a failed read claimed connected:false/mode:'live'/
  // source:'none' for saved test keys; callers already degrade honestly.
  const creds=await ownerProviderCredentials(p.id);
  const row=await prisma.platformSetting.findUnique({where:{key:settingKey(p.id)}});
  return{id:p.id,label:p.label,hosted:p.hosted,fields:p.fields.map(f=>f.label),
   fieldKeys:p.fields.map(f=>f.key),
   // Honest status: keys saved != verified live. Only a signed webhook
   // proves the provider; hosted checkout is code-live once keys complete.
   connected:!!creds,keysSaved:!!creds,mode:creds?.secretKey?.includes('_test_')?'test':'live',
   source:creds?(row?.value&&credentialsComplete(p.id,decryptCredentials(row.value))?'saved':'env'):'none',savedConfigured:!!row?.value,envConfigured:!!(process.env.STRIPE_SECRET_KEY&&process.env.STRIPE_WEBHOOK_SECRET)};
 }));
}
export async function saveOwnerProviderCredentials(provider:BillingProviderId,values:Record<string,string>){
 if(provider!=='stripe')throw new Error('Owner billing is Stripe only. Other providers cannot be connected.');
 const spec=BILLING_PROVIDERS[0];
 // Present-but-wrong-type is rejected, never coerced (dec29-next77,
 // next76 sibling; route zod is not the only caller contract):
 // secretKey:['sk_live_…'] coerced through the shape regex and saved.
 if(!values||typeof values!=='object'||Array.isArray(values)
   ||spec.fields.some(f=>{const v=(values as any)[f.key];
     return v!==undefined&&v!==null&&typeof v!=='string'}))
  throw new Error('Stripe keys must be text. Reload and try again.');
 // CAS mutation (dec29-next54): read-modify-write upsert let a save
 // racing a clear/rotate resurrect the old secret from its stale
 // blank-means-keep prev. On a CAS miss prev is re-read fresh, so a
 // cleared secret stays cleared and blank-keep fails validation.
 // No catch-to-null on the read itself: a failed read claimed fields
 // were missing (mutatePlatformSetting throws it through).
 await mutatePlatformSetting(settingKey(provider),raw=>{
 const prev=(raw?decryptCredentials(raw):null)||{};
 const clean:Record<string,string>={};
 for(const f of spec.fields)clean[f.key]=String(values[f.key]||'').trim().slice(0,500)||prev[f.key]||'';
 if(prev.secretKey&&stripeMode(clean.secretKey)!==stripeMode(prev.secretKey)&&!String(values.webhookSecret||'').trim())
  throw new Error('Mode changed: paste the matching webhook signing secret too.');
 if(!credentialsComplete(provider,clean)){
  const missing=spec.fields.filter(f=>!clean[f.key]).map(f=>f.label);
  throw new Error(`Add: ${missing.join(', ')}.`);
 }
 if(!/^(sk|rk)_(test|live)_/.test(clean.secretKey||''))
  throw new Error('Stripe secret key must start with sk_test_, sk_live_ or rk_.');
 if(clean.webhookSecret&&!/^whsec_/.test(clean.webhookSecret))
  throw new Error('Stripe webhook secret must start with whsec_.');
 return encryptCredentials(clean);
 });
}
export async function clearOwnerProviderCredentials(provider:BillingProviderId){
 // Allowed for legacy providers too: disconnecting is how stored legacy
 // keys get cleaned up. It never enables a non-Stripe checkout.
 // CAS delete (dec29-next54): a concurrent blank-keep save must not
 // resurrect the cleared keys after this returns.
 await clearPlatformSetting(settingKey(provider));
}
/** Honest connection test: Stripe read-only balance ping. */
export async function testOwnerProvider(provider:BillingProviderId):Promise<{ok:boolean;message:string}>{
 if(provider!=='stripe')return{ok:false,message:'Owner billing is Stripe only.'};
 let creds:Record<string,string>|null;
 try{creds=await ownerProviderCredentials(provider)}
 catch{return{ok:false,message:'Could not read saved Stripe keys. Try again before re-entering them.'}}
 if(!creds)return{ok:false,message:'Not connected. Add Stripe keys first.'};
 try{
  const r=await fetch('https://api.stripe.com/v1/balance',
   {headers:{Authorization:`Bearer ${creds.secretKey}`},signal:AbortSignal.timeout(15_000)});
  if(r.ok)return{ok:true,message:`Stripe keys verified (${(creds.secretKey||'').includes('_test_')?'test':'live'} mode). Webhook events needed: invoice.paid, invoice.payment_failed, customer.subscription.deleted, charge.refunded.`};
  return{ok:false,message:'Stripe rejected these keys. Check and save again.'};
 }catch{return{ok:false,message:'Could not reach Stripe. Try again.'};}
}
export async function auditBilling(actorType:string,actorId:string|null,storeId:string|null,action:string,detail:Record<string,unknown>){
 try{await (prisma as any).auditLog.create({data:{actorType,actorId,storeId,action,detail:JSON.stringify(detail).slice(0,1000)}})}catch{}
}

function storePlanData(rec:PlanRecord,planId:PlanId|null){
 return{...(planId?{plan:planId,planId}:{}),planStatus:rec.status,
  trialStartedAt:rec.trialStartedAt,currentPeriodEndsAt:rec.currentPeriodEndsAt,
  paymentPending:rec.paymentPending,paymentPendingSince:rec.paymentPendingSince,pausedAt:rec.pausedAt};
}
export async function sendInvoiceEmail(storeId:string,invoice:any){
 const store=await prisma.store.findUnique({where:{id:storeId},
  include:{owner:{select:{email:true,name:true,emailVerifiedAt:true}}}}).catch(()=>null) as any;
 if(!store?.owner?.email||!store.owner.emailVerifiedAt)return; // next116: invoice mail verified inbox only
 const amount=formatMoney(invoice.amountMinor,invoice.currency); // exponent-aware, not /100
 const day=(d:any)=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
 const link=`${siteUrl()}/dashboard/${store.slug}/settings/billing/invoice/${invoice.id}`;
 const text=`Payment received for ${store.name}. Invoice ${invoice.number}: Storvia ${invoice.planId} plan, ${amount}, ${day(invoice.periodStartsAt)} to ${day(invoice.periodEndsAt)}. View invoice: ${link}`;
 await sendMail(store.owner.email,`Storvia invoice ${invoice.number} — ${store.name}`,
  `<div style="font-family:sans-serif"><h2>Payment received</h2><p>${escapeHtml(text)}</p></div>`,text);
}
const webhookClaimFences=new Map<string,number>();
export const billingDeps:BillingDeps={
 async recordWebhookEvent(provider,event){
  const claim=await claimWebhookEventFenced(`billing:${provider}`,event.providerEventId,event.type);
  // Fence this delivery's claim so a stale handler cannot mark the event
  // over a retry that took the claim over (see payment-webhook-claim).
  webhookClaimFences.set(`${provider}:${event.providerEventId}`,claim.fence);
  return claim.result;
 },
 async markWebhookDone(provider,id){
  const fence=webhookClaimFences.get(`${provider}:${id}`);
  webhookClaimFences.delete(`${provider}:${id}`);
  await markWebhookEvent(`billing:${provider}`,id,'processed',fence);},
 async markWebhookFailed(provider,id){
  const fence=webhookClaimFences.get(`${provider}:${id}`);
  webhookClaimFences.delete(`${provider}:${id}`);
  await markWebhookEvent(`billing:${provider}`,id,'failed',fence);},
 async getPlanRecord(storeId){
  const store=await prisma.store.findUnique({where:{id:storeId}});
  if(!store)throw new Error('Store not found');
  return planRecordFromStore(store as any);
 },
 async savePlanRecord(storeId,rec,planId){
  // dec29-next75: CAS on the period end the transition was computed from
  // (cancelled/failed retain it). The unconditional update let a stale
  // failed/cancelled webhook overwrite a concurrently verified/assigned
  // extension with the old shorter period. A miss throws — the webhook
  // is marked failed and the provider retry re-reads the fresh record.
  const r=await (prisma.store as any).updateMany({
   where:{id:storeId,currentPeriodEndsAt:rec.currentPeriodEndsAt??null},
   data:storePlanData(rec,planId)});
  if(r.count!==1)throw new Error('Plan state changed. Retry.');
 },
 async applyVerifiedPayment(a){
  if(a.provider!=='stripe')throw new Error('Owner billing is Stripe only.');
  let invoiceCreated:any=null;
  await prisma.$transaction(async tx=>{
   const db:any=tx;
   const existing=await db.payment.findUnique({where:{provider_providerRef:{provider:a.provider,providerRef:a.providerRef}}});
   // dec29-next75: allowlist, not denylist — an unknown/corrupt status
   // ('processing', 'pending ', …) fell through and verified.
   if(existing&&!['pending','verified','refunded','partially_refunded'].includes(existing.status))
    throw new Error('Payment not pending');
   if(existing&&(existing.storeId!==a.storeId||existing.planId!==a.planId||existing.amountMinor!==a.amountMinor||existing.currency!==a.currency))throw new Error('Payment reference mismatch');
   // Replay of an already-verified payment (webhook redelivery after the
   // mark-done write failed, owner re-verify): never extend the period a
   // second time. Only backfill a missing invoice from the ORIGINAL period.
   if(existing&&['verified','refunded','partially_refunded'].includes(existing.status)&&existing.periodEndsAt){
    const inv=await db.invoice.findUnique({where:{paymentId:existing.id}});
    if(!inv)invoiceCreated=await db.invoice.create({data:{storeId:a.storeId,paymentId:existing.id,
     number:`SV-${existing.id.slice(-10).toUpperCase()}`,planId:existing.planId,
     amountMinor:existing.amountMinor,currency:existing.currency,
     periodStartsAt:existing.periodStartsAt||a.periodStartsAt,periodEndsAt:existing.periodEndsAt}});
    return;
   }
   // dec29-next75: CAS on pending — a reject/supersede landing between
   // the read above and this write was overwritten back to verified and
   // the plan granted anyway. A miss rolls the whole tx back.
   let payment:any;
   if(existing){
    const won=await db.payment.updateMany({where:{id:existing.id,status:'pending'},
     data:{status:'verified',verifiedAt:new Date(),periodStartsAt:a.periodStartsAt,periodEndsAt:a.periodEndsAt,...(a.altRef?{providerAltRef:a.altRef}:{})}});
    if(won.count!==1)throw new Error('Payment not pending');
    payment={...existing,status:'verified'};
   }else payment=await db.payment.create({data:{storeId:a.storeId,planId:a.planId,provider:a.provider,providerRef:a.providerRef,
       providerAltRef:a.altRef||null,
       amountMinor:a.amountMinor,currency:a.currency,status:'verified',verifiedAt:new Date(),
       periodStartsAt:a.periodStartsAt,periodEndsAt:a.periodEndsAt}});
   // One verified payment settles the queue: other pending claims for this
   // store are superseded so a stale claim can never extend a second month.
   await db.payment.updateMany({where:{storeId:a.storeId,status:'pending',id:{not:payment.id}},
    data:{status:'superseded'}});
   const inv=await db.invoice.findUnique({where:{paymentId:payment.id}});
   if(!inv)invoiceCreated=await db.invoice.create({data:{storeId:a.storeId,paymentId:payment.id,
    number:`SV-${payment.id.slice(-10).toUpperCase()}`,planId:a.planId,amountMinor:a.amountMinor,
    currency:a.currency,periodStartsAt:a.periodStartsAt,periodEndsAt:a.periodEndsAt}});
   // dec29-next75: never shorten a period extended since the record was
   // read (concurrent assign/renewal). periodStartsAt is max(now, old
   // period end), so a stored end past it means newer paid time landed;
   // miss = throw, tx rolls back, webhook/owner retry recomputes fresh.
   const sw=await (tx.store as any).updateMany({
    where:{id:a.storeId,OR:[{currentPeriodEndsAt:null},
     {currentPeriodEndsAt:{lte:a.periodStartsAt}}]},
    data:storePlanData(a.planRecord,a.planId)});
   if(sw.count!==1)throw new Error('Plan state changed. Retry.');
  });
  // Receipt email only when the invoice is first created (webhook replays
  // and owner re-verify never re-send). Best-effort: payment already saved.
  if(invoiceCreated)await sendInvoiceEmail(a.storeId,invoiceCreated).catch(()=>{});
 },
 async recordRefund(a){
  const db:any=prisma;
  // No .catch(()=>null): a failed lookup read as "no such payment", the
  // refund was dropped and the webhook still marked done (no retry).
  // dec29-next75: only a verified payment can be refunded — the old
  // unconditional write flipped pending/rejected rows to (partially_)
  // refunded and manufactured refundedMinor. CAS on status+refundedMinor
  // as read with recompute on a miss: concurrent partial refunds summed
  // by overwriting each other (lost update). Exhausted retries throw so
  // the webhook is marked failed and redelivered, never silently dropped.
  for(let attempt=0;attempt<3;attempt++){
   const row=await db.payment.findFirst({where:{provider:a.provider,
    OR:[{providerRef:a.providerRef},{providerAltRef:a.providerRef}]}});
   if(!row)return;
   if(!['verified','partially_refunded'].includes(row.status))return;
   const refundedMinor=Math.min(row.amountMinor,(row.refundedMinor||0)+a.amountMinor);
   const won=await db.payment.updateMany({
    where:{id:row.id,status:row.status,refundedMinor:row.refundedMinor||0},
    data:{refundedMinor,
     status:refundedMinor>=row.amountMinor?'refunded':'partially_refunded'}});
   if(won.count===1)return;
  }
  throw new Error('Refund state changed. Retry.');
 },
 async saveCheckoutSession(a){
  // Binding ref = Stripe subscription id; it must stay valid for every
  // monthly renewal invoice, so no expiry is stamped on it.
  const prev=await (prisma as any).checkoutSession.findUnique({where:{provider_providerRef:{provider:a.provider,providerRef:a.providerRef}}});
  if(prev){if(prev.storeId!==a.storeId||prev.planId!==a.planId)throw new Error('Binding mismatch');return;}
  await (prisma as any).checkoutSession.create({data:{storeId:a.storeId,planId:a.planId,provider:a.provider,providerRef:a.providerRef,status:'created',expiresAt:null}});
 },
 async findCheckoutSession(provider,providerRef){
  // Throw on DB error (webhook 500 -> provider retry), never null:
  // null reads as "unbound" and a real payment/refund is dropped.
  const row=await (prisma as any).checkoutSession.findUnique({where:{provider_providerRef:{provider,providerRef}}});
  return row?{storeId:row.storeId,planId:row.planId as PlanId}:null;
 },
 async findPaymentByProviderRef(provider,providerRef){
  const row=await (prisma as any).payment.findFirst({where:{provider,
   OR:[{providerRef},{providerAltRef:providerRef}]}});
  return row?{storeId:row.storeId,planId:row.planId as PlanId,amountMinor:row.amountMinor,currency:row.currency,refundedMinor:row.refundedMinor||0}:null;
 },
 async audit(action,storeId,detail){await auditBilling('system',null,storeId||null,action,detail);},
};

/** Period for a verified payment: extends, never shortens trial/paid time. */
export function nextPeriod(rec:PlanRecord,periodDays:number,now=new Date()){
 const currentEnd=rec.currentPeriodEndsAt??trialEndsAt(rec);
 const startsAt=currentEnd&&currentEnd>now?currentEnd:now;
 return{periodStartsAt:startsAt,periodEndsAt:new Date(startsAt.getTime()+periodDays*86400_000)};
}

/** Stripe subscription adapter — the only owner billing adapter.
 *  Checkout mode=subscription with a monthly recurring price built from
 *  the catalogue amount. The plan is granted ONLY by invoice.paid (first
 *  cycle and every renewal; each invoice id is the payment ref, the
 *  subscription id is the binding ref). checkout.session.completed is
 *  deliberately ignored so session+invoice can never double-grant. */
export async function billingAdapter(provider:BillingProviderId):Promise<ProviderAdapter|null>{
 if(provider!=='stripe')return null;
 const creds=await ownerProviderCredentials('stripe').catch(()=>null);
 if(!creds?.secretKey)return null;
 return{id:'stripe',
  async createCheckout(a){
   const body=new URLSearchParams({mode:'subscription',success_url:a.successUrl,cancel_url:a.cancelUrl,
    'line_items[0][quantity]':'1','line_items[0][price_data][currency]':a.currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]':String(a.amountMinor),
    'line_items[0][price_data][recurring][interval]':'month',
    'line_items[0][price_data][recurring][interval_count]':'1',
    'line_items[0][price_data][product_data][name]':`Storvia ${a.planId} plan — monthly`,
    'metadata[storeId]':a.storeId,'metadata[planId]':a.planId,
    'subscription_data[metadata][storeId]':a.storeId,
    'subscription_data[metadata][planId]':a.planId});
   if(a.email)body.set('customer_email',a.email);
   const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',
    headers:{Authorization:`Bearer ${creds.secretKey}`,'Content-Type':'application/x-www-form-urlencoded',
     'Idempotency-Key':`storvia-plan-${a.storeId}-${a.planId}-${Math.floor(Date.now()/60000)}`},
    body:body.toString(),signal:AbortSignal.timeout(15_000)});
   const d:any=await r.json().catch(()=>({}));
   if(!r.ok||!d.url||!/^cs_[A-Za-z0-9_]+$/.test(String(d.id||'')))throw new Error('Card payment could not start. Try again.'); // cs_ shape: binding ref must be a real session id (batch65)
   // Provider-returned destination is not trusted blindly: https on
   // Stripe's checkout host only, else a compromised/misrouted response
   // sends the paying seller to an arbitrary site.
   try{const u=new URL(d.url);if(u.protocol!=='https:'||u.hostname!=='checkout.stripe.com'||u.port||u.username||u.password)throw 0}
   catch{throw new Error('Card payment could not start. Try again.')}
   // Subscription id usually does not exist until checkout completes;
   // bind the session id now, subscription binding lands via the
   // checkout.session.completed webhook (payment.bound).
   return{url:d.url,providerRef:String(d.id),bindingRef:String(d.id)};
  },
  async expireCheckout(session){
   await expireStripeCheckoutSession(creds.secretKey,session.providerRef);
  },
  async parseWebhook({rawBody,headers}){
   if(!creds.webhookSecret||!verifyStripeSignature(rawBody,headers['stripe-signature']||'',creds.webhookSecret))
    throw new Error('Bad signature');
   const body=JSON.parse(rawBody);if(process.env.NODE_ENV==='production'&&process.env.STRIPE_BILLING_ALLOW_TEST!=='1'&&(body?.livemode===false||stripeMode(creds.secretKey)==='test'))throw new Error('Stripe test mode rejected in production');if(typeof body?.livemode==='boolean'&&body.livemode!==(stripeMode(creds.secretKey)==='live'))throw new Error('Stripe livemode mismatch');const obj=body?.data?.object||{};
   const meta=obj?.parent?.subscription_details?.metadata
    ||obj?.subscription_details?.metadata
    ||obj?.lines?.data?.[0]?.metadata
    ||obj?.metadata||{};
   const storeId=String(meta.storeId||'');const planId=String(meta.planId||'') as PlanId;
   const subscriptionId=String(
    obj?.parent?.subscription_details?.subscription
    ||obj?.subscription
    ||obj?.lines?.data?.[0]?.parent?.subscription_item_details?.subscription
    ||'');
   const paymentIntent=String(
    obj?.payment_intent
    ||obj?.payments?.data?.[0]?.payment?.payment_intent
    ||'');
   if(body?.type==='checkout.session.completed'&&obj?.subscription)
    return{providerEventId:String(body.id||''),type:'payment.bound',storeId,planId,
     providerRef:String(obj.id||''),bindingRef:String(obj.subscription),
     amountMinor:Number(obj.amount_total||0),currency:String(obj.currency||'').toUpperCase()};
   if(body?.type==='invoice.paid'&&obj?.billing_reason==='subscription_update')return null;
   if(body?.type==='invoice.paid')
    return{providerEventId:String(body.id||''),type:'payment.verified',storeId,planId,
     providerRef:String(obj.id||''),bindingRef:subscriptionId||undefined,
     altRef:paymentIntent||undefined,
     amountMinor:Number(obj.amount_paid),currency:String(obj.currency||'').toUpperCase()};
   if(body?.type==='invoice.payment_failed')
    return{providerEventId:String(body.id||''),type:'payment.failed',storeId,planId,
     providerRef:String(obj.id||''),bindingRef:subscriptionId||undefined,
     amountMinor:Number(obj.amount_due||0),currency:String(obj.currency||'').toUpperCase()};
   if(body?.type==='customer.subscription.deleted')
    return{providerEventId:String(body.id||''),type:'payment.cancelled',storeId,planId,
     providerRef:String(obj.id||''),bindingRef:String(obj.id||''),
     amountMinor:0,currency:String(obj.currency||'').toUpperCase()};
   if(body?.type==='charge.refunded')
    // obj = charge; amount_refunded is cumulative. Metadata is usually
    // absent: core adopts store/plan from the original payment matched
    // by payment_intent (providerAltRef).
    return{providerEventId:String(body.id||''),type:'payment.refunded',storeId,planId,
     providerRef:String(obj.payment_intent||''),amountMinor:Number(obj.amount_refunded||0),
     currency:String(obj.currency||'').toUpperCase(),
     refundCumulative:true,refundFull:Number(obj.amount_refunded||0)>=Number(obj.amount||0)};
   return null;
  }};
}

export async function activeBillingSubs(storeId:string){
 // Fail closed: [] used to mean both "no subscription" and "could not
 // check" (creds/DB/Stripe failure) — the billing route then minted a
 // SECOND subscription checkout, and Cancel lied "No active
 // subscription" while Stripe kept billing. Unknown now throws a
 // retryable error; only a Stripe 404 (sub gone) reads as inactive.
 const rows=await (prisma as any).checkoutSession.findMany({where:{storeId,provider:'stripe',providerRef:{startsWith:'sub_'}},orderBy:{createdAt:'desc'}})
  .catch((e:any)=>{console.error('[billing] subscription list failed:',storeId,e?.code||'',e instanceof Error?e.message:e);
   throw new Error('Could not check your current subscription. Try again.')});
 const live=rows.filter((r:any)=>r.status!=='cancelled'&&r.status!=='superseded');
 if(!live.length)return[];
 const creds=await ownerProviderCredentials('stripe').catch(()=>null);
 if(!creds)throw new Error('Could not check your current subscription. Try again.');
 const out:any[]=[];
 for(const r of live){
  let resp:Response;
  try{resp=await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(r.providerRef)}`,{headers:{Authorization:`Bearer ${creds.secretKey}`},signal:AbortSignal.timeout(15_000)})}
  catch(e:any){console.error('[billing] subscription check failed:',r.id,e instanceof Error?e.message:e);
   throw new Error('Could not check your current subscription. Try again.')}
  if(resp.status===404)continue; // deleted at Stripe: genuinely inactive
  if(!resp.ok){console.error('[billing] subscription check rejected:',r.id,'status',resp.status);
   throw new Error('Could not check your current subscription. Try again.')}
  const s=await resp.json().catch(()=>null);
  if(!s||typeof s.status!=='string')throw new Error('Could not check your current subscription. Try again.');
  if(['active','trialing','past_due'].includes(s.status))out.push({row:r,sub:s,planId:r.planId});}
 return out;
}
export async function cancelBillingSub(storeId:string){
 const creds=await ownerProviderCredentials('stripe');if(!creds)throw new Error('Card payment is not connected.');
 const subs=await activeBillingSubs(storeId);if(!subs.length)throw new Error('No active subscription.');
 for(const {row,sub} of subs){
  const body=new URLSearchParams({cancel_at_period_end:'true'});
  const r=await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(sub.id)}`,{method:'POST',headers:{Authorization:`Bearer ${creds.secretKey}`,'Content-Type':'application/x-www-form-urlencoded'},body:body.toString(),signal:AbortSignal.timeout(15_000)});
  if(!r.ok)throw new Error('Cancel failed. Try again.');
  // Stripe accepted the cancel; a swallowed DB mark left the row
  // 'active' and the seller told a clean success. Throw: retrying
  // re-posts cancel_at_period_end (idempotent at Stripe) and re-marks.
  await (prisma as any).checkoutSession.update({where:{id:row.id},data:{status:'cancel_at_period_end'}})
   .catch((e:any)=>{console.error('[billing] cancel mark failed:',row.id,e?.code||'',e instanceof Error?e.message:e);
    throw new Error('Cancel was scheduled but could not be recorded. Try Cancel again.');});
 }
 return{subs:subs.length};
}
export async function switchBillingPlan(storeId:string,planId:PlanId){
 const creds=await ownerProviderCredentials('stripe');if(!creds)throw new Error('Card payment is not connected.');
 const subs=await activeBillingSubs(storeId);if(!subs.length)throw new Error('No active subscription.');
 const {PLAN_PRICES}=await import('./plan-catalogue');const price=(PLAN_PRICES as any)[planId];
 const {row,sub}=subs[0];const itemId=sub.items?.data?.[0]?.id;if(!itemId)throw new Error('Subscription item not found.');
 const body=new URLSearchParams({'items[0][id]':itemId,'items[0][price_data][currency]':String(price.currency).toLowerCase(),
  'items[0][price_data][unit_amount]':String(price.amountMinor),'items[0][price_data][recurring][interval]':'month',
  'items[0][price_data][product_data][name]':`Storvia ${planId} plan — monthly`,
  proration_behavior:'create_prorations','metadata[planId]':planId,'metadata[storeId]':storeId,cancel_at_period_end:'false'});
 const r=await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(sub.id)}`,{method:'POST',headers:{Authorization:`Bearer ${creds.secretKey}`,'Content-Type':'application/x-www-form-urlencoded'},body:body.toString(),signal:AbortSignal.timeout(15_000)});
 if(!r.ok)throw new Error('Plan switch failed. Try again.');
 await (prisma as any).checkoutSession.update({where:{id:row.id},data:{planId,status:'created'}})
  .catch((e:any)=>{console.error('[billing] plan-switch mark failed:',row.id,e?.code||'',e instanceof Error?e.message:e);
   throw new Error('Plan was switched at Stripe but could not be recorded. Try Switch again.');});
 // Supersede duplicates ONLY when Stripe actually deleted them: the
 // old path ignored the DELETE result and marked the row superseded
 // regardless — a failed delete left a second subscription billing
 // the seller while activeBillingSubs skipped the hidden row forever.
 let duplicateFailed=0;
 for(const extra of subs.slice(1)){
  const del=await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(extra.sub.id)}`,{method:'DELETE',headers:{Authorization:`Bearer ${creds.secretKey}`},signal:AbortSignal.timeout(15_000)})
   .catch((e:any)=>{console.error('[billing] duplicate cancel failed:',extra.row.id,e instanceof Error?e.message:e);return null});
  if(!del||!del.ok){duplicateFailed++;
   if(del)console.error('[billing] duplicate cancel rejected:',extra.row.id,'status',del.status);
   continue;}
  await (prisma as any).checkoutSession.update({where:{id:extra.row.id},data:{status:'superseded'}})
   .catch((e:any)=>{duplicateFailed++;
    console.error('[billing] superseded mark failed:',extra.row.id,e?.code||'',e instanceof Error?e.message:e)});}
 if(duplicateFailed)
  throw new Error('Plan switched, but a duplicate subscription could not be cancelled and may still bill. Try Switch again or contact support.');
 return{planId};
}
