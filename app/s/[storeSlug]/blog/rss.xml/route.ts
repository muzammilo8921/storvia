import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';
import {autoExcerpt} from '@/lib/blog';import {escapeHtml} from '@/lib/utils';
export const dynamic='force-dynamic';
/** Per-store RSS 2.0 feed of published blog posts (agent 076). */
export async function GET(req:Request,{params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 if(!store)return new Response('Store not found',{status:404});
 const origin=new URL(req.url).origin;
 const posts=await prisma.blogPost.findMany({where:{storeId:store.id,published:true},orderBy:{createdAt:'desc'},take:50});
 const items=posts.map(p=>{
  const link=`${origin}/s/${storeSlug}/blog/${p.slug}`;
  return `<item><title>${escapeHtml(p.title)}</title><link>${escapeHtml(link)}</link>`+
   `<guid isPermaLink="true">${escapeHtml(link)}</guid>`+
   `<pubDate>${p.createdAt.toUTCString()}</pubDate>`+
   `<description>${escapeHtml(autoExcerpt(p,300))}</description></item>`;
 }).join('');
 const xml=`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>`+
  `<title>${escapeHtml(store.name)} Blog</title>`+
  `<link>${escapeHtml(`${origin}/s/${storeSlug}/blog`)}</link>`+
  `<description>${escapeHtml(store.description||`Latest posts from ${store.name}`)}</description>`+
  `<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>${items}</channel></rss>`;
 return new Response(xml,{headers:{'Content-Type':'application/rss+xml; charset=utf-8','Cache-Control':'public, max-age=300'}});
}
