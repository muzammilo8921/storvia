import {randomUUID} from 'node:crypto';
import {prisma} from './prisma';
import {APP_CATALOG,APP_KEYS,installedApps,type AppDef} from './apps';
import {logActivity} from './auth';
import {mutatePlatformSetting} from './platform-setting-cas';
import {isOnValue} from './validation'; // dec30-next83

// Owner apps management (agent 018). Catalog definitions stay in lib/apps.ts
// (keys gate real storefront features); owner overrides (enabled/name/desc/
// category/featured) persist in PlatformSetting key "appCatalog" — no schema
// change. Disabling an app strips it from every store so hasApp() gating
// turns the feature off everywhere immediately, and the dashboard install
// route refuses re-install while disabled.
export type ManagedApp=AppDef&{enabled:boolean;featured:boolean;installs:number;adoption:number};
type Override={enabled?:boolean;featured?:boolean;name?:string;desc?:string;category?:string};
const SETTING_KEY='appCatalog';
// Wrong-type stored enabled ("false"/0/unknown present value) is OFF:
// only absent or explicit true-ish leaves the app enabled.
const appEnabled=(o:any)=>o?.enabled===undefined||o?.enabled===null||o?.enabled===''
 ||isOnValue(o?.enabled); // dec30-next83: ' TRUE ' read disabled
function parseOverrides(raw:string|null|undefined):Record<string,Override>{
 if(!raw?.trim())return{};
 // Corrupt/non-object doc is the same wipe as a failed read: parseJSON
 // fallback {} read as "nothing disabled" and the next save wrote it
 // over every override. Throw, doc intact.
 let v:any;try{v=JSON.parse(raw)}catch{v=null}
 if(!v||typeof v!=='object'||Array.isArray(v))
  throw new Error('App catalog data is corrupted. Contact support.');
 // Per-entry corruption is the same resurrection in miniature
 // (dec29-next76): a non-object entry ('disabled'/null/[]/0) read as
 // enabled because entry?.enabled was undefined, and a meta edit spread
 // it back into an object with enabled absent. Present-but-invalid
 // entry = disabled until the owner re-saves it; wrong-type
 // name/desc/category drop to the catalog strings instead of leaking
 // objects into the DTO. Legit entries pass through unchanged.
 const out:Record<string,Override>={};
 for(const [k,e] of Object.entries(v)){
  if(!e||typeof e!=='object'||Array.isArray(e)){out[k]={enabled:false};continue}
  const o:Override={};
  if((e as any).enabled!==undefined)o.enabled=(e as any).enabled;
  if(typeof (e as any).featured==='boolean')o.featured=(e as any).featured;
  else if((e as any).featured!==undefined)o.featured=(e as any).featured;
  for(const f of ['name','desc','category'] as const)
   if(typeof (e as any)[f]==='string')o[f]=(e as any)[f];
  out[k]=o;
 }
 return out;
}
async function getOverrides():Promise<Record<string,Override>>{
 // No catch-to-{}: a failed read read as "nothing disabled" (install
 // gate re-opened) and setAppEnabled/updateAppMeta then SAVED that
 // empty doc over every stored override, wiping the disabled list.
 // Throw instead — callers fail closed / 500 honestly, nothing wiped.
 const row=await prisma.platformSetting.findUnique({where:{key:SETTING_KEY}});
 return parseOverrides(row?.value);
}
/** CAS mutation (dec29-next54): plain read-modify-write upsert lost
 *  concurrent owner actions — disable-vs-meta (or disable-vs-disable)
 *  each read the same doc and the later save resurrected the app the
 *  earlier one disabled. Re-apply over the fresh doc on a CAS miss. */
async function mutateOverrides(fn:(o:Record<string,Override>)=>void){
 await mutatePlatformSetting(SETTING_KEY,raw=>{
  const o=parseOverrides(raw);fn(o);return JSON.stringify(o);});
}
/** Atomic per-store app toggle. Store.apps is a JSON string, so a plain
 *  read-modify-write loses concurrent toggles (install A + uninstall B in
 *  two tabs -> one silently reverts). Lock the store row inside a
 *  transaction and re-read under the lock. Returns the new installed list,
 *  or null when the store does not exist. */
