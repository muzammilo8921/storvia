// Settings → Developer: API keys + outbound webhooks. Owner/admin only.
// Plaintext key/secret are returned exactly once, at creation.
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';
import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {API_SCOPES,generateApiKey,validScopes,apiKeyDto} from '@/lib/api-keys';
import {WEBHOOK_EVENTS,generateWebhookSecret,webhookUrlError,parseEvents,emitWebhook} from '@/lib/webhooks-out';
const err=(m:string,s=400)=>NextResponse.json({error:m},{status:s});
async function ctx(slug:string){const c=await requireStore(slug);
 if(!c||!isOwnerAdmin(c.role))return null;return c}
const subDto=(s:any)=>({id:s.id,url:s.url,events:parseEvents(s.events),active:s.active,
 failureCount:s.failureCount,lastDeliveredAt:s.lastDeliveredAt,lastFailedAt:s.lastFailedAt,createdAt:s.createdAt});

export async function GET(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const c=await ctx(slug);if(!c)return err('Owner/admin only.',403);
 const sid=c.store.id;
 const[keys,subs,deliveries]=await Promise.all([
  (prisma as any).apiKey.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}}),
  (prisma as any).webhookSubscription.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}}),
  (prisma as any).webhookDelivery.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'},take:30,
   select:{id:true,event:true,status:true,attempts:true,lastStatusCode:true,lastError:true,nextAttemptAt:true,createdAt:true,subscriptionId:true}}),
 ]);
 return NextResponse.json({keys:keys.map(apiKeyDto),webhooks:subs.map(subDto),deliveries,
  scopes:API_SCOPES,events:WEBHOOK_EVENTS});
}
const S=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('key'),name:z.string().trim().min(1).max(80),scopes:z.array(z.string()).max(10),
  expiresInDays:z.coerce.number().int().min(0).max(3650).optional().default(0)}),
 z.object({kind:z.literal('webhook'),url:z.string().trim().max(500),events:z.array(z.string()).min(1).max(20)}),
 z.object({kind:z.literal('test'),id:z.string().max(100)}),
 z.object({kind:z.literal('toggle'),id:z.string().max(100),active:z.boolean()}),
]);
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const c=await ctx(slug);if(!c)return err('Owner/admin only.',403);
 const w=assertStoreWritable(c.store as any);if(!w.ok)return err(w.error,w.status);
 const p=S.safeParse(await req.json().catch(()=>null));
 if(!p.success)return err(p.error.issues[0]?.message||'Invalid input');
 const d:any=p.data,sid=c.store.id;
 if(d.kind==='key'){
  if(!validScopes(d.scopes))return err('Choose at least one valid scope.');
  if(await (prisma as any).apiKey.count({where:{storeId:sid,revokedAt:null}})>=20)return err('Limit: 20 active API keys per store. Revoke one first.');
  const g=generateApiKey();
  const k=await (prisma as any).apiKey.create({data:{storeId:sid,name:d.name,prefix:g.prefix,keyHash:g.keyHash,
   scopes:JSON.stringify(d.scopes),createdBy:c.user.email,
   expiresAt:d.expiresInDays?new Date(Date.now()+d.expiresInDays*86400_000):null}});
  await logActivity(c.user.email,'apikey.create',`${slug} ${d.name} ${d.scopes.join(',')}`);
  return NextResponse.json({ok:true,key:g.key,record:apiKeyDto(k),
   message:'Copy this key now — it is shown only once.'});
 }
 if(d.kind==='webhook'){
  const ue=webhookUrlError(d.url);if(ue)return err(ue);
  const events=parseEvents(d.events);if(!events.length)return err('Choose at least one event.');
  if(await (prisma as any).webhookSubscription.count({where:{storeId:sid}})>=20)return err('Limit: 20 webhooks per store.');
  const secret=generateWebhookSecret();
  const s=await (prisma as any).webhookSubscription.create({data:{storeId:sid,url:d.url,secret,events:JSON.stringify(events)}});
  await logActivity(c.user.email,'webhook.create',`${slug} ${d.url} ${events.join(',')}`);
  return NextResponse.json({ok:true,secret,record:subDto(s),
   message:'Copy this signing secret now — it is shown only once.'});
 }
 if(d.kind==='test'){
  const s=await (prisma as any).webhookSubscription.findFirst({where:{id:d.id,storeId:sid}});
  if(!s)return err('Webhook not found.',404);
  if(!s.active)return err('This webhook is disabled. Enable it first.');
  // Test goes only to this subscription even if webhook.test isn't selected:
  // temporarily route through emit by matching on its real event list is wrong,
  // so send via a one-off subscription-shaped delivery in emitWebhook is not
  // possible — instead require the event be added implicitly for the test.
  const prev=s.events;
  if(!parseEvents(prev).includes('*')&&!parseEvents(prev).includes('webhook.test'))
   await (prisma as any).webhookSubscription.update({where:{id:s.id},data:{events:JSON.stringify([...parseEvents(prev),'webhook.test'])}});
  const r=await emitWebhook(sid,'webhook.test',{message:'Storvia webhook test',store:slug});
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
export async function DELETE(req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const c=await ctx(slug);if(!c)return err('Owner/admin only.',403);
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
