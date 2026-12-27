import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {requireOwner} from '@/lib/auth';
import {ownerAppsOverview,setAppEnabled,updateAppMeta,setStoreApp,bulkSetStoreApp} from '@/lib/owner-apps';
import {jsonRoute} from '@/lib/api-error';
// Owner only (requireOwner: OWNER role in DB; identity env-only, lib/owner-role.ts).
// GET: managed catalog + adoption + every store's installed apps.
// POST actions: {action:'toggle',key,enabled} | {action:'meta',key,name?,desc?,category?,featured?}
//   | {action:'store',storeId,key,install} | {action:'bulk',key,install,storeIds?}
async function GETHandler(){
 if(!await requireOwner())return NextResponse.json({error:'Owner only.'},{status:403});
 return NextResponse.json(await ownerAppsOverview());
}
const S=z.discriminatedUnion('action',[
 z.object({action:z.literal('toggle'),key:z.string().max(40),enabled:z.boolean()}),
 z.object({action:z.literal('meta'),key:z.string().max(40),name:z.string().max(60).optional(),
  desc:z.string().max(240).optional(),category:z.string().max(40).optional(),featured:z.boolean().optional()}),
 z.object({action:z.literal('store'),storeId:z.string().max(100),key:z.string().max(40),install:z.boolean()}),
 z.object({action:z.literal('bulk'),key:z.string().max(40),install:z.boolean(),
  storeIds:z.array(z.string().max(100)).max(500).optional()}),
]);
async function POSTHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const p=S.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Invalid input.'},{status:400});
 // Fresh-bind like billing/cron/plan-assign: a demoted/suspended/reset
 // owner snapshot must not bulk-install/uninstall apps across stores.
 const {assertOwnerFresh}=await import('@/lib/owner-admin');
 const stale=await assertOwnerFresh(owner);
 if(stale)return NextResponse.json({error:stale.error},{status:stale.status});
 const d=p.data;
 try{
  const r=d.action==='toggle'?await setAppEnabled(owner.email,d.key,d.enabled)
   :d.action==='meta'?await updateAppMeta(owner.email,d.key,d)
   :d.action==='store'?await setStoreApp(owner.email,d.storeId,d.key,d.install)
   :await bulkSetStoreApp(owner.email,d.key,d.install,d.storeIds);
  return NextResponse.json(r,{status:r.ok?200:(r as any).status||400});
 }catch{return NextResponse.json({error:'Could not update apps.'},{status:500})}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
