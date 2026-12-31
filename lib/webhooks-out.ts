// Outbound webhooks: signed POSTs with a delivery log + exponential retry.
// Signature header: X-Storvia-Signature: t=<unix>,v1=<hmac_sha256(secret, "t.body")>
// Verify: recompute with your secret, compare in constant time, reject t older than 5 min.
import {createHmac,randomBytes} from 'node:crypto';
import {prisma} from './prisma';
import {lookup} from 'node:dns/promises';
import {request as httpsRequest} from 'node:https';
import {encryptCredentials,decryptCredentials} from './payment-connections';
import {isPrivateIp} from './private-ip';
import {isLoopbackHost} from './url-guard'; // shared loopback set incl. mapped IPv6 ::ffff:7f00:1 (inline sets missed it)
import {logEvent} from './observability'; // next143

export const WEBHOOK_EVENTS=['order.created','order.updated','order.refunded','return.requested','return.updated','refund.created','refund.paid','product.created','product.updated','product.deleted','customer.created','webhook.test'] as const;
export const generateWebhookSecret=()=>'whsec_'+randomBytes(24).toString('base64url');
/** Secrets are stored encrypted (AES-256-GCM, same envelope as payment
 *  credentials); the plaintext is shown once at creation. Rows saved before
 *  this are plaintext `whsec_…` and still verify until rotated. */
export const encryptWebhookSecret=(secret:string)=>encryptCredentials({secret});
export function webhookSecretOf(stored:string):string{
 if(String(stored||'').startsWith('whsec_'))return stored; // legacy plaintext
 return decryptCredentials(stored)?.secret||'';
}
export function signWebhook(secret:string,body:string,ts=Math.floor(Date.now()/1000)){
 return{t:ts,header:`t=${ts},v1=${createHmac('sha256',secret).update(`${ts}.${body}`).digest('hex')}`};
}
export function parseEvents(v:unknown):string[]{
 let a:any=v; if(typeof v==='string'){try{a=JSON.parse(v)}catch{a=[]}}
 return Array.isArray(a)?a.filter((e:any)=>e==='*'||WEBHOOK_EVENTS.includes(e)):[];
}
/** SSRF guard: public https only (http allowed for localhost in development). */
export function webhookUrlError(raw:unknown):string{
 let u:URL; try{u=new URL(String(raw||'').trim())}catch{return 'Enter a valid webhook URL.'}
 const host=u.hostname.toLowerCase().replace(/^\[|\]$/g,'').replace(/\.+$/,'');
 // Full loopback set (next26/27 sibling): 127/8, *.localhost, 0.0.0.0/8
 // and :: were accepted at create and only failed at delivery as a
 // misleading PRIVATE_HOST; x.localhost. also dodged the .local check.
 const local=isLoopbackHost(host);
 if(local&&process.env.NODE_ENV==='production')return 'Webhook URL must be a public address.';
 if(u.protocol==='http:'&&!(local&&process.env.NODE_ENV!=='production'))return 'Webhook URL must use https://.';
 if(u.protocol!=='https:'&&u.protocol!=='http:')return 'Webhook URL must use https://.';
 if(u.username||u.password)return 'Webhook URL must not contain a username/password.';
 if(u.port&&u.port!=='443'&&!(local&&process.env.NODE_ENV!=='production'))return 'Webhook URL must use the standard https port.';
 if(!local&&(!host.includes('.')||/\.(local|internal|home\.arpa|localhost)$/.test(host)))return 'Webhook URL must be a public host.';
 const m=host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
 if(m&&isPrivateIp(host))
   return 'Webhook URL must be a public address (private IPs are blocked).';
 if(host.includes(':')&&!local)return 'Webhook URL must be a public address.';
 return '';
}
const MAX_ATTEMPTS=6;
const backoffMs=(attempt:number)=>Math.min(6*3600_000,60_000*2**Math.max(0,attempt-1)); // 1m,2m,4m…6h

