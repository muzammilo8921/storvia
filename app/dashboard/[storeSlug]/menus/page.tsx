import {requireStore} from '@/lib/auth';import {parseJSON} from '@/lib/utils';
import {prisma} from '@/lib/prisma';import {normalizeMenus} from '@/lib/menus';
import {MenusEditor} from '@/components/menus-editor';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const theme=parseJSON<any>(ctx.store.theme,{});
 const [collections,products,pages]=await Promise.all([
  prisma.collection.findMany({where:{storeId:ctx.store.id},select:{slug:true,title:true},orderBy:{title:'asc'}}),
  prisma.product.findMany({where:{storeId:ctx.store.id,status:'active'},select:{id:true,title:true},orderBy:{title:'asc'},take:200}),
  prisma.page.findMany({where:{storeId:ctx.store.id,published:true},select:{slug:true,title:true},orderBy:{title:'asc'}}),
 ]);
 return <div><h1>Menus &amp; Navigation</h1>
  <p className="muted">Create menus for your header, footer and mobile navigation. Add dropdown sub-items and link to collections, products, pages or any URL — saved to your store and shown on the storefront.</p>
  <MenusEditor slug={storeSlug} initial={normalizeMenus(theme).map(m=>({...m,items:m.items.map(i=>({...i,children:i.children.map(c=>({...c,children:[]}))}))}))} targets={{collections,products,pages}}/>
 </div>;
}
