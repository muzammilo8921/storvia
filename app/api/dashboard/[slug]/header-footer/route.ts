import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {assertStoreWritable} from '@/lib/tenant';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {headerFooterSchema,normalizeHeaderFooter,resolveHref} from '@/lib/header-footer';
import {jsonRoute} from '@/lib/api-error';
import {updateStoreThemeCas} from '@/lib/store-settings-cas';
/** Header & footer editor API (complete100/050). Merges into Store.theme JSON
 * preserving every other theme key; owner/admin only (same rule as theme). */
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const theme=parseJSON<any>(ctx.store.theme,{});
 return NextResponse.json({data:normalizeHeaderFooter(theme),announcement:theme.announcement||'',headerStyle:theme.headerStyle||'classic'});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const p=headerFooterSchema.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Invalid input'},{status:400});
 const clean=(links:{label:string;href:string}[])=>links.filter(l=>l.label.trim());
 const header={...p.data.header,nav:clean(p.data.header.nav)};
 const footer={...p.data.footer,columns:p.data.footer.columns.filter(c=>c.title.trim()).map(c=>({...c,links:clean(c.links)}))};
 // CAS over the fresh theme blob (auth snapshot resurrected concurrent
 // publish/menus/currency edits).
 const cas=await updateStoreThemeCas(ctx.store.id,({theme:old})=>({
  theme:{...old,header,footer,announcementOn:header.showAnnouncement,
   announcementLink:header.announcementLink?resolveHref(slug,header.announcementLink):''},
  value:true}));
 if(!cas.ok)return NextResponse.json({error:cas.error},{status:cas.status});
 // Keep the live StoreTheme row's payload in sync so a later draft publish
 // (or snapshot restore) never resurrects stale chrome. CAS on the exact
 // payload+version read: an unconditional write clobbered a concurrent
 // draft autosave/publish of the live row.
 try{
  for(let attempt=0;attempt<6;attempt++){
   const live=await (prisma as any).storeTheme.findFirst(
    {where:{storeId:ctx.store.id,status:'live'}});
   if(!live)break;
   const payload=JSON.parse(live.payload||'{}');
   payload.header=header;payload.footer=footer;
   const claimed=await (prisma as any).storeTheme.updateMany({
    where:{id:live.id,status:'live',payload:live.payload,version:live.version},
    data:{payload:JSON.stringify(payload),version:{increment:1}}});
   if(claimed.count===1)break;
  }
 }catch{/* drafts table not pushed yet */}
 return NextResponse.json({ok:true,data:{header,footer}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