// 'error' = DB bookkeeping failed (fresh read / claim / finalize):
// indistinguishable from a legit no-op before, so a cron run where
// every attempt died on the DB recorded ok, and a finalize failure
// left the row 'sending' with attempts never incremented — reclaim
// resent it forever, MAX_ATTEMPTS never reached.
async function attempt(delivery:any,sub:any):Promise<boolean|'error'>{
 // Fresh subscription state: a sub auto-disabled/deleted/rotated since the
 // caller loaded it must not be sent to with stale url/secret/counts.
 let fresh:any;
 try{fresh=await (prisma as any).webhookSubscription.findUnique({where:{id:sub.id}})}
 catch(e:any){logEvent('error','webhooks.subscription_read_failed',{deliveryId:delivery.id,err:e?.code||'',message:e instanceof Error?e.message:String(e)});return 'error'}
 if(!fresh||!fresh.active)return false;
 sub=fresh;
 // Claim CAS: exactly one worker (emit vs cron retry vs concurrent retry)
 // may send a delivery. `attempts` is the version; a stale 'sending' row
 // (worker died mid-send) is reclaimable only by matching its updatedAt,
 // which the winning claim bumps — so two reclaimers cannot both win.
 const claim=await (prisma as any).webhookDelivery.updateMany({
  where:{id:delivery.id,status:delivery.status,attempts:delivery.attempts,
   ...(delivery.status==='sending'?{updatedAt:delivery.updatedAt}:{})},
  data:{status:'sending'}})
  .catch((e:any)=>{logEvent('error','webhooks.claim_failed',{deliveryId:delivery.id,err:e?.code||'',message:e instanceof Error?e.message:String(e)});return null});
 if(!claim)return 'error';
 if(!claim.count)return false;
 const body=delivery.payload;
 const secret=webhookSecretOf(sub.secret);
 let code:number|null=null,error='';
 try{
  // Fail closed: an undecryptable/empty secret must never sign with ''.
  if(!secret||secret.length<16)throw new Error('NO_SECRET');
  const sig=signWebhook(secret,body);
  const u=new URL(sub.url);
  const urlErr=webhookUrlError(sub.url); if(urlErr)throw new Error('PRIVATE_HOST');
  const headers={'Content-Type':'application/json','X-Storvia-Event':delivery.event,
   'X-Storvia-Delivery':delivery.id,'X-Storvia-Signature':sig.header,
   'Content-Length':String(Buffer.byteLength(body))};
  if(process.env.NODE_ENV==='production'){
   // Pin the connection to a validated public IP (custom lookup) so DNS
   // cannot rebind between check and connect; TLS SNI stays the hostname.
   const addrs=await lookup(u.hostname,{all:true}).catch(()=>[] as any[]);
   const pub=addrs.filter((a:any)=>!isPrivateIp(a.address));
   if(!pub.length)throw new Error('PRIVATE_HOST');
   code=await new Promise<number>((resolve,reject)=>{
    // Absolute deadline + drain cap: the socket `timeout` only fires
    // on INACTIVITY, so a slow-drip endpoint (1 byte / 5s, endless
    // body) held the delivery (and the test request) forever.
    const deadline=setTimeout(()=>req.destroy(new Error('TIMEOUT')),10_000);
    const req=httpsRequest({host:u.hostname,port:443,path:u.pathname+u.search,method:'POST',
     headers,servername:u.hostname,timeout:6000,
     lookup:(_h:string,_o:any,cb:any)=>cb(null,pub[0].address,pub[0].family)},(res)=>{
      let drained=0;
      res.on('data',(chunk:Buffer)=>{drained+=chunk.length;
       if(drained>65_536)req.destroy(new Error('TIMEOUT'));});
      res.on('end',()=>{clearTimeout(deadline);resolve(res.statusCode||0);});});
    req.on('timeout',()=>req.destroy(new Error('TIMEOUT')));
    req.on('error',(e)=>{clearTimeout(deadline);reject(e);});req.end(body);});
  }else{
   const ctrl=new AbortController();const t=setTimeout(()=>ctrl.abort(),6000);
   const r=await fetch(sub.url,{method:'POST',redirect:'manual',signal:ctrl.signal,headers,body})
    .finally(()=>clearTimeout(t));
   code=r.status;
  }
  if(code<200||code>=300)error=`HTTP ${code}`;
 }catch(e:any){error=e?.message==='PRIVATE_HOST'?'Webhook host resolves to a private address (blocked)':e?.message==='NO_SECRET'?'Webhook secret missing — rotate it in Settings → Developer':e?.message==='TIMEOUT'||e?.name==='AbortError'?'Timed out after 6s':'Could not reach webhook URL'}
 const attempts=delivery.attempts+1, ok=!error;
 // Finalize only the row we claimed (status+attempts still ours).
 const finalized=await (prisma as any).webhookDelivery.updateMany({
  where:{id:delivery.id,status:'sending',attempts:delivery.attempts},data:{
  attempts,lastStatusCode:code,lastError:error.slice(0,300),
  status:ok?'delivered':attempts>=MAX_ATTEMPTS?'dead':'failed',
  deliveredAt:ok?new Date():null,nextAttemptAt:ok||attempts>=MAX_ATTEMPTS?null:new Date(Date.now()+backoffMs(attempts))}})
  .catch((e:any)=>{logEvent('error','webhooks.finalize_failed',{deliveryId:delivery.id,err:e?.code||'',message:e instanceof Error?e.message:String(e)});return null})
  .then((r:any)=>r!==null);
 if(!finalized)return 'error';
 if(ok){
  await (prisma as any).webhookSubscription.updateMany({where:{id:sub.id},
   data:{failureCount:0,lastDeliveredAt:new Date()}})
   .catch((e:any)=>logEvent('error','webhooks.failure_count_reset_failed',{subscriptionId:sub.id,err:e?.code||'',message:e instanceof Error?e.message:String(e)}));
 }else{
  // Atomic increment, then decide auto-disable from the RETURNED count —
  // never from the stale in-memory sub.failureCount (concurrent failures
  // each saw the same value and the >=25 disable never fired).
  const updated=await (prisma as any).webhookSubscription.update({where:{id:sub.id},
   data:{failureCount:{increment:1},lastFailedAt:new Date()}})
   .catch((e:any)=>{logEvent('error','webhooks.failure_count_increment_failed',{subscriptionId:sub.id,err:e?.code||'',message:e instanceof Error?e.message:String(e)});return null});
  if(updated&&updated.failureCount>=25)
   // Stop hammering a dead endpoint; seller re-enables in Settings → Developer.
   await (prisma as any).webhookSubscription.updateMany({
    where:{id:sub.id,active:true,failureCount:{gte:25}},data:{active:false}})
    .catch((e:any)=>logEvent('error','webhooks.auto_disable_failed',{subscriptionId:sub.id,err:e?.code||'',message:e instanceof Error?e.message:String(e)}));
 }
 return ok;
}
// Shape aligned with lib/store-settings isSecretSettingsKey (next25):
// bearer/otp/securedKey/hashKey/salt/passphrase/databaseUrl rode into
// seller webhook payloads while the settings payload stripped them.
// Depth-capped + proto keys dropped, same as the settings walker.
const SECRET_KEY=/(^key$|token|secret|password|passwd|passphrase|pass|session|jwt|iban|api[-_]?key|private|credential|authorization|bearer|otp|giftcardcode|storecreditcode|checkoutkey|paymentref|securedkey|hashkey|keyhash|codehash|codeenc|salt|signing|accesskey|encryptionkey|connectionstring|databaseurl|dsn)/i;
// next40: batch63 settings shapes (pin/cvv/cardNumber, bank* except the
// shopper-visible bankDetails/bankTransferEnabled, slugHistory) were
// stripped from the settings payload but rode into this output.
const isSecretKey=(k:string)=>k==='slugHistory'
 ||/(^|[^a-z])(pin|cvv|cvc)([^a-z]|$)|Pin(?![a-z])|pinCode|cardNumber|cardNo$/i.test(k)
 ||(/^bank/i.test(k)&&k!=='bankDetails'&&k!=='bankTransferEnabled')
 ||SECRET_KEY.test(k)
 ||/oauth|cookie(?!Consent)/i.test(k)||/[Pp]wd(?![a-z])|PWD|[Aa]uth(?=[A-Z0-9_-]|$)|AUTH/.test(k)
 ||/certificate|signature/i.test(k) // batch65 cert/signature/hash/auth/pwd, aligned with store-settings
 ||/(^|[^a-z])(cert|sig|hash|auth|pwd)([^a-z]|$)|Cert(?![a-z])|Sig(?![a-z])|Hash(?![a-z])|Auth(?![a-z])|Pwd(?![a-z])/.test(k);
