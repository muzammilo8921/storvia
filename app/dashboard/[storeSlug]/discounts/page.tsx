import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {Crud} from '@/components/crud';import {redirect} from 'next/navigation';import {isOwnerAdmin} from '@/lib/tenant';
import {discountScope,discountToForm} from '@/lib/discounts';
import {discountDisplayCode,discountExpiryPanelLabel,discountGivenPanelLabel,discountMinOrderPanelLabel,discountOfferPanelLabel,discountPanelLive,discountPanelStatus,discountRulesPanelLabel,discountTotalUsesLabel,discountUsagePanelLabel} from '@/components/discount-labels'; // dec31-next138: corrupt discounts read Live + invented offer, KPI/share/pause counted them
import {DiscountTools} from '@/components/discount-tools';
import {DiscountIdList} from '@/components/discount-id-list'; // dec31-next150: searchable full ID list (was silent unordered take:200)
import {parseStoreSettings} from '@/lib/store-settings'; // Settings stays currency source (raw blob currency:{} printed [object Object])
import {panelCalendarDate} from '@/components/panel-date';
export const dynamic='force-dynamic';
export const metadata={title:'Discounts'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);const sid=ctx.store.id;const currency=parseStoreSettings(ctx.store.settings).currency;
 const items=await prisma.discount.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}});
 const now=new Date();
 const live=items.filter(d=>discountPanelLive(d,now)).length;
 const totalUses=discountTotalUsesLabel(items);
 const revenue=await prisma.order.aggregate({where:{storeId:sid,status:{notIn:['cancelled','refunded','returned']},OR:[{discountCode:{not:''}},{promoDiscount:{gt:0}}]},_sum:{promoDiscount:true,shippingDiscount:true},_count:true}).catch(()=>null);
 // dec31-next150: no cap — id+title only, A-Z. The old unordered
 // take:200 silently hid every later product/collection ID.
 const [products,collections]=await Promise.all([prisma.product.findMany({where:{storeId:sid},select:{id:true,title:true},orderBy:[{title:'asc'},{id:'asc'}]}),prisma.collection.findMany({where:{storeId:sid},select:{id:true,title:true},orderBy:[{title:'asc'},{id:'asc'}]})]);
 const plain=items.map(d=>{const scope=discountScope(d);const rules=discountRulesPanelLabel(d,currency,panelCalendarDate);
  return {...JSON.parse(JSON.stringify(d)),...discountToForm(d),
   code:d.code||'',title:d.title||'',method:d.method||'code',kind:d.kind||'order',
   minQty:d.minQty??'',maxDiscount:d.maxDiscount??'',
   firstOrderOnly:scope.firstOrderOnly,excludeSale:scope.excludeSale,
   displayCode:discountDisplayCode(d),
   offer:discountOfferPanelLabel(d,currency),rules,
   minOrderLabel:discountMinOrderPanelLabel(d,currency),
   usage:discountUsagePanelLabel(d),
   startsAt:d.startsAt?d.startsAt.toISOString().slice(0,10):'',
   expiresAt:d.expiresAt?d.expiresAt.toISOString().slice(0,10):'',expiresLabel:discountExpiryPanelLabel(d,now,panelCalendarDate),
   status:discountPanelStatus(d,now)}});
 return <div><h1>Discounts</h1>
 <div className="row" style={{gap:12,flexWrap:'wrap',margin:'16px 0'}}>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Live discounts</p><h2>{live} / {items.length}</h2></div>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Total uses</p><h2 className="disc-kpi138">{totalUses}</h2></div>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Orders with a discount</p><h2>{revenue&&Number.isInteger(revenue._count)?revenue._count:'—'}</h2></div>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Discount given</p><h2 className="disc-kpi138">{discountGivenPanelLabel(revenue,currency)}</h2></div>
 </div>
 <DiscountIdList products={products} collections={collections}/>
 <DiscountTools slug={storeSlug} codes={items.filter(d=>d.code&&d.method!=='automatic'&&discountPanelLive(d,now)).map(d=>d.code!)} discounts={items.map(d=>({id:d.id,code:d.code,title:d.title,active:d.active,live:discountPanelLive(d,now),type:d.type,value:d.value,maxDiscount:d.maxDiscount,usageLimit:d.usageLimit}))}/>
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
