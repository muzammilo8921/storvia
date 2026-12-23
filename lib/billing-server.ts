// Owner plan-billing server wiring: Prisma deps for lib/billing.ts core,
// provider adapters, owner credential storage (encrypted, never browser).
// Providers: Stripe hosted checkout (eligible-country owner account),
// Safepay/PayFast ready-to-connect (signed webhook adapter; hosted
// checkout activates when merchant API access is connected), bank/manual.
import {prisma} from './prisma';
import {encryptCredentials,decryptCredentials,verifyStripeSignature,verifyHmacSignature} from './payment-connections';
import {planRecordFromStore,trialEndsAt,type PlanRecord} from './plan-state';
import type {BillingDeps,BillingProviderId,NormalizedPaymentEvent,PlanId,ProviderAdapter} from './billing';

export const BILLING_PROVIDERS:{id:BillingProviderId;label:string;fields:{key:string;label:string}[];hosted:boolean}[]=[
 {id:'safepay',label:'Safepay (Pakistan)',hosted:false,fields:[{key:'apiKey',label:'API key'},{key:'secretKey',label:'Secret key'},{key:'webhookSecret',label:'Webhook secret'}]},
 {id:'payfast',label:'PayFast (Pakistan)',hosted:false,fields:[{key:'merchantId',label:'Merchant ID'},{key:'securedKey',label:'Secured key'},{key:'webhookSecret',label:'Webhook secret'}]},
 {id:'stripe',label:'Stripe (supported countries)',hosted:true,fields:[{key:'secretKey',label:'Secret key'},{key:'webhookSecret',label:'Webhook signing secret'}]},
 {id:'bank_transfer',label:'Bank transfer (manual)',hosted:false,fields:[{key:'instructions',label:'Payment instructions shown to sellers'}]},
];
const ENV_KEYS:Partial<Record<BillingProviderId,Record<string,string>>>={
 stripe:{secretKey:'STRIPE_SECRET_KEY',webhookSecret:'STRIPE_WEBHOOK_SECRET'},
 safepay:{apiKey:'SAFEPAY_API_KEY',secretKey:'SAFEPAY_SECRET_KEY',webhookSecret:'SAFEPAY_WEBHOOK_SECRET'},
 payfast:{merchantId:'PAYFAST_MERCHANT_ID',securedKey:'PAYFAST_SECURED_KEY',webhookSecret:'PAYFAST_WEBHOOK_SECRET'},
};
const settingKey=(p:string)=>`billing:provider:${p}`;

export async function ownerProviderCredentials(provider:BillingProviderId):Promise<Record<string,string>|null>{
 const row=await prisma.platformSetting.findUnique({where:{key:settingKey(provider)}}).catch(()=>null);
 if(row?.value){const c=decryptCredentials(row.value);if(c&&Object.values(c).some(Boolean))return c;}
 const env=ENV_KEYS[provider];if(!env)return null;
 const out:Record<string,string>={};
 for(const [k,name] of Object.entries(env))if(process.env[name])out[k]=process.env[name] as string;
 return Object.keys(out).length?out:null;
}
/** Masked status only — safe for the owner browser. Never returns values. */
export async function ownerProviderStatuses(){
 return Promise.all(BILLING_PROVIDERS.map(async p=>{
  const creds=await ownerProviderCredentials(p.id).catch(()=>null);
  const row=await prisma.platformSetting.findUnique({where:{key:settingKey(p.id)}}).catch(()=>null);
  return{id:p.id,label:p.label,hosted:p.hosted,fields:p.fields.map(f=>f.label),
   connected:!!creds,source:row?.value?'saved':creds?'env':'none',
   instructions:p.id==='bank_transfer'?(creds?.instructions||''):undefined};
 }));
}
export async function saveOwnerProviderCredentials(provider:BillingProviderId,values:Record<string,string>){
 const spec=BILLING_PROVIDERS.find(p=>p.id===provider);if(!spec)throw new Error('Unknown provider');
 const clean:Record<string,string>={};
 for(const f of spec.fields){const v=String(values[f.key]||'').trim().slice(0,500);if(v)clean[f.key]=v;}
 if(!Object.keys(clean).length)throw new Error('Enter the provider details.');
 await prisma.platformSetting.upsert({where:{key:settingKey(provider)},
  create:{key:settingKey(provider),value:encryptCredentials(clean)},
  update:{value:encryptCredentials(clean)}});
}
export async function clearOwnerProviderCredentials(provider:BillingProviderId){
 await prisma.platformSetting.deleteMany({where:{key:settingKey(provider)}});
}
export async function auditBilling(actorType:string,actorId:string|null,storeId:string|null,action:string,detail:Record<string,unknown>){
 try{await (prisma as any).auditLog.create({data:{actorType,actorId,storeId,action,detail:JSON.stringify(detail).slice(0,1000)}})}catch{}
}

