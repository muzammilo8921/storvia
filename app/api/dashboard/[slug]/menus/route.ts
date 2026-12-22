import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {menusSchema,normalizeMenus,syncLegacyNav} from '@/lib/menus';
/** Menus / navigation editor API (complete100/078). Menus live in
 * Store.theme.menus; saving also syncs legacy header.nav/footer.columns.
 * Owner/admin only (same rule as theme / header-footer). */
async function targets(storeId:string){
 const [collections,products,pages]=await Promise.all([
  prisma.collection.findMany({where:{storeId},select:{slug:true,title:true},orderBy:{title:'asc'}}),
  prisma.product.findMany({where:{storeId,status:'active'},select:{id:true,title:true},orderBy:{title:'asc'},take:200}),
  prisma.page.findMany({where:{storeId,published:true},select:{slug:true,title:true},orderBy:{title:'asc'}}),
 ]);
 return{collections,products,pages};
}
export async function GET(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const theme=parseJSON<any>(ctx.store.theme,{});
 return NextResponse.json({data:{menus:normalizeMenus(theme)},targets:await targets(ctx.store.id)});
}
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const p=menusSchema.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Invalid menus'},{status:400});
 const menus=p.data.menus;
 // Referenced collections/products/pages must belong to this store.
 const t=await targets(ctx.store.id);
 const valid={collection:new Set(t.collections.map(c=>c.slug)),product:new Set(t.products.map(x=>x.id)),page:new Set(t.pages.map(x=>x.slug))};
 for(const m of menus)for(const it of m.items)for(const x of[it,...it.children])
  if((x.type==='collection'||x.type==='product'||x.type==='page')&&!valid[x.type].has(x.target))
   return NextResponse.json({error:`"${x.label}" links to a ${x.type} that does not exist in this store.`},{status:400});
 const old=parseJSON<any>(ctx.store.theme,{});
 const theme={...old,menus,...syncLegacyNav(old,menus)};
 await prisma.store.update({where:{id:ctx.store.id},data:{theme:JSON.stringify(theme)}});
 return NextResponse.json({ok:true,data:{menus}});
}
