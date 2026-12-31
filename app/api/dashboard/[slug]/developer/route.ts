// Settings → Developer: API keys + outbound webhooks. Owner/admin only.
// Plaintext key/secret are returned exactly once, at creation.
import {NextResponse} from 'next/server';import {z} from 'zod';
import {strictNumber} from '@/lib/validation';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';
import {isOwnerAdmin,assertStoreWritable,requireWritableStore} from '@/lib/tenant';
import {API_SCOPES,generateApiKey,validScopes,apiKeyDto} from '@/lib/api-keys';
import {WEBHOOK_EVENTS,generateWebhookSecret,encryptWebhookSecret,webhookUrlError,parseEvents,emitWebhook} from '@/lib/webhooks-out';
import {jsonRoute} from '@/lib/api-error';
import {ensureWebhookCreatedByColumn} from '@/lib/schema-lock';
import {passwordReauthError} from '@/lib/password-reauth'; // dec31-next126
const err=(m:string,s=400)=>NextResponse.json({error:m},{status:s});
async function ctx(slug:string){const c=await requireStore(slug);
 if(!c||!isOwnerAdmin(c.role))return null;return c}
const subDto=(s:any)=>({id:s.id,url:s.url,events:parseEvents(s.events),active:s.active,
 failureCount:s.failureCount,lastDeliveredAt:s.lastDeliveredAt,lastFailedAt:s.lastFailedAt,createdAt:s.createdAt});