function stripSecretKeys(v:any,depth=0):any{
 if(Array.isArray(v))return depth>=12?null:v.map(x=>stripSecretKeys(x,depth+1));
 if(v&&typeof v==='object'&&!(v instanceof Date)){
  if(depth>=12)return null;
  const out:Record<string,any>={};
  for(const[k,val]of Object.entries(v))
   if(!isSecretKey(k)&&k!=='__proto__'&&k!=='constructor'&&k!=='prototype')
    out[k]=stripSecretKeys(val,depth+1);
  return out;
 }
 return v;
}
const MAX_PAYLOAD_BYTES=65_536;
/** Queue + immediately try delivery to every active matching subscription.
 *  Never throws into checkout/dashboard paths. Secret-shaped keys are
 *  stripped from the payload (callers pass whole rows) and oversized
 *  payloads degrade to an id-only stub instead of bloating the delivery log. */
export async function emitWebhook(storeId:string,event:string,data:any,onlySubscriptionId?:string){
 try{
  const subs=await (prisma as any).webhookSubscription.findMany(
   {where:{storeId,active:true,...(onlySubscriptionId?{id:onlySubscriptionId}:{})}});
  // A targeted test send goes to that one subscription even if it did not
  // subscribe to webhook.test; normal emits honour the event list.
  const matching=onlySubscriptionId?subs
   :subs.filter((s:any)=>{const e=parseEvents(s.events);return e.includes('*')||e.includes(event)});
  const cleanData=stripSecretKeys(data);
  // Deliveries are independent rows with CAS claims: attempt them in
  // parallel (max 20 subs/store) instead of serially — 20 dead
  // endpoints at the 6s timeout used to stall the emitting request
  // (checkout/dashboard) for up to two minutes.
  const results=await Promise.allSettled(matching.map(async(sub:any)=>{
   let payload=JSON.stringify({id:'evt_'+randomBytes(12).toString('base64url'),type:event,
    createdAt:new Date().toISOString(),storeId,data:cleanData});
   if(Buffer.byteLength(payload)>MAX_PAYLOAD_BYTES)
    payload=JSON.stringify({id:'evt_'+randomBytes(12).toString('base64url'),type:event,
     createdAt:new Date().toISOString(),storeId,
     data:{id:cleanData?.id??null,truncated:true}});
   const d=await (prisma as any).webhookDelivery.create({data:{storeId,subscriptionId:sub.id,event,payload}});
   return attempt(d,sub);
  }));
  const sent=results.filter(r=>r.status==='fulfilled'&&r.value===true).length;
  return{queued:matching.length,sent};
 }catch(e:any){logEvent('error','webhooks.emit_failed',{storeId,eventName:event,err:e?.code||'',message:e instanceof Error?e.message:String(e)});return{queued:0,sent:0}}
}
/** Retry due deliveries (cron). Bounded batch. Also recovers deliveries
 *  orphaned in 'pending' (process died between create and first attempt)
 *  and stale 'sending' claims (worker died mid-send); the claim CAS in
 *  attempt() makes concurrent cron runs safe. Terminal deliveries older
 *  than 90 days are pruned in bounded batches (payloads carry customer
 *  PII and must not accumulate forever). */
