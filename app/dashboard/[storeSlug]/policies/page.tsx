import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {PagesEditor} from '@/components/pages-editor';
import {POLICY_DEFS,defaultPolicyBody,findPolicyPage,policyStatuses} from '@/lib/policies';
import {isOwnerAdmin} from '@/lib/tenant';
export const dynamic='force-dynamic';
export const metadata={title:'Policies'}; // dec30-next99 own tab title (was layout default)

// Dedicated Policies section: the five standard store policies, each a real
// Page row the merchant edits below. Missing ones are created once with
// ready-made text personalised to the store, so every store's policy links
// (/s/<store>/policies/…) work from day one. Pages seeded before this
// section existed (shipping, returns) are recognised by alias, not duplicated.
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 let pages=await prisma.page.findMany({where:{storeId:ctx.store.id},orderBy:{createdAt:'asc'}});
 const missing=POLICY_DEFS.filter(def=>!findPolicyPage(pages,def));
 if(missing.length){
  await prisma.page.createMany({data:missing.map(def=>({
   storeId:ctx.store.id,title:def.title,slug:def.slug,
   body:defaultPolicyBody(def,ctx.store.name),published:true}))}).catch(()=>{});
  pages=await prisma.page.findMany({where:{storeId:ctx.store.id},orderBy:{createdAt:'asc'}});
 }
 const statuses=policyStatuses(storeSlug,pages as any);
 const policyPages=statuses.map(s=>s.page).filter(Boolean);
 return <div><h1>Policies</h1>
  <p className="muted">Live at <code>/s/{storeSlug}/policies</code> · {isOwnerAdmin(ctx.role)?'edits go live on save.':'staff can edit draft policies only — live policies are owner/admin only.'}</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(200px,100%),1fr))',gap:12,margin:'18px 0'}}>
   {statuses.map(({def,page,live,url})=><div key={def.key} className="card" style={{padding:16}}>
    <strong>{def.title}</strong>
    <p className="muted" style={{fontSize:13,margin:'8px 0'}}>{def.blurb}</p>
    <p style={{fontSize:13,margin:'0 0 16px'}}>{live?'🟢 Live for customers':'⚪ Hidden (draft)'}
     {page&&page.slug!==def.slug?' · using your existing page':''}</p>
    <a className="btn secondary small" href={url} target="_blank" rel="noreferrer">View policy ↗</a>
   </div>)}
  </div>
  <PagesEditor slug={storeSlug} pages={JSON.parse(JSON.stringify(policyPages))} canManage={isOwnerAdmin(ctx.role)} hideCreate/>
 </div>;
}
