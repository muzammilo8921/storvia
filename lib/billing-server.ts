// Owner plan-billing server wiring: Prisma deps for lib/billing.ts core,
// provider adapters, owner credential storage (encrypted, never browser).
// Providers: Safepay + PayFast hosted checkout (Pakistan owner; wallets on
// their hosted pages), Stripe hosted checkout (eligible-country owner
// account only — not Pakistan), bank/manual fallback. Plan state changes
// only from signed webhooks or owner manual verification.
import {prisma} from './prisma';
import {encryptCredentials,decryptCredentials,verifyStripeSignature,verifySafepaySignature,verifyPayFastHash,createSafepayCheckout,createPayFastCheckout,credentialsComplete} from './payment-connections';
import {planRecordFromStore,trialEndsAt,type PlanRecord} from './plan-state';
import {sendMail} from './mailer';import {escapeHtml} from './utils';import {siteUrl} from './site-url';
import type {BillingDeps,BillingProviderId,NormalizedPaymentEvent,PlanId,ProviderAdapter} from './billing';

export const BILLING_PROVIDERS:{id:BillingProviderId;label:string;fields:{key:string;label:string}[];hosted:boolean}[]=[
 {id:'safepay',label:'Safepay (Pakistan)',hosted:true,fields:[{key:'apiKey',label:'API key'},{key:'secretKey',label:'Secret key'},{key:'webhookSecret',label:'Webhook secret'},{key:'mode',label:'Mode: test or live'}]},
 {id:'payfast',label:'PayFast (Pakistan)',hosted:true,fields:[{key:'merchantId',label:'Merchant ID'},{key:'merchantName',label:'Merchant name'},{key:'securedKey',label:'Secured key'},{key:'mode',label:'Mode: test or live'}]},
 {id:'stripe',label:'Stripe (supported countries)',hosted:true,fields:[{key:'secretKey',label:'Secret key'},{key:'webhookSecret',label:'Webhook signing secret'}]},
 {id:'bank_transfer',label:'Bank transfer (manual)',hosted:false,fields:[{key:'instructions',label:'Payment instructions shown to sellers'}]},
];
const ENV_KEYS:Partial<Record<BillingProviderId,Record<string,string>>>={
 stripe:{secretKey:'STRIPE_SECRET_KEY',webhookSecret:'STRIPE_WEBHOOK_SECRET'},
 safepay:{apiKey:'SAFEPAY_API_KEY',secretKey:'SAFEPAY_SECRET_KEY',webhookSecret:'SAFEPAY_WEBHOOK_SECRET',mode:'SAFEPAY_MODE'},
 payfast:{merchantId:'PAYFAST_MERCHANT_ID',merchantName:'PAYFAST_MERCHANT_NAME',securedKey:'PAYFAST_SECURED_KEY',mode:'PAYFAST_MODE'},
};
const settingKey=(p:string)=>`billing:provider:${p}`;

const complete=(provider:BillingProviderId,c:Record<string,string>|null)=>
 provider==='bank_transfer'?!!c?.instructions?.trim():credentialsComplete(provider,c);