export async function retryDueWebhooks(limit=50,deadlineMs=50_000){ // batch64: 50 sequential 10s attempts had no total bound
 const now=new Date();
 const due=await (prisma as any).webhookDelivery.findMany({
  // Inactive subscriptions are excluded in the query: their deliveries
  // stay due forever and, oldest-first, starved every active retry.
  where:{subscription:{active:true},OR:[
   {status:'failed',nextAttemptAt:{lte:now}},
   {status:'pending',createdAt:{lt:new Date(now.getTime()-5*60_000)}},
   {status:'sending',updatedAt:{lt:new Date(now.getTime()-10*60_000)}},
  ]},include:{subscription:true},
  orderBy:{nextAttemptAt:'asc'},take:limit})
  // List failure is NOT "nothing due": cron recorded ok retried=0
  // while every delivery sat unsent (same class media-gc fixed).
  .catch((e:any)=>{logEvent('error','webhooks.retry_list_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)});return null;});
 let delivered=0,attemptFailed=0,remaining=0;const listFailed=due===null;
 const deadline=Date.now()+Math.min(300_000,Math.max(1_000,deadlineMs));
 const dueList=due||[];
 for(let di=0;di<dueList.length;di++){const d=dueList[di];
  if(Date.now()>deadline){remaining=dueList.length-di;
   logEvent('warn','webhooks.retry_deadline_exceeded',{remaining});break}
  if(!d.subscription.active)continue;
  const r=await attempt(d,d.subscription);
  if(r===true)delivered++;else if(r==='error')attemptFailed++}
 const stale=await (prisma as any).webhookDelivery.findMany({
  where:{status:{in:['delivered','dead']},
   createdAt:{lt:new Date(now.getTime()-90*24*3600_000)}},
  select:{id:true},take:1000})
  .catch((e:any)=>{logEvent('error','webhooks.prune_list_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)});return null;});
 // pruned = rows actually deleted, not rows listed: a failed delete
 // claimed the PII payloads were gone when they were not.
 let pruned=0,pruneFailed=stale===null;
 if(stale?.length){
  const del=await (prisma as any).webhookDelivery.deleteMany({
   where:{id:{in:stale.map((s:any)=>s.id)}}})
   .catch((e:any)=>{logEvent('error','webhooks.prune_delete_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)});return null;});
  if(del)pruned=del.count;else pruneFailed=true;
 }
 return{retried:(due||[]).length-remaining,delivered,pruned,listFailed,pruneFailed,attemptFailed,remaining,deadlineExceeded:remaining>0};
}
export const orderWebhookData=(o:any)=>({id:o.id,number:o.number,status:o.status,paymentStatus:o.paymentStatus,
 paymentMethod:o.paymentMethod,currency:o.currency,subtotal:o.subtotal,discount:o.discount,shipping:o.shipping,
 tax:o.tax,total:o.total,refundedMinor:o.refundedMinor||0,email:o.email,name:o.name,city:o.city,
 items:(o.items||[]).map((i:any)=>({productId:i.productId,title:i.title,variant:i.variant,price:i.price,quantity:i.quantity})),
 createdAt:o.createdAt,updatedAt:o.updatedAt});
export const customerWebhookData=(c:any)=>({id:c.id,name:c.name,email:c.email,phone:c.phone,city:c.city,createdAt:c.createdAt});
// dec31-next148: refund.created/paid payload. storeCreditCode is a bearer
// gift-card code and providerRef a payment reference — never in webhooks.
// next149: return.updated payload. Deliberately excludes customerEmail/
// customerPhone/photoUrl/reasonNote/declineReason (PII / customer-supplied).
export const returnWebhookData=(c:any,orderNumber?:string)=>({id:c.id,number:c.number,
 kind:c.kind,outcome:c.outcome,status:c.status,orderId:c.orderId,
 orderNumber:orderNumber||c.order?.number||null,createdBy:c.createdBy,
 createdAt:c.createdAt,decidedAt:c.decidedAt||null,receivedAt:c.receivedAt||null,
 completedAt:c.completedAt||null,replacementOrderId:c.replacementOrderId||null});
export const refundWebhookData=(r:any,orderNumber?:string)=>({id:r.id,number:r.number,orderId:r.orderId,
 orderNumber:orderNumber||r.order?.number||null,returnCaseId:r.returnCaseId||null,
 amountMinor:r.amountMinor,currency:r.currency,method:r.method,status:r.status,
 createdAt:r.createdAt,paidAt:r.paidAt||null});
// kind included (next142): kind-change/digital-flip doors emit
// product.updated, and without it the payload showed no changed field.
export const productWebhookData=(p:any)=>({id:p.id,title:p.title,slug:p.slug,price:p.price,compareAt:p.compareAt,
 stock:p.stock,sku:p.sku,status:p.status,featured:p.featured,kind:p.kind,collectionId:p.collectionId??null,tags:p.tags,createdAt:p.createdAt,updatedAt:p.updatedAt}); // collectionId/tags next143: bulk set-collection/add-tags events must show the changed field
