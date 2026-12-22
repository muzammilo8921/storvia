import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {PagesEditor} from '@/components/pages-editor';
import {POLICY_DEFS,defaultPolicyBody,findPolicyPage,policyStatuses} from '@/lib/policies';
export const dynamic='force-dynamic';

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
  <p className="muted">Your store&apos;s refund, privacy, terms, shipping and contact policies.
   Customers reach them at <code>/s/{storeSlug}/policies</code> and from your store footer.
   Edit any policy below — changes go live on save. Unpublish one to hide it.</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:12,margin:'18px 0'}}>
   {statuses.map(({def,page,live,url})=><div key={def.key} className="card" style={{padding:16}}>
    <strong>{def.title}</strong>
    <p className="muted" style={{fontSize:13,margin:'6px 0'}}>{def.blurb}</p>
    <p style={{fontSize:13,margin:'0 0 10px'}}>{live?'🟢 Live for customers':'⚪ Hidden (draft)'}
     {page&&page.slug!==def.slug?' · using your existing page':''}</p>
    <a className="btn secondary small" href={url} target="_blank" rel="noreferrer">View policy ↗</a>
   </div>)}
  </div>
  <PagesEditor slug={storeSlug} pages={JSON.parse(JSON.stringify(policyPages))}/>
 </div>;
}