/** Complete credentials only — a partial save never counts as connected. */
export async function ownerProviderCredentials(provider:BillingProviderId):Promise<Record<string,string>|null>{
 const row=await prisma.platformSetting.findUnique({where:{key:settingKey(provider)}}).catch(()=>null);
 if(row?.value){const c=decryptCredentials(row.value);if(complete(provider,c))return c;}
 const env=ENV_KEYS[provider];if(!env)return null;
 const out:Record<string,string>={};
 for(const [k,name] of Object.entries(env))if(process.env[name])out[k]=process.env[name] as string;
 return complete(provider,out)?out:null;
}
/** Masked status only — safe for the owner browser. Never returns values. */
export async function ownerProviderStatuses(){
 return Promise.all(BILLING_PROVIDERS.map(async p=>{
  const creds=await ownerProviderCredentials(p.id).catch(()=>null);
  const row=await prisma.platformSetting.findUnique({where:{key:settingKey(p.id)}}).catch(()=>null);
  return{id:p.id,label:p.label,hosted:p.hosted,fields:p.fields.map(f=>f.label),
   fieldKeys:p.fields.map(f=>f.key),
   // Honest status: keys saved != verified live. Only a signed webhook
   // proves a provider; hosted checkout is code-live once keys are complete.
   connected:!!creds,keysSaved:!!creds,mode:creds?.mode==='test'?'test':'live',
   source:row?.value?'saved':creds?'env':'none',
   instructions:p.id==='bank_transfer'?(creds?.instructions||''):undefined};
 }));
}
export async function saveOwnerProviderCredentials(provider:BillingProviderId,values:Record<string,string>){
 const spec=BILLING_PROVIDERS.find(p=>p.id===provider);if(!spec)throw new Error('Unknown provider');
 const clean:Record<string,string>={};
 for(const f of spec.fields){const v=String(values[f.key]||'').trim().slice(0,500);if(v)clean[f.key]=v;}
 if(clean.mode)clean.mode=clean.mode.toLowerCase()==='test'?'test':'live';
 if(!complete(provider,clean)){
  const missing=spec.fields.filter(f=>f.key!=='mode'&&!clean[f.key]).map(f=>f.label);
  throw new Error(`Add: ${missing.join(', ')}.`);
 }
 // Obvious-format checks so a pasted wrong key fails here, not at checkout.
 if(provider==='stripe'){
  if(!/^(sk|rk)_(test|live)_/.test(clean.secretKey||''))
   throw new Error('Stripe secret key must start with sk_test_, sk_live_ or rk_.');
  if(clean.webhookSecret&&!/^whsec_/.test(clean.webhookSecret))
   throw new Error('Stripe webhook secret must start with whsec_.');
 }
 if(provider==='bank_transfer'&&(clean.instructions||'').length<10)
  throw new Error('Add full payment instructions (bank, account title, IBAN/account number).');
 await prisma.platformSetting.upsert({where:{key:settingKey(provider)},
  create:{key:settingKey(provider),value:encryptCredentials(clean)},
  update:{value:encryptCredentials(clean)}});
}
export async function clearOwnerProviderCredentials(provider:BillingProviderId){
 await prisma.platformSetting.deleteMany({where:{key:settingKey(provider)}});
}
/** Honest connection test. Stripe has a safe read-only ping; Safepay/
 * PayFast have no credential-ping we can rely on, so we say keys are saved
 * and only a signed webhook proves them — never fake "verified". */
