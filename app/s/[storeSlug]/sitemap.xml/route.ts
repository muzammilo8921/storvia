import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {storeCanonicalUrl} from '@/lib/seo';import {listedProductWhere} from '@/lib/products';
import {POLICY_DEFS} from '@/lib/policies';import {escapeHtml} from '@/lib/utils';import {isPublicHttpUrl} from '@/lib/url-guard';
import {isStorefrontClosed} from '@/lib/tenant'; // dec31-next110
export const dynamic='force-dynamic';
/** Per-store sitemap (Shopify parity): /s/<slug>/sitemap.xml lists only this
 * store's indexable URLs — home, shop, non-empty collections, listed
 * products, published pages/policies/posts. Hidden/unlisted/scheduled/
 * noindex content is excluded (same rules as shop/search). Suspended or
 * paused stores serve an empty urlset so nothing stays indexed. The global
 * /sitemap.xml still covers every store; this is the per-store view a
 * merchant can submit for their own store. */
export async function GET(_req:Request,{params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 if(!store)return new Response('Store not found',{status:404});
 const base=storeCanonicalUrl(store as any,'/'); // verified custom domain wins
 // dec31-next110: plan-paused / corrupt-settings stores enumerated too
 const closed=isStorefrontClosed(store as any,(store as any).settingsObj);
 const urls:{loc:string;lastmod?:Date;freq:string;pri:string;img?:string}[]=[];
 if(!closed){
  const now=new Date();
  const live={published:true,noindex:false,OR:[{publishAt:null},{publishAt:{lte:now}}]};
  const [products,collections,pages,posts]=await Promise.all([
   prisma.product.findMany({where:{storeId:store.id,...listedProductWhere()},
    select:{id:true,slug:true,image:true,updatedAt:true},orderBy:{updatedAt:'desc'},take:10000}),
   prisma.collection.findMany({where:{storeId:store.id,noindex:false,
     products:{some:listedProductWhere()}},
    select:{slug:true,image:true,updatedAt:true},orderBy:{title:'asc'},take:1000}),
   prisma.page.findMany({where:{storeId:store.id,...live},
    select:{slug:true,updatedAt:true},orderBy:{updatedAt:'desc'},take:1000}),
   prisma.blogPost.findMany({where:{storeId:store.id,...live},
    select:{slug:true,image:true,updatedAt:true},orderBy:{updatedAt:'desc'},take:1000}),
  ]); // no catch-to-empty: a DB failure served a home-only sitemap (200, cached 1h) that deindexes every product; 500 lets crawlers retry
  urls.push(
   {loc:base,lastmod:store.updatedAt,freq:'daily',pri:'1.0'},
   {loc:`${base}/shop`,lastmod:store.updatedAt,freq:'daily',pri:'0.9'},
   {loc:`${base}/collections`,lastmod:store.updatedAt,freq:'weekly',pri:'0.8'},
   {loc:`${base}/blog`,freq:'weekly',pri:'0.5'},
   {loc:`${base}/policies`,freq:'monthly',pri:'0.3'},
   ...POLICY_DEFS.map(p=>({loc:`${base}/policies/${p.slug}`,freq:'monthly',pri:'0.3'})),
   ...collections.map(c=>({loc:`${base}/collections/${encodeURIComponent(c.slug)}`,
     lastmod:c.updatedAt,freq:'weekly',pri:'0.7',img:c.image||undefined})),
   ...products.map(p=>({loc:`${base}/product/${encodeURIComponent(p.slug||p.id)}`,
     lastmod:p.updatedAt,freq:'weekly',pri:'0.8',img:p.image||undefined})),
   ...pages.map(p=>({loc:`${base}/pages/${encodeURIComponent(p.slug)}`,
     lastmod:p.updatedAt,freq:'monthly',pri:'0.5'})),
   ...posts.map(p=>({loc:`${base}/blog/${encodeURIComponent(p.slug)}`,
     lastmod:p.updatedAt,freq:'monthly',pri:'0.6',img:p.image||undefined})),
  );
 }
 const seen=new Set<string>();
 const body=urls.filter(u=>seen.has(u.loc)?false:(seen.add(u.loc),true)).slice(0,45000)
  .map(u=>`<url><loc>${escapeHtml(u.loc)}</loc>`+
   (u.lastmod?`<lastmod>${new Date(u.lastmod).toISOString()}</lastmod>`:'')+
   `<changefreq>${u.freq}</changefreq><priority>${u.pri}</priority>`+
   (u.img&&isPublicHttpUrl(u.img)? // legacy loopback/userinfo images must not be handed to crawlers
   `<image:image><image:loc>${escapeHtml(u.img)}</image:loc></image:image>`:'')+
   `</url>`).join('');
 const xml=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${body}</urlset>`;
 return new Response(xml,{headers:{'Content-Type':'application/xml; charset=utf-8',
  'Cache-Control':closed?'no-store':'public, max-age=3600'}});
}