export async function toggleStoreAppAtomic(storeId:string,key:string,install:boolean):Promise<string[]|null>{
 return (prisma as any).$transaction(async(tx:any)=>{
  if(install){
   // Install-vs-disable race (dec29-next54): the route pre-check
   // (isAppEnabled) is not atomic with this toggle — an install that
   // passed it just before the owner disabled the app committed AFTER
   // the disable strip loop passed its store, resurrecting a disabled
   // app. Lock the overrides row first (creating the empty doc so the
   // lock exists even before any override was saved; lock order
   // platform->store matches disable's CAS-write->strip), then decide
   // on the locked value: a concurrent disable either already landed
   // (refuse here) or waits for this install and strips it after.
   await tx.$queryRawUnsafe(
    'INSERT INTO "PlatformSetting" ("id","key","value","updatedAt") VALUES ($1,$2,$3,NOW()) ON CONFLICT ("key") DO NOTHING',
    randomUUID(),SETTING_KEY,'{}');
   const cat=await tx.$queryRawUnsafe(
    'SELECT "value" FROM "PlatformSetting" WHERE "key" = $1 FOR UPDATE',SETTING_KEY);
   if(!appEnabled(parseOverrides(cat[0]?.value)[key]))
    throw Object.assign(new Error('This app is disabled platform-wide by the owner.'),
     {code:'APP_DISABLED'});
  }
  const rows=await tx.$queryRawUnsafe(
   'SELECT "apps" FROM "Store" WHERE "id" = $1 FOR UPDATE',storeId);
  if(!rows?.length)return null;
  // Corrupt/non-array apps blob must not read as []: the toggle write
  // below would replace every installed app with just this one.
  if(typeof rows[0].apps==='string'&&rows[0].apps.trim()){
   let v:any;try{v=JSON.parse(rows[0].apps)}catch{v=null}
   if(!Array.isArray(v))throw new Error('Store apps data is corrupted. Contact support.');}
  const cur=new Set(installedApps({apps:rows[0].apps}));
  install?cur.add(key):cur.delete(key);
  const apps=[...cur];
  await tx.store.update({where:{id:storeId},data:{apps:JSON.stringify(apps)}});
  return apps;
 });
}
export async function isAppEnabled(key:string):Promise<boolean>{
 if(!APP_KEYS.includes(key))return false;
 const o=await getOverrides();return appEnabled(o[key]);
}
/** Catalog as store owners should see it: enabled only, owner-renamed,
 *  owner-featured apps first (stable: catalog order kept within each group).
 *  The featured flag used to be dropped here, so the owner's Feature toggle
 *  changed nothing sellers could see. */
