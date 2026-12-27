import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {Crud} from '@/components/crud';import {redirect} from 'next/navigation';import {isOwnerAdmin} from '@/lib/tenant';
import {discountOfferLabel,discountScope,discountToForm,isExpired,isExhausted,isScheduled,discountStatus,expiryLabel} from '@/lib/discounts';
import {DiscountTools} from '@/components/discount-tools';
import {parseJSON,defaultSettings,money} from '@/lib/utils';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);const sid=ctx.store.id;const currency=parseJSON((ctx.store as any).settings,defaultSettings).currency||'Rs';
 const items=await prisma.discount.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}});
 const now=new Date();
 const live=items.filter(d=>d.active&&!isScheduled(d,now)&&!isExpired(d,now)&&!isExhausted(d)).length;
 const totalUses=items.reduce((a,d)=>a+d.usedCount,0);
 const revenue=await prisma.order.aggregate({where:{storeId:sid,status:{notIn:['cancelled','refunded','returned']},OR:[{discountCode:{not:''}},{promoDiscount:{gt:0}}]},_sum:{promoDiscount:true,shippingDiscount:true},_count:true}).catch(()=>null);
 const [products,collections]=await Promise.all([prisma.product.findMany({where:{storeId:sid},select:{id:true,title:true},take:200}),prisma.collection.findMany({where:{storeId:sid},select:{id:true,title:true},take:200})]);
 const plain=items.map(d=>{const scope=discountScope(d);const rules=[
   d.method==='automatic'?'Automatic':null,
   (d as any).perCustomerLimit?`max ${(d as any).perCustomerLimit} per customer`:null,
   (()=>{try{const c=JSON.parse((d as any).combine||'{}');const k=['product','order','shipping'].filter(x=>c[x]);return k.length?`combines with ${k.join('/')}`:null}catch{return null}})(),
   d.startsAt?`from ${d.startsAt.toISOString().slice(0,10)}`:null,
   d.minQty?`min ${d.minQty} items`:null,
   d.maxDiscount!=null?`max ${money(d.maxDiscount,currency)} off`:null,
   scope.firstOrderOnly?'first order only':null,
   scope.excludeSale?'excludes sale items':null,
  ].filter(Boolean).join(' · ')||'—';
  return {...JSON.parse(JSON.stringify(d)),...discountToForm(d),
   code:d.code||'',title:d.title||'',method:d.method||'code',kind:d.kind||'order',
   minQty:d.minQty??'',maxDiscount:d.maxDiscount??'',
   firstOrderOnly:scope.firstOrderOnly,excludeSale:scope.excludeSale,
   displayCode:d.method==='automatic'?(d.title||'Automatic'):(d.code||'—'),
   offer:discountOfferLabel(d as any,currency),rules,
   minOrderLabel:d.minOrder>0?money(d.minOrder,currency):'None',
   usage:d.usageLimit!=null?`${d.usedCount} / ${d.usageLimit}`:`${d.usedCount} / ∞`,
   startsAt:d.startsAt?d.startsAt.toISOString().slice(0,10):'',
   expiresAt:d.expiresAt?d.expiresAt.toISOString().slice(0,10):'',expiresLabel:expiryLabel(d,now),
   status:discountStatus(d,now)}});
 return <div><h1>Discounts</h1>
 <div className="row" style={{gap:12,flexWrap:'wrap',margin:'16px 0'}}>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Live discounts</p><h2>{live} / {items.length}</h2></div>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Total uses</p><h2>{totalUses}</h2></div>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Orders with a discount</p><h2>{revenue?revenue._count:'—'}</h2></div>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Discount given</p><h2>{revenue?money(((revenue._sum as any).promoDiscount||0)+(revenue._sum.shippingDiscount||0),currency):'—'}</h2></div>
 </div>
 {(products.length>0||collections.length>0)&&<details className="card" style={{marginBottom:16}}><summary>Product / collection IDs</summary><p className="muted">{products.map(x=>`${x.title}: ${x.id}`).join(' · ')}</p>{collections.length>0&&<p className="muted">{collections.map(x=>`${x.title}: ${x.id}`).join(' · ')}</p>}</details>}
 <DiscountTools slug={storeSlug} codes={items.filter(d=>d.code&&d.method!=='automatic'&&d.active&&!isScheduled(d,now)&&!isExpired(d,now)&&!isExhausted(d)).map(d=>d.code!)} discounts={items.map(d=>({id:d.id,code:d.code,title:d.title,active:d.active,live:d.active&&!isScheduled(d,now)&&!isExpired(d,now)&&!isExhausted(d),type:d.type,value:d.value,maxDiscount:d.maxDiscount,usageLimit:d.usageLimit}))}/>
 <Crud slug={storeSlug} resource="discounts" items={plain}
  columns={[{key:'displayCode',label:'Code / title'},{key:'offer',label:'Offer'},{key:'rules',label:'Rules'},{key:'minOrderLabel',label:'Min order'},{key:'usage',label:'Used / limit'},{key:'expiresLabel',label:'Expires'},{key:'status',label:'Status'}]}
  fields={[
   {key:'method',label:'Method',type:'select',options:['code','automatic']},
   {key:'code',label:'Code (blank for automatic)',placeholder:'WELCOME10'},
   {key:'title',label:'Title (shown for automatic)',placeholder:'Welcome offer'},
   {key:'kind',label:'Kind',type:'select',options:['order','products','bxgy','shipping']},
   {key:'type',label:'Type',type:'select',options:['percent','fixed']},
   {key:'value',label:'Value (% or amount)',type:'number'},
   {key:'minOrder',label:'Min order (0 = none)',type:'number'},
   {key:'minQty',label:'Min items (blank = none)',type:'number'},
   {key:'maxDiscount',label:'Max discount cap — required for 50%+ (or set usage limit)',type:'number'},
   {key:'usageLimit',label:'Usage limit (blank = unlimited)',type:'number'},
   {key:'startsAt',label:'Start date (blank = now)',type:'date'},
   {key:'expiresAt',label:'Expiry date (blank = never)',type:'date'},
   {key:'perCustomerLimit',label:'Per-customer limit (blank = unlimited)',type:'number'},
   {key:'buyQty',label:'BXGY: buy quantity',type:'number'},
   {key:'getQty',label:'BXGY: get quantity',type:'number'},
   {key:'getPercent',label:'BXGY: get % off (100 = free)',type:'number'},
   {key:'buyProductIds',label:'BXGY buy product IDs (blank = all)',placeholder:'id1,id2'},
   {key:'getProductIds',label:'BXGY get product IDs (blank = same as buy)',placeholder:'id1,id2'},
   {key:'productIds',label:'Product IDs for products kind (blank = all)',placeholder:'id1,id2'},
   {key:'collectionIds',label:'Collection IDs (blank = all)',placeholder:'id1,id2'},
   {key:'excludeProductIds',label:'Exclude product IDs',placeholder:'id1,id2'},
   {key:'eligibleEmails',label:'Only these emails (blank = everyone)',placeholder:'a@x.com,*@shop.com'},
   {key:'countries',label:'Only these countries (blank = all)',placeholder:'PK,AE'},
   {key:'perItem',label:'Fixed amount off each item',type:'checkbox'},
   {key:'combineProduct',label:'Combine with product/BXGY discounts',type:'checkbox'},
   {key:'combineOrder',label:'Combine with order discounts',type:'checkbox'},
   {key:'combineShipping',label:'Combine with shipping discounts',type:'checkbox'},
   {key:'firstOrderOnly',label:'First order only',type:'checkbox'},
   {key:'excludeSale',label:'Exclude sale items',type:'checkbox'},
   {key:'active',label:'Active',type:'checkbox'}]}
  addLabel="Add discount"/>
 </div>
}
