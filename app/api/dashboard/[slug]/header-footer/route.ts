import {NextResponse} from 'next/server';
import {assertStoreWritable} from '@/lib/tenant';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {headerFooterSchema,normalizeHeaderFooter,resolveHref} from '@/lib/header-footer';
import {jsonRoute} from '@/lib/api-error';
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
 const p=headerFooterSchema.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Invalid input'},{status:400});
 const clean=(links:{label:string;href:string}[])=>links.filter(l=>l.label.trim());
 const header={...p.data.header,nav:clean(p.data.header.nav)};
 const footer={...p.data.footer,columns:p.data.footer.columns.filter(c=>c.title.trim()).map(c=>({...c,links:clean(c.links)}))};
 const theme={...parseJSON<any>(ctx.store.theme,{}),header,footer,announcementOn:header.showAnnouncement,announcementLink:header.announcementLink?resolveHref(slug,header.announcementLink):''};
 await prisma.store.update({where:{id:ctx.store.id},data:{theme:JSON.stringify(theme)}});
 // Keep the live StoreTheme row's payload in sync so a later draft publish
 // (or snapshot restore) never resurrects stale chrome.
 try{
  const live=await (prisma as any).storeTheme.findFirst(
   {where:{storeId:ctx.store.id,status:'live'}});
  if(live){
   const payload=JSON.parse(live.payload||'{}');
   payload.header=header;payload.footer=footer;
   await (prisma as any).storeTheme.update({where:{id:live.id},
    data:{payload:JSON.stringify(payload),version:{increment:1}}});
  }
 }catch{/* drafts table not pushed yet */}
 return NextResponse.json({ok:true,data:{header,footer}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
