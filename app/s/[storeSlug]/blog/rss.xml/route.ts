import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {autoExcerpt} from '@/lib/blog';import {escapeHtml} from '@/lib/utils';
import {storeCanonicalUrl} from '@/lib/seo';import {liveWhere,displayDate,tagList} from '@/lib/content';
import {isStorefrontClosed} from '@/lib/tenant'; // dec31-next110
export const dynamic='force-dynamic';
/** Per-store RSS 2.0 feed of published blog posts (agent 076).
 *  dec31-next110: route handlers bypass the storefront layout gate, so
 *  a suspended / plan-paused / seller-closed store served its posts,
 *  excerpts, authors and tags here (public-cached) while every page
 *  was blocked. Closed = empty channel, no-store, posts never queried. */
export async function GET(req:Request,{params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 if(!store)return new Response('Store not found',{status:404});
 const closed=isStorefrontClosed(store as any,(store as any).settingsObj);
 const posts=closed?[]:await prisma.blogPost.findMany({where:{storeId:store.id,noindex:false,...liveWhere()},orderBy:[{publishAt:'desc'},{createdAt:'desc'}],take:50});
 const items=posts.map(p=>{
  const link=storeCanonicalUrl(store as any,`/blog/${encodeURIComponent(p.slug)}`);
  return `<item><title>${escapeHtml(p.title)}</title><link>${escapeHtml(link)}</link>`+
   `<guid isPermaLink="true">${escapeHtml(link)}</guid>`+
   `<pubDate>${displayDate(p).toUTCString()}</pubDate>`+
   (p.authorName?`<author>${escapeHtml(p.authorName)}</author>`:'')+
   tagList(p.tags).map(t=>`<category>${escapeHtml(t)}</category>`).join('')+
   `<description>${escapeHtml(autoExcerpt(p,300))}</description></item>`;
 }).join('');
 const xml=`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>`+
  `<title>${escapeHtml(store.name)} Blog</title>`+
  `<link>${escapeHtml(storeCanonicalUrl(store as any,'/blog'))}</link>`+
  `<atom:link href="${escapeHtml(storeCanonicalUrl(store as any,'/blog/rss.xml'))}" rel="self" type="application/rss+xml"/>`+
  (closed?'':`<description>${escapeHtml(store.description||`Latest posts from ${store.name}`)}</description>`)+
  `<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>${items}</channel></rss>`;
 return new Response(xml,{headers:{'Content-Type':'application/rss+xml; charset=utf-8',
  'Cache-Control':closed?'no-store':'public, max-age=300'}});
}