function storePlanData(rec:PlanRecord,planId:PlanId|null){
 return{...(planId?{plan:planId,planId}:{}),planStatus:rec.status,
  trialStartedAt:rec.trialStartedAt,currentPeriodEndsAt:rec.currentPeriodEndsAt,
  paymentPending:rec.paymentPending,paymentPendingSince:rec.paymentPendingSince,pausedAt:rec.pausedAt};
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
  await prisma.$transaction(async tx=>{
   const db:any=tx;
   const existing=await db.payment.findUnique({where:{provider_providerRef:{provider:a.provider,providerRef:a.providerRef}}});
   const payment=existing
    ?await db.payment.update({where:{id:existing.id},data:{status:'verified',verifiedAt:new Date(),periodStartsAt:a.periodStartsAt,periodEndsAt:a.periodEndsAt}})
    :await db.payment.create({data:{storeId:a.storeId,planId:a.planId,provider:a.provider,providerRef:a.providerRef,
       amountMinor:a.amountMinor,currency:a.currency,status:'verified',verifiedAt:new Date(),
       periodStartsAt:a.periodStartsAt,periodEndsAt:a.periodEndsAt}});
   const inv=await db.invoice.findUnique({where:{paymentId:payment.id}});
   if(!inv)await db.invoice.create({data:{storeId:a.storeId,paymentId:payment.id,
    number:`SV-${payment.id.slice(-8).toUpperCase()}`,planId:a.planId,amountMinor:a.amountMinor,
    currency:a.currency,periodStartsAt:a.periodStartsAt,periodEndsAt:a.periodEndsAt}});
   await tx.store.update({where:{id:a.storeId},data:storePlanData(a.planRecord,a.planId) as any});
  });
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
  const row=await (prisma as any).payment.findUnique({where:{provider_providerRef:{provider,providerRef}}}).catch(()=>null);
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
      providerRef:String(obj.id||''),amountMinor:Number(obj.amount_total),currency:String(obj.currency||'').toUpperCase()};
    if(body?.type==='checkout.session.async_payment_failed'||body?.type==='checkout.session.expired')
     return{providerEventId:String(body.id||''),type:'payment.failed',storeId,planId,
      providerRef:String(obj.id||''),amountMinor:Number(obj.amount_total||0),currency:String(obj.currency||'PKR').toUpperCase()};
    return null;
   }};
 }
 if(provider==='safepay'||provider==='payfast'){
  // Ready-to-connect: credentials + signed webhook verification are wired;
  // hosted checkout activates with the merchant account's API access.
  return{id:provider,
   async createCheckout(){throw new Error('Online payment is not connected yet. Use bank transfer below.');},
   async parseWebhook({rawBody,headers}){
    const secret=creds.webhookSecret||'';
    if(!secret||!verifyHmacSignature(rawBody,headers['x-storvia-signature']||headers['x-signature']||'',secret))
     throw new Error('Bad signature');
    const b=JSON.parse(rawBody);
    const type=b?.status==='paid'||b?.status==='success'?'payment.verified':b?.status==='failed'?'payment.failed':null;
    if(!type)return null;
    return{providerEventId:String(b.eventId||b.id||''),type,storeId:String(b.storeId||''),
     planId:String(b.planId||'') as PlanId,providerRef:String(b.providerRef||b.sessionId||''),
     amountMinor:Number(b.amountMinor),currency:String(b.currency||'').toUpperCase()} as NormalizedPaymentEvent;
   }};
 }
 return null;
}