async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const c=await ctx(slug);if(!c)return err('Owner/admin only.',403);
 const sid=c.store.id;
 const[keys,subs,deliveries]=await Promise.all([
  (prisma as any).apiKey.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'},take:500}),
  (prisma as any).webhookSubscription.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'},take:500}),
  (prisma as any).webhookDelivery.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'},take:30,
   select:{id:true,event:true,status:true,attempts:true,lastStatusCode:true,lastError:true,nextAttemptAt:true,createdAt:true,subscriptionId:true}}),
 ]);
 return NextResponse.json({keys:keys.map(apiKeyDto),webhooks:subs.map(subDto),deliveries,
  scopes:API_SCOPES,events:WEBHOOK_EVENTS});
}
const S=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('key'),name:z.string().trim().min(1).max(80),scopes:z.array(z.string()).max(10),
  expiresInDays:strictNumber(z.number().int().min(0).max(3650).optional().default(0)),password:z.string().max(200).optional()}),
 z.object({kind:z.literal('webhook'),url:z.string().trim().max(500),events:z.array(z.string()).min(1).max(20),password:z.string().max(200).optional()}),
 z.object({kind:z.literal('test'),id:z.string().max(100)}),
 z.object({kind:z.literal('toggle'),id:z.string().max(100),active:z.boolean()}),
]);
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const c=await ctx(slug);if(!c)return err('Owner/admin only.',403);
 const w=assertStoreWritable(c.store as any);if(!w.ok)return err(w.error,w.status);
 const p=S.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return err(p.error.issues[0]?.message||'Invalid input');
 const d:any=p.data,sid=c.store.id;
 if(d.kind==='key'){
  if(!validScopes(d.scopes))return err('Choose at least one valid scope.');
  // dec31-next126: a key is a persistent credential (customer PII +
  // write scopes) that outlives the session — minting one needs the
  // actor's password, not just a possibly hijacked session.
  const denied=await passwordReauthError(req,c.user,d.password,'apikey-create-reauth');
  if(denied)return denied;
  const g=generateApiKey();
  // Count+create under a per-store advisory lock: parallel creates
  // each passed the old count check and exceeded the 20-key cap.
  const k=await prisma.$transaction(async(tx:any)=>{
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'apikey-cap:'+sid}))`;
   // Expired keys are dead (auth rejects them) — they must not eat
   // the active-key cap and block rotation until manually revoked.
   if(await tx.apiKey.count({where:{storeId:sid,revokedAt:null,
     OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]}})>=20)return null;
   return tx.apiKey.create({data:{storeId:sid,name:d.name,prefix:g.prefix,keyHash:g.keyHash,
    scopes:JSON.stringify(d.scopes),createdBy:c.user.email,
    expiresAt:d.expiresInDays?new Date(Date.now()+d.expiresInDays*86400_000):null}});});
  if(!k)return err('Limit: 20 active API keys per store. Revoke one first.');
  await logActivity(c.user.email,'apikey.create',`${slug} ${d.name} ${d.scopes.join(',')}`);
  return NextResponse.json({ok:true,key:g.key,record:apiKeyDto(k),
   message:'Copy this key now — it is shown only once.'});
 }
 if(d.kind==='webhook'){
  const ue=webhookUrlError(d.url);if(ue)return err(ue);
  const events=parseEvents(d.events);if(!events.length)return err('Choose at least one event.');
  // dec31-next126: a webhook streams order/customer details to an
  // outside address — adding one needs the actor's password too.
  const denied=await passwordReauthError(req,c.user,d.password,'webhook-create-reauth');
  if(denied)return denied;
  const secret=generateWebhookSecret();
  await ensureWebhookCreatedByColumn(); // locked ensure; create below needs the column, fail before minting
  const s=await prisma.$transaction(async(tx:any)=>{
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'webhook-cap:'+sid}))`;
   if(await tx.webhookSubscription.count({where:{storeId:sid}})>=20)return null;
   return tx.webhookSubscription.create({data:{storeId:sid,url:d.url,secret:encryptWebhookSecret(secret),events:JSON.stringify(events),createdBy:c.user.email}});});
  if(!s)return err('Limit: 20 webhooks per store.');
  await logActivity(c.user.email,'webhook.create',`${slug} ${d.url} ${events.join(',')}`);
  return NextResponse.json({ok:true,secret,record:subDto(s),
   message:'Copy this signing secret now — it is shown only once.'});
 }
 if(d.kind==='test'){
  const s=await (prisma as any).webhookSubscription.findFirst({where:{id:d.id,storeId:sid}});
  if(!s)return err('Webhook not found.',404);
  if(!s.active)return err('This webhook is disabled. Enable it first.');
  // Uncapped test = owner/admin hammering an arbitrary public endpoint
  // + delivery-row flood (payments/meta-pixel tests capped in silent9;
  // this one wasn't). Durable, per store+subscription.
  const {sharedRateLimited}=await import('@/lib/auth-guard');
  if(await sharedRateLimited(null,'webhook-test',sid+':'+s.id,10,3600_000))
   return err('Too many webhook tests. Try again later.',429);
  // Test goes only to this subscription (never every matching endpoint,
  // never mutates its subscribed events).
  const r=await emitWebhook(sid,'webhook.test',{message:'Storvia webhook test',store:slug},s.id);
  return NextResponse.json({ok:r.sent>0,queued:r.queued,sent:r.sent,
   message:r.sent>0?'Test delivered. Check your endpoint.':'Test queued but not delivered — see delivery log below.'});
 }
 if(d.kind==='toggle'){
  const r=await (prisma as any).webhookSubscription.updateMany({where:{id:d.id,storeId:sid},
   data:{active:d.active,...(d.active?{failureCount:0}:{})}});
  if(!r.count)return err('Webhook not found.',404);
  return NextResponse.json({ok:true});
 }
 return err('Unknown action');
}
async function DELETEHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const c=await ctx(slug);if(!c)return err('Owner/admin only.',403);
 const w=requireWritableStore(c.store as any,{suspendedOnly:true});if(!w.ok)return NextResponse.json({error:w.error,code:w.code},{status:w.status});
 const u=new URL(req.url),type=u.searchParams.get('type'),id=u.searchParams.get('id')||'';
 if(type==='key'){
  const r=await (prisma as any).apiKey.updateMany({where:{id,storeId:c.store.id,revokedAt:null},data:{revokedAt:new Date()}});
  if(!r.count)return err('Key not found or already revoked.',404);
  await logActivity(c.user.email,'apikey.revoke',`${slug} ${id}`);
  return NextResponse.json({ok:true,message:'API key revoked. It stops working immediately.'});
 }
 if(type==='webhook'){
  const r=await (prisma as any).webhookSubscription.deleteMany({where:{id,storeId:c.store.id}});
  if(!r.count)return err('Webhook not found.',404);
  await logActivity(c.user.email,'webhook.delete',`${slug} ${id}`);
  return NextResponse.json({ok:true,message:'Webhook deleted.'});
 }
 return err('Unknown type');
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
export const DELETE=jsonRoute(DELETEHandler);
