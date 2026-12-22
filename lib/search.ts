import {prisma} from '@/lib/prisma';
/** Storefront search (complete100/085): tokenized multi-term matching across
 * title, description, SKU, slug, collection and variant title/SKU, ranked by
 * relevance (exact title > title prefix > title term > sku > collection >
 * description), featured as tie-break. SQLite `contains` is ASCII
 * case-insensitive; scoring lowercases in JS so ranking is case-insensitive. */
export const SEARCH_MAX_Q=100;
export function searchTerms(q:string){return q.toLowerCase().trim().slice(0,SEARCH_MAX_Q).split(/\s+/).filter(Boolean).slice(0,8)}
function termWhere(t:string){return {OR:[{title:{contains:t}},{description:{contains:t}},{sku:{contains:t}},{slug:{contains:t}},
 {collection:{title:{contains:t}}},{variants:{some:{OR:[{title:{contains:t}},{sku:{contains:t}}]}}}]}}
export function scoreProduct(p:any,terms:string[],q:string){
 const title=(p.title||'').toLowerCase(),desc=(p.description||'').toLowerCase(),sku=(p.sku||'').toLowerCase(),
  coll=(p.collection?.title||'').toLowerCase();let s=0;
 if(title===q)s+=100; else if(title.startsWith(q))s+=60; else if(title.includes(q))s+=40;
 for(const t of terms){ if(title.split(/[^a-z0-9]+/).includes(t))s+=15; else if(title.includes(t))s+=10;
  if(sku===t)s+=25; else if(sku.includes(t))s+=8;
  if(coll.includes(t))s+=6; if(desc.includes(t))s+=3;
  if((p.variants||[]).some((v:any)=>(v.title||'').toLowerCase().includes(t)||(v.sku||'').toLowerCase()===t))s+=5; }
 if(p.featured)s+=2; if(p.stock>0)s+=1; return s;
}
export async function searchProducts(storeId:string,q:string,opts:{collectionSlug?:string;sort?:string;take?:number}={}){
 const terms=searchTerms(q);
 const rows=await prisma.product.findMany({where:{storeId,status:'active',
   ...(terms.length?{AND:terms.map(termWhere)}:{}),
   ...(opts.collectionSlug?{collection:{slug:opts.collectionSlug}}:{})},
  include:{collection:{select:{title:true,slug:true}},variants:{select:{title:true,sku:true}},
   reviews:{where:{status:'approved'},select:{rating:true}}},
  orderBy:{createdAt:'desc'},take:opts.take?Math.max(opts.take*4,opts.take):500});
 const scored=rows.map(p=>({p,score:scoreProduct(p,terms,q.toLowerCase().trim())}));
 const sort=opts.sort||(terms.length?'relevance':'new');
 if(sort==='price-low')scored.sort((a,b)=>a.p.price-b.p.price);
 else if(sort==='price-high')scored.sort((a,b)=>b.p.price-a.p.price);
 else if(sort==='title')scored.sort((a,b)=>a.p.title.localeCompare(b.p.title));
 else if(sort==='relevance')scored.sort((a,b)=>b.score-a.score||b.p.createdAt.getTime()-a.p.createdAt.getTime());
 const out=scored.map(x=>x.p);
 return opts.take?out.slice(0,opts.take):out;
}
/** Did-you-mean: closest catalog title word by edit distance, for 0 results. */
function dist(a:string,b:string){const d=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){let prev=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const t=d[j];
  d[j]=Math.min(d[j]+1,d[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=t}}return d[b.length]}
export async function suggestQuery(storeId:string,q:string):Promise<string|null>{
 const terms=searchTerms(q);if(!terms.length)return null;
 const rows=await prisma.product.findMany({where:{storeId,status:'active'},select:{title:true},take:500});
 const words=[...new Set(rows.flatMap(r=>r.title.toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>2)))];
 const fixed=terms.map(t=>{if(words.includes(t)||t.length<3)return t;
  let best=t,bd=3;for(const w of words){const d=dist(t,w);if(d<bd){bd=d;best=w}}return best});
 const s=fixed.join(' ');return s!==terms.join(' ')?s:null;
}
export async function searchExtras(storeId:string,q:string){
 const terms=searchTerms(q);if(!terms.length)return {collections:[],pages:[],posts:[]};
 const [collections,pages,posts]=await Promise.all([
  prisma.collection.findMany({where:{storeId,AND:terms.map(t=>({title:{contains:t}}))},take:5}),
  prisma.page.findMany({where:{storeId,published:true,AND:terms.map(t=>({OR:[{title:{contains:t}},{body:{contains:t}}]}))},take:5}),
  prisma.blogPost.findMany({where:{storeId,published:true,AND:terms.map(t=>({OR:[{title:{contains:t}},{excerpt:{contains:t}},{body:{contains:t}}]}))},take:5})]);
 return {collections,pages,posts};
}