export async function visibleCatalog():Promise<(AppDef&{featured:boolean})[]>{
 const o=await getOverrides();
 return APP_CATALOG.filter(a=>appEnabled(o[a.key]))
  .map(a=>({...a,name:o[a.key]?.name||a.name,desc:o[a.key]?.desc||a.desc,category:o[a.key]?.category||a.category,
   featured:isOnValue(o[a.key]?.featured)}))
  .sort((x,y)=>Number(y.featured)-Number(x.featured));
}
export async function ownerAppsOverview(){
 const [overrides,stores]=await Promise.all([getOverrides(),
  prisma.store.findMany({orderBy:{createdAt:'desc'},
   select:{id:true,name:true,slug:true,plan:true,status:true,apps:true,owner:{select:{email:true}}}} as any)]);
 const list=(stores as any[]).map(s=>({id:s.id,name:s.name,slug:s.slug,plan:s.plan||'free',status:s.status,
  ownerEmail:s.owner?.email||'',apps:installedApps(s)}));
 const catalog:ManagedApp[]=APP_CATALOG.map(a=>{
  const o=overrides[a.key]||{};const installs=list.filter(s=>s.apps.includes(a.key)).length;
  return {...a,name:o.name||a.name,desc:o.desc||a.desc,category:o.category||a.category,
   enabled:appEnabled(o),featured:isOnValue(o.featured),installs,
   adoption:list.length?Math.round(installs/list.length*100):0};});
 return {catalog,stores:list,totalStores:list.length,
  totalInstalls:catalog.reduce((n,a)=>n+a.installs,0),
  enabledApps:catalog.filter(a=>a.enabled).length};
}
export async function setAppEnabled(actor:string,key:string,enabled:boolean){
 if(!APP_KEYS.includes(key))return{ok:false as const,error:'Unknown app.',status:400};
 await mutateOverrides(o=>{o[key]={...o[key],enabled}});
 let removedFrom=0;
 if(!enabled){ // real effect: uninstall everywhere so features turn off now
  const stores=await prisma.store.findMany({select:{id:true,apps:true}} as any);
  for(const s of stores as any[]){if(installedApps(s).includes(key)){
   await toggleStoreAppAtomic(s.id,key,false);removedFrom++;}}
 }
 await logActivity(actor,enabled?'app.enabled':'app.disabled',`${key}${removedFrom?` removed from ${removedFrom} store(s)`:''}`);
 return{ok:true as const,key,enabled,removedFrom};
}
export async function updateAppMeta(actor:string,key:string,meta:{name?:string;desc?:string;category?:string;featured?:boolean}){
 if(!APP_KEYS.includes(key))return{ok:false as const,error:'Unknown app.',status:400};
 await mutateOverrides(o=>{const cur={...o[key]};
  if(meta.name!==undefined)cur.name=meta.name.trim().slice(0,60)||undefined;
  if(meta.desc!==undefined)cur.desc=meta.desc.trim().slice(0,240)||undefined;
  if(meta.category!==undefined)cur.category=meta.category.trim().slice(0,40)||undefined;
  if(meta.featured!==undefined)cur.featured=meta.featured;
  o[key]=cur;});
 await logActivity(actor,'app.updated',key);
 return{ok:true as const,key};
}
export async function setStoreApp(actor:string,storeId:string,key:string,install:boolean){
 if(!APP_KEYS.includes(key))return{ok:false as const,error:'Unknown app.',status:400};
 if(install&&!(await isAppEnabled(key)))return{ok:false as const,error:'This app is disabled platform-wide by the owner.',status:403};
 const store=await prisma.store.findUnique({where:{id:storeId},select:{id:true,name:true,slug:true,apps:true}} as any) as any;
 if(!store)return{ok:false as const,error:'Store not found.',status:404};
 let apps:string[]|null;
 try{apps=await toggleStoreAppAtomic(storeId,key,install);}
 catch(e:any){if(e?.code==='APP_DISABLED')
  return{ok:false as const,error:'This app is disabled platform-wide by the owner.',status:403};
  throw e;}
 if(!apps)return{ok:false as const,error:'Store not found.',status:404};
 await logActivity(actor,install?'app.installed':'app.uninstalled',`${key} ${install?'on':'off'} ${store.slug}`);
 return{ok:true as const,storeId,slug:store.slug,apps};
}
export async function bulkSetStoreApp(actor:string,key:string,install:boolean,storeIds?:string[]){
 if(!APP_KEYS.includes(key))return{ok:false as const,error:'Unknown app.',status:400};
 if(install&&!(await isAppEnabled(key)))return{ok:false as const,error:'This app is disabled platform-wide by the owner.',status:403};
 const where=storeIds?.length?{id:{in:storeIds.slice(0,500)}}:{};
 const stores=await prisma.store.findMany({where,select:{id:true,apps:true}} as any) as any[];
 let changed=0;
 try{
  for(const s of stores){const had=installedApps(s).includes(key);
   if(had!==install){await toggleStoreAppAtomic(s.id,key,install);changed++;}}
 }catch(e:any){if(e?.code==='APP_DISABLED')
  return{ok:false as const,error:'This app is disabled platform-wide by the owner.',status:403};
  throw e;}
 await logActivity(actor,'app.bulk',`${key} ${install?'installed on':'removed from'} ${changed} store(s)`);
 return{ok:true as const,key,install,changed,total:stores.length};
}