export async function testOwnerProvider(provider:BillingProviderId):Promise<{ok:boolean;message:string}>{
 const creds=await ownerProviderCredentials(provider).catch(()=>null);
 if(!creds)return{ok:false,message:'Not connected. Add keys first.'};
 if(provider==='bank_transfer')return{ok:true,message:'Instructions saved. Sellers see them on Billing.'};
 if(provider==='stripe'){
  try{
   const r=await fetch('https://api.stripe.com/v1/balance',
    {headers:{Authorization:`Bearer ${creds.secretKey}`}});
   if(r.ok)return{ok:true,message:`Stripe keys verified (${(creds.secretKey||'').includes('_test_')?'test':'live'} mode).`};
   return{ok:false,message:'Stripe rejected these keys. Check and save again.'};
  }catch{return{ok:false,message:'Could not reach Stripe. Try again.'};}
 }
 return{ok:true,message:'Keys saved. This provider is proven by its first signed webhook — run a test payment to confirm.'};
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
  include:{owner:{select:{email:true,name:true}}}}).catch(()=>null) as any;
 if(!store?.owner?.email)return;
 const amount=`${invoice.currency==='PKR'?'Rs':invoice.currency} ${(invoice.amountMinor/100).toLocaleString('en-PK')}`;
 const day=(d:any)=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
 const link=`${siteUrl()}/dashboard/${store.slug}/settings/billing/invoice/${invoice.id}`;
 const text=`Payment received for ${store.name}. Invoice ${invoice.number}: Storvia ${invoice.planId} plan, ${amount}, ${day(invoice.periodStartsAt)} to ${day(invoice.periodEndsAt)}. View invoice: ${link}`;
 await sendMail(store.owner.email,`Storvia invoice ${invoice.number} — ${store.name}`,
  `<div style="font-family:sans-serif"><h2>Payment received</h2><p>${escapeHtml(text)}</p></div>`,text);
}
export const billingDeps:BillingDeps={
 async recordWebhookEvent(provider,event){
  try{await (prisma as any).webhookEvent.create({data:{provider:`billing:${provider}`,
   providerEventId:event.providerEventId,type:event.type,status:'processing',attempts:1}});return'new';}
  catch{
   const row=await (prisma as any).webhookEvent.findUnique({where:{provider_providerEventId:{provider:`billing:${provider}`,providerEventId:event.providerEventId}}}).catch(()=>null);
   if(!row)return'new';
   if(row.status==='processed')return'duplicate';
   await (prisma as any).webhookEvent.update({where:{id:row.id},data:{status:'processing',attempts:{increment:1}}}).catch(()=>{});
   return'retry';
  }
 },
 async markWebhookDone(provider,id){await (prisma as any).webhookEvent.updateMany({where:{provider:`billing:${provider}`,providerEventId:id},data:{status:'processed',processedAt:new Date()}});},
 async markWebhookFailed(provider,id){await (prisma as any).webhookEvent.updateMany({where:{provider:`billing:${provider}`,providerEventId:id},data:{status:'failed'}});},
 async getPlanRecord(storeId){
  const store=await prisma.store.findUnique({where:{id:storeId}});
  if(!store)throw new Error('Store not found');
  return planRecordFromStore(store as any);
 },
 async savePlanRecord(storeId,rec,planId){
  await prisma.store.update({where:{id:storeId},data:storePlanData(rec,planId) as any});
 },
 async applyVerifiedPayment(a){
  let invoiceCreated:any=null;
  await prisma.$transaction(async tx=>{
   const db:any=tx;
   const existing=await db.payment.findUnique({where:{provider_providerRef:{provider:a.provider,providerRef:a.providerRef}}});
   const payment=existing
    ?await db.payment.update({where:{id:existing.id},data:{status:'verified',verifiedAt:new Date(),periodStartsAt:a.periodStartsAt,periodEndsAt:a.periodEndsAt,...(a.altRef?{providerAltRef:a.altRef}:{})}})
    :await db.payment.create({data:{storeId:a.storeId,planId:a.planId,provider:a.provider,providerRef:a.providerRef,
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
   await tx.store.update({where:{id:a.storeId},data:storePlanData(a.planRecord,a.planId) as any});
  });
  // Receipt email only when the invoice is first created (webhook replays
  // and owner re-verify never re-send). Best-effort: payment already saved.
  if(invoiceCreated)await sendInvoiceEmail(a.storeId,invoiceCreated).catch(()=>{});
 },
 async recordRefund(a){
  const db:any=prisma;
  const row=await db.payment.findFirst({where:{provider:a.provider,
   OR:[{providerRef:a.providerRef},{providerAltRef:a.providerRef}]}}).catch(()=>null);
  if(!row)return;
  const refundedMinor=Math.min(row.amountMinor,(row.refundedMinor||0)+a.amountMinor);
  await db.payment.update({where:{id:row.id},data:{refundedMinor,
   status:refundedMinor>=row.amountMinor?'refunded':'partially_refunded'}});
 },
 async saveCheckoutSession(a){
  await (prisma as any).checkoutSession.upsert({
   where:{provider_providerRef:{provider:a.provider,providerRef:a.providerRef}},
   create:{storeId:a.storeId,planId:a.planId,provider:a.provider,providerRef:a.providerRef,status:'created',expiresAt:new Date(Date.now()+24*3600_000)},
   update:{status:'created'}});
 },
 async findCheckoutSession(provider,providerRef){
  const row=await (prisma as any).checkoutSession.findUnique({where:{provider_providerRef:{provider,providerRef}}}).catch(()=>null);
  return row?{storeId:row.storeId,planId:row.planId as PlanId}:null;
 },
 async findPaymentByProviderRef(provider,providerRef){
  const row=await (prisma as any).payment.findFirst({where:{provider,
   OR:[{providerRef},{providerAltRef:providerRef}]}}).catch(()=>null);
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

export async function billingAdapter(provider:BillingProviderId):Promise<ProviderAdapter|null>{
 const creds=await ownerProviderCredentials(provider).catch(()=>null);
 if(!creds)return null;
 if(provider==='stripe'){
  if(!creds.secretKey)return null;
  return{id:'stripe',
   async createCheckout(a){
    const body=new URLSearchParams({mode:'payment',success_url:a.successUrl,cancel_url:a.cancelUrl,
     'line_items[0][quantity]':'1','line_items[0][price_data][currency]':a.currency.toLowerCase(),
     'line_items[0][price_data][unit_amount]':String(a.amountMinor),
     'line_items[0][price_data][product_data][name]':`Storvia ${a.planId} plan — 1 month`,
     'metadata[storeId]':a.storeId,'metadata[planId]':a.planId,
     'payment_intent_data[metadata][storeId]':a.storeId,'payment_intent_data[metadata][planId]':a.planId});
    const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',
     headers:{Authorization:`Bearer ${creds.secretKey}`,'Content-Type':'application/x-www-form-urlencoded'},
     body:body.toString()});
    const d:any=await r.json().catch(()=>({}));
    if(!r.ok||!d.url||!d.id)throw new Error('Card payment could not start. Try bank transfer.');
    return{url:d.url,providerRef:d.id};
   },
   async parseWebhook({rawBody,headers}){
    if(!creds.webhookSecret||!verifyStripeSignature(rawBody,headers['stripe-signature']||'',creds.webhookSecret))
     throw new Error('Bad signature');
    const body=JSON.parse(rawBody);const obj=body?.data?.object||{};
    const storeId=String(obj?.metadata?.storeId||'');const planId=String(obj?.metadata?.planId||'') as PlanId;
    if(body?.type==='checkout.session.completed'&&obj?.payment_status==='paid')
     return{providerEventId:String(body.id||''),type:'payment.verified',storeId,planId,
      providerRef:String(obj.id||''),altRef:String(obj.payment_intent||'')||undefined,
      amountMinor:Number(obj.amount_total),currency:String(obj.currency||'').toUpperCase()};
    if(body?.type==='charge.refunded')
     // obj = charge; amount_refunded is the cumulative total. Metadata was
     // copied from payment_intent_data at checkout creation.
     return{providerEventId:String(body.id||''),type:'payment.refunded',storeId,planId,
      providerRef:String(obj.payment_intent||''),amountMinor:Number(obj.amount_refunded||0),
      currency:String(obj.currency||'').toUpperCase(),
      refundCumulative:true,refundFull:Number(obj.amount_refunded||0)>=Number(obj.amount||0)};
    if(body?.type==='checkout.session.async_payment_failed'||body?.type==='checkout.session.expired')
     return{providerEventId:String(body.id||''),type:'payment.failed',storeId,planId,
      providerRef:String(obj.id||''),amountMinor:Number(obj.amount_total||0),currency:String(obj.currency||'PKR').toUpperCase()};
    return null;
   }};
 }
 if(provider==='safepay'){
  const mode=creds.mode==='test'?'test':'live' as const;
  return{id:'safepay',
   async createCheckout(a){
    const r=await createSafepayCheckout({apiKey:creds.apiKey,secretKey:creds.secretKey,mode,
     amountMinor:a.amountMinor,currency:a.currency,orderId:`bill-${a.planId}-${a.storeId}`,
     metadata:{store_id:a.storeId,plan_id:a.planId},
     successUrl:a.successUrl,cancelUrl:a.cancelUrl});
    if('error' in r)throw new Error(r.error);
    return{url:r.url,providerRef:r.tracker};
   },
   async parseWebhook({rawBody,headers}){
    if(!verifySafepaySignature(rawBody,headers['x-sfpy-signature']||'',creds.webhookSecret||''))
     throw new Error('Bad signature');
    const b=JSON.parse(rawBody);
    const type=String(b?.type||b?.event||'');
    const meta=b?.data?.metadata||b?.metadata||{};
    const storeId=String(meta.store_id||'');const planId=String(meta.plan_id||'') as PlanId;
    let tracker=b?.data?.tracker||b?.tracker||'';
    if(tracker&&typeof tracker==='object')tracker=tracker.token||'';
    const amt=b?.data?.amount??b?.amount;
    // Tracker was created server-side for the exact plan price and is bound
    // to store+plan via CheckoutSession; signed webhook + binding is proof
    // even when Safepay omits amount from the event.
    const {PLAN_PRICES}=await import('./billing');
    const amountMinor=amt==null?(PLAN_PRICES[planId]?.amountMinor??0):Number(amt);
    const currency=String(b?.data?.currency||b?.currency||'PKR').toUpperCase();
    if(type==='payment.succeeded'||b?.data?.success===true)
     return{providerEventId:String(b.id||`${tracker}:paid`),type:'payment.verified',storeId,planId,
      providerRef:String(tracker),amountMinor,currency} as NormalizedPaymentEvent;
    if(type==='payment.failed')
     return{providerEventId:String(b.id||`${tracker}:failed`),type:'payment.failed',storeId,planId,
      providerRef:String(tracker),amountMinor,currency} as NormalizedPaymentEvent;
    return null;
   }};
 }
 if(provider==='payfast'){
  const mode=creds.mode==='test'?'test':'live' as const;
  return{id:'payfast',
   async createCheckout(a){
    const basketId=`bill-${a.planId}-${a.storeId}`;
    const origin=new URL(a.successUrl).origin;
    const r=await createPayFastCheckout({merchantId:creds.merchantId,merchantName:creds.merchantName,
     securedKey:creds.securedKey,mode,amountMinor:a.amountMinor,basketId,
     email:a.email||'',phone:a.phone||'',successUrl:a.successUrl,failureUrl:a.cancelUrl,
     ipnUrl:`${origin}/api/webhooks/billing/payfast`,description:`Storvia ${a.planId} plan`});
    if('error' in r)throw new Error(r.error);
    return{url:'',providerRef:basketId,form:r};
   },
   async parseWebhook({rawBody}){
    let b:any;try{b=JSON.parse(rawBody)}catch{b=Object.fromEntries(new URLSearchParams(rawBody).entries())}
    const basketId=String(b.basket_id||b.BASKET_ID||'');
    const errCode=String(b.err_code||b.ERR_CODE||'');
    const hash=String(b.validation_hash||b.VALIDATION_HASH||'');
    if(!verifyPayFastHash({basketId,securedKey:creds.securedKey||'',merchantId:creds.merchantId||'',errCode,hash}))
     throw new Error('Bad signature');
    const m=basketId.match(/^bill-(growth|pro)-(.+)$/);
    if(!m)return null;
    const planId=m[1] as PlanId;const storeId=m[2];
    const amt=b.transaction_amount??b.TXNAMT??b.amount;
    const {PLAN_PRICES}=await import('./billing');
    const amountMinor=amt==null?(PLAN_PRICES[planId]?.amountMinor??0):Math.round(Number(amt)*100);
    const txn=String(b.transaction_id||b.TRANSACTION_ID||basketId);
    if(errCode==='000'||errCode==='00')
     return{providerEventId:`${basketId}:${txn}:paid`,type:'payment.verified',storeId,planId,
      providerRef:basketId,amountMinor,currency:'PKR'} as NormalizedPaymentEvent;
    return{providerEventId:`${basketId}:${txn}:failed`,type:'payment.failed',storeId,planId,
     providerRef:basketId,amountMinor,currency:'PKR'} as NormalizedPaymentEvent;
   }};
 }
 return null;
}
