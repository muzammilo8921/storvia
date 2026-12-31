import Link from 'next/link';import {notFound} from 'next/navigation';
import {prisma} from '@/lib/prisma';import {OwnerStoreAction} from '@/components/owner-store-actions';import {PlanAssignSelect} from '@/components/plan-assign';import {money} from '@/lib/utils';
import {fmtDate,themeSummary,appList} from '@/lib/owner-stores';import {normalizeTaxSettings} from '@/lib/tax-settings';import {marketsFromSettings,PROVIDER_META} from '@/lib/markets';import {connectionStatuses} from '@/lib/payment-connections';
import {panelLabel} from '@/components/panel-label';import {themePresetLabel,installedAppLabel,themeColour,storeCategoryLabel} from '@/components/owner-store-labels';import {parseStoreSettings} from '@/lib/store-settings';
export const dynamic='force-dynamic';
export const metadata={title:'Store'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 const store=await prisma.store.findUnique({where:{id},include:{
  owner:{select:{id:true,name:true,email:true,role:true,status:true,emailVerifiedAt:true,createdAt:true}},
  _count:{select:{products:true,collections:true,orders:true,customers:true,discounts:true,subscribers:true,pages:true,posts:true,reviews:true,giftCards:true,staff:true}},
  orders:{orderBy:{createdAt:'desc'},take:10,select:{id:true,number:true,name:true,email:true,status:true,total:true,paymentMethod:true,createdAt:true}},
  products:{orderBy:{createdAt:'desc'},take:8,select:{id:true,title:true,price:true,stock:true,status:true}},
  staff:{select:{email:true,role:true,status:true}},
 }});
 if(!store)notFound();
 const [plans,agg,byStatus]=await Promise.all([
  prisma.plan.findMany({where:{active:true},orderBy:{price:'asc'}}),
  prisma.order.aggregate({where:{storeId:id,status:{not:'cancelled'}},_sum:{total:true},_count:{_all:true}}),
  prisma.order.groupBy({by:['status'],where:{storeId:id},_count:{_all:true}}),
 ]);
 const revenue=agg._sum.total||0;const t=themeSummary(store.theme);const apps=appList(store.apps);
 // next129: raw reads showed COD on for "false", [object Object]
 // contact, NaN fees. Normalized (markets/tax read the same blob keys).
 const settings=parseStoreSettings(store.settings);const mkt=marketsFromSettings(settings);const payConns=await connectionStatuses(store.id).catch(()=>[]);const tax=normalizeTaxSettings(settings);const c=store._count;const suspended=(store as any).status==='suspended';
 const primary=themeColour(t.primary);const accent=themeColour(t.accent);
 const stat=(label:string,value:string|number,delay=0)=><div className="card osd-stat" style={{padding:16,animationDelay:`${delay}ms`}}><div className="muted" style={{fontSize:13}}>{label}</div><div style={{fontSize:24,fontWeight:800}}>{value}</div></div>;
 const row=(k:string,v:React.ReactNode)=><tr key={k}><td className="muted" style={{width:190}}>{k}</td><td>{v}</td></tr>;
 return <div className="owner-store-detail"><style>{`
@keyframes osdFadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.owner-store-detail .osd-stat,.owner-store-detail .osd-card{animation:osdFadeUp .55s cubic-bezier(.22,1,.36,1) both}
.owner-store-detail .osd-stat{transition:transform .25s ease,box-shadow .25s ease}
.owner-store-detail .osd-stat:hover{transform:translateY(-3px);box-shadow:0 24px 48px rgba(101,163,13,.18),inset 0 1px 0 rgba(255,255,255,.95)}
.owner-store-detail .osd-card tbody tr{transition:background .2s ease}
.owner-store-detail .osd-card tbody tr:hover{background:rgba(255,255,255,.78)}
.owner-store-detail a:focus-visible,.owner-store-detail button:focus-visible,.owner-store-detail select:focus-visible{outline:2px solid rgba(101,163,13,.65);outline-offset:2px}
@media(prefers-reduced-motion:reduce){.owner-store-detail *{animation:none!important;transition:none!important}}
`}</style>
  <Link href="/owner/stores" className="muted panel-back">← Back to stores</Link>
  <div className="row" style={{justifyContent:'space-between',flexWrap:'wrap',marginTop:8}}>
   <div><h1 style={{margin:0}}>{store.name}</h1>
    <p className="muted">/s/{store.slug} · {storeCategoryLabel(store.category)} · created {fmtDate(store.createdAt)} · updated {fmtDate(store.updatedAt)}</p></div>
   <div className="row" style={{flexWrap:'wrap'}}>
    <Link className="btn secondary small" href={`/s/${store.slug}`} target="_blank" rel="noopener noreferrer" aria-label={`View storefront ${store.name} in a new tab`}>View storefront</Link>
    <Link className="btn secondary small" href={`/dashboard/${store.slug}`}>Open dashboard</Link>
    {(store as any).status==='suspended'
      ?<OwnerStoreAction action="store.activate" storeId={store.id} storeName={store.name} label="Unsuspend store"/>
      :<OwnerStoreAction action="store.suspend" storeId={store.id} storeName={store.name} label="Suspend store"/>}
    <OwnerStoreAction action="store.delete" storeId={store.id} storeName={store.name} label="Delete store" redirectTo="/owner/stores"/>
   </div></div>
  {store.description&&<p style={{marginTop:10}}>{store.description}</p>}
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(140px,100%),1fr))',gap:12,marginTop:18}}>
   {stat('Revenue',money(revenue),0)}{stat('Orders',c.orders,50)}{stat('Avg order',agg._count._all?money(revenue/agg._count._all):'—',100)}
   {stat('Products',c.products,150)}{stat('Customers',c.customers,200)}{stat('Subscribers',c.subscribers,250)}
   {stat('Collections',c.collections,300)}{stat('Reviews',c.reviews,350)}{stat('Staff',c.staff,400)}
  </div>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(300px,100%),1fr))',gap:16,marginTop:16}}>
   <div className="card osd-card" style={{animationDelay:'160ms'}}><h3>Owner & plan</h3><table><tbody>
    {row('Owner',<>{store.owner.name} <span className="muted">({store.owner.email})</span></>)}
    {row('Owner role / status',`${panelLabel(store.owner.role)} · ${panelLabel(store.owner.status)}${store.owner.emailVerifiedAt?' · email verified':' · email not verified'}`)}
    {row('Owner since',fmtDate(store.owner.createdAt))}
    {row('Store status',<span className="pill" style={suspended?{background:'#fee2e2',color:'#b91c1c'}:undefined}>{panelLabel((store as any).status)}</span>)}
    {row('Plan (manual assign)',<PlanAssignSelect storeId={store.id} storeName={store.name} plan={(store as any).plan||'free'} plans={plans.map(p=>p.name)}/>)}
    {row('Orders by status',byStatus.length?byStatus.map(s=>`${panelLabel(s.status)}: ${s._count._all}`).join(' · '):'No orders yet')}
   </tbody></table></div>
   <div className="card osd-card" style={{animationDelay:'230ms'}}><h3>Theme, apps & settings</h3><table><tbody>
    {row('Theme preset',<>{themePresetLabel(t.preset)} {primary&&<span className="pill osd-colour" style={{background:primary,color:'#fff'}}>{primary}</span>} {accent&&<span className="pill osd-colour" style={{background:accent,color:'#fff'}}>{accent}</span>}</>)}
    {row('Currency',settings.currency)}
    {row('Installed apps',apps.length?apps.map(installedAppLabel).filter(Boolean).join(', ')||'None':'None')}
    {row('Contact',[settings.email,settings.phone,settings.address].filter(Boolean).join(' · ')||'Not set')}
    {row('Shipping',`Fee ${money(settings.shippingFee)} · free over ${money(settings.freeShippingOver)} · COD ${settings.codEnabled?'on':'off'}`)}
    {row('Tax',tax.taxEnabled?`${tax.taxLabel} ${tax.taxPercent}%${tax.taxInclusive?' (included in prices)':''}${tax.taxOnShipping?' · on shipping too':''}${tax.taxRegionRates.length?` · ${tax.taxRegionRates.length} region rate${tax.taxRegionRates.length===1?'':'s'}`:''} · Tax ID / NTN: ${tax.taxId||'not set'}`:`Off · Tax ID / NTN: ${tax.taxId||'not set'}`)}
    {row('Business country / markets',`${mkt.businessCountry} · ${mkt.markets.map(m=>`${m.country} ${m.currency}${m.codEnabled?' COD':''}`).join(', ')}`)}
    {row('Payment providers',payConns.length?payConns.map(c=>`${PROVIDER_META[c.provider as keyof typeof PROVIDER_META]?.label||panelLabel(c.provider)}: ${panelLabel(c.status)} (${panelLabel(c.mode)})`).join(' · '):'Manual only (COD/bank)')}
    {row('Pixels / analytics',[settings.metaPixelId&&'Meta',settings.tiktokPixelId&&'TikTok',settings.gaId&&'GA',settings.gtmId&&'GTM'].filter(Boolean).join(', ')||'None connected')}
    {row('Content',`${c.pages} pages · ${c.posts} blog posts · ${c.discounts} discounts · ${c.giftCards} gift cards`)}
    {row('Staff list',store.staff.length?store.staff.map(s=>`${s.email} (${panelLabel(s.role)}, ${panelLabel(s.status)})`).join('; '):'No staff invited')}
   </tbody></table></div>
  </div>
  <div className="card osd-card" style={{overflowX:'visible',marginTop:16,padding:8,animationDelay:'300ms'}}><h3 style={{padding:'8px 12px'}}>Recent orders</h3><table>
   <thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Payment</th><th>Total</th><th>Date</th></tr></thead>
   <tbody>{store.orders.map(o=><tr key={o.id}><td>{o.number}</td><td data-label="Customer">{o.name}<div className="muted">{o.email}</div></td>
    <td><span className="pill">{panelLabel(o.status)}</span></td><td data-label="Payment">{panelLabel(o.paymentMethod)}</td><td data-label="Total">{money(o.total)}</td><td data-label="Date">{fmtDate(o.createdAt)}</td></tr>)}
    {store.orders.length===0&&<tr><td colSpan={6} className="muted" style={{padding:20}}>No orders placed in this store yet.</td></tr>}
   </tbody></table></div>
  <div className="card osd-card" style={{overflowX:'visible',marginTop:16,padding:8,animationDelay:'370ms'}}><h3 style={{padding:'8px 12px'}}>Latest products</h3><table>
   <thead><tr><th>Product</th><th>Price</th><th>Stock</th><th>Status</th></tr></thead>
   <tbody>{store.products.map(p=><tr key={p.id}><td>{p.title}</td><td data-label="Price">{money(p.price)}</td><td data-label="Stock">{p.stock}</td><td><span className="pill">{panelLabel(p.status)}</span></td></tr>)}
    {store.products.length===0&&<tr><td colSpan={4} className="muted" style={{padding:20}}>No products yet.</td></tr>}
   </tbody></table></div>
 </div>
}
