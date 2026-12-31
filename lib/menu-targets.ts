import {prisma} from './prisma';
import {liveWhere} from './content';
import {POLICY_DEFS} from './policies';
import type {MenuTargets} from './menus';
/** Menu link targets for a store (FEATURE-PARITY §12): collections, active
 * products, live pages/posts, policies. Targets store row IDs so slug
 * renames never break a menu; legacy slug targets migrate on save. */
export async function menuTargetLists(storeId:string){
 const now=new Date();
 const [collections,products,pages,posts]=await Promise.all([
  prisma.collection.findMany({where:{storeId},select:{id:true,slug:true,title:true},orderBy:{title:'asc'}}),
  prisma.product.findMany({where:{storeId,status:'active'},select:{id:true,title:true},orderBy:{title:'asc'},take:500}),
  prisma.page.findMany({where:{storeId,...liveWhere(now)},select:{id:true,slug:true,title:true},orderBy:{title:'asc'}}),
  prisma.blogPost.findMany({where:{storeId,...liveWhere(now)},select:{id:true,slug:true,title:true},orderBy:{createdAt:'desc'},take:500}),
 ]);
 return{collections,products,pages,posts,
  policies:POLICY_DEFS.map(d=>({slug:d.slug,title:d.title}))};
}
export type MenuTargetLists=Awaited<ReturnType<typeof menuTargetLists>>;
/** id -> slug maps for render-time resolution + dead-target filtering. */
export function menuTargetMaps(t:MenuTargetLists):MenuTargets{
 const map=(rows:{id:string;slug:string}[])=>Object.fromEntries(
  (Array.isArray(rows)?rows:[]).filter(r=>r&&r.id&&r.slug).map(r=>[r.id,r.slug]));
 return{collection:map(t.collections),page:map(t.pages),post:map(t.posts)};
}
/** Validate + normalise menu item targets to IDs (accepts legacy slugs).
 * Returns an error string, or null and mutates items in place. */
export function normalizeMenuTargets(menus:any[],t:MenuTargetLists):string|null{
 const byType:Record<string,Map<string,string>>={
  collection:new Map(t.collections.flatMap(c=>[[c.id,c.id],[c.slug,c.id]])),
  page:new Map(t.pages.flatMap(c=>[[c.id,c.id],[c.slug,c.id]])),
  post:new Map(t.posts.flatMap(c=>[[c.id,c.id],[c.slug,c.id]])),
  product:new Map(t.products.map(c=>[c.id,c.id])),
  policy:new Map(t.policies.map(c=>[c.slug,c.slug])),
 };
 const walk=(items:any[]):string|null=>{
  for(const it of items||[]){
   // dec30-next78: type='constructor' resolved to the Object constructor
   // and map.get crashed menu save; unknown types stay unvalidated here
   // only when they are not target types at all (own keys only).
   const map=Object.prototype.hasOwnProperty.call(byType,it.type)?byType[it.type]:undefined;
   if(map){
    const id=map.get(it.target);
    if(!id)return `"${it.label}" links to a ${it.type} that does not exist (or is not published) in this store.`;
    it.target=id;
   }
   const e=walk(it.children||[]);if(e)return e;
  }
  return null;
 };
 for(const m of menus){const e=walk(m.items);if(e)return e}
 return null;
}
