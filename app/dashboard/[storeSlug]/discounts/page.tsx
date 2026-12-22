import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {Crud} from '@/components/crud';
import {discountLabel,isExpired,isExhausted,discountStatus,expiryLabel} from '@/lib/discounts';
import {parseJSON,defaultSettings,money} from '@/lib/utils';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;const sid=ctx.store.id;const currency=parseJSON((ctx.store as any).settings,defaultSettings).currency||'Rs';
 const items=await prisma.discount.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}});
 const now=new Date();
 const live=items.filter(d=>d.active&&!isExpired(d,now)&&!isExhausted(d)).length;
 const totalUses=items.reduce((a,d)=>a+d.usedCount,0);
 const revenue=await prisma.order.aggregate({where:{storeId:sid,discountCode:{not:''},status:{not:'cancelled'}},_sum:{discount:true},_count:true});
 const plain=items.map(d=>({...JSON.parse(JSON.stringify(d)),
   offer:discountLabel(d,currency),minOrderLabel:d.minOrder>0?money(d.minOrder,currency):'None',
   usage:d.usageLimit!=null?`${d.usedCount} / ${d.usageLimit}`:`${d.usedCount} / ∞`,
   expiresAt:d.expiresAt?d.expiresAt.toISOString().slice(0,10):'',expiresLabel:expiryLabel(d,now),
   status:discountStatus(d,now)}));
 return <div><h1>Discounts</h1><p className="muted">Coupon codes customers enter at checkout. Percent or fixed amount, with optional minimum order, usage limit and expiry date. Leave usage limit / expiry blank for unlimited.</p>
 <div className="row" style={{gap:12,flexWrap:'wrap',margin:'16px 0'}}>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Live codes</p><h2>{live} / {items.length}</h2></div>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Total uses</p><h2>{totalUses}</h2></div>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Orders with a code</p><h2>{revenue._count}</h2></div>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Discount given</p><h2>{money(revenue._sum.discount||0,currency)}</h2></div>
 </div>
 <Crud slug={storeSlug} resource="discounts" items={plain}
  columns={[{key:'code',label:'Code'},{key:'offer',label:'Offer'},{key:'minOrderLabel',label:'Min order'},{key:'usage',label:'Used / limit'},{key:'expiresLabel',label:'Expires'},{key:'status',label:'Status'}]}
  fields={[{key:'code',label:'Code',placeholder:'WELCOME10'},{key:'type',label:'Type',type:'select',options:['percent','fixed']},{key:'value',label:'Value (% or amount)',type:'number'},{key:'minOrder',label:'Min order (0 = none)',type:'number'},{key:'usageLimit',label:'Usage limit (blank = unlimited)',type:'number'},{key:'expiresAt',label:'Expiry date (blank = never)',type:'date'},{key:'active',label:'Active',type:'checkbox'}]}
  addLabel="Add discount"/>
 </div>
}
