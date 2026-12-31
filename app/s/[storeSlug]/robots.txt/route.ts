import {getStore} from '@/lib/store';import {storeCanonicalUrl,verifiedDomain} from '@/lib/seo';
import {isStorefrontClosed} from '@/lib/tenant'; // dec31-next110
export const dynamic='force-dynamic';
/** Per-store robots.txt (Shopify parity): /s/<slug>/robots.txt. Crawlers only
 * honour robots.txt at a domain root, so today the global /robots.txt (same
 * private-path rules, wildcarded per store) is the enforced one; this gives
 * each merchant their own file + sitemap line, ready for custom domains.
 * Suspended/paused stores disallow everything. */
export async function GET(_req:Request,{params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 if(!store)return new Response('Store not found',{status:404});
 const root=verifiedDomain(store.settingsObj)?'':`/s/${encodeURIComponent(storeSlug)}`;
 // dec31-next110: plan-paused / corrupt-settings stores allowed too
 const closed=isStorefrontClosed(store as any,(store as any).settingsObj);
 const lines=closed
  ?['User-agent: *',`Disallow: ${root||'/'}`]
  :['User-agent: *',`Allow: ${root}/`,
    ...['account','cart','checkout','confirmation','recover','search','track','unsubscribe','wishlist','confirm-subscription','discount','gift-card','subscriptions']
      .map(p=>`Disallow: ${root}/${p}`),
    '',`Sitemap: ${storeCanonicalUrl(store as any,'/sitemap.xml')}`];
 return new Response(lines.join('\n')+'\n',{headers:{
  'Content-Type':'text/plain; charset=utf-8','Cache-Control':closed?'no-store':'public, max-age=3600'}});
}
