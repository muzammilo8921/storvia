import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {issueOtp,verifyOtp,mailReady} from '@/lib/auth';import {codeSendCapped} from '@/lib/auth-enumeration';import {requestIp} from '@/lib/auth-guard';
import {customerOtpPurpose,setCustomerSession,clearCustomerSession,getCustomerSession,publicCustomer,revokeCustomerSessions} from '@/lib/customer-account';
import {listAddresses,syncDefaultAddress,logCustomerEvent,addressBookTx} from '@/lib/customer-crm';
import {PAID_EXCLUDED} from '@/lib/customer-segments';
import {parseWishlist,mergeWishlist,serializeWishlist,downloadEligible,downloadState,reorderQty,anonymisedOrder,WISHLIST_MAX} from '@/lib/customer-account-features';
import {jsonRoute} from '@/lib/api-error';
import {hasApp} from '@/lib/apps';
import {emailIsMember} from '@/lib/member-access';
import {liveProductWhere,isProductLive} from '@/lib/products';
import {returnSettingsFromStore} from '@/lib/returns';
import {orderNumberCandidates} from '@/lib/order-tracking';
import {sharedRateLimited} from '@/lib/auth-guard';
import {trustedClientIp} from '@/lib/auth-edge';
import {bundleCap} from '@/lib/catalog';
import {attachBundleAvailability} from '@/lib/product-types-server';
export const dynamic='force-dynamic';
const PAGE_SIZE=20;

async function storeOf(slug:string){
 const store=await prisma.store.findUnique({where:{slug}});
 return store&&store.status==='active'?store:null;
}
const ownWhere=(store:any,customer:any)=>({storeId:store.id,OR:[{customerId:customer.id},{email:customer.email.toLowerCase()}]});

/** Resolve stored wishlist entries against the live catalog (current
 * price/stock, deleted/unpublished dropped) and prune the stored list. */
async function resolvedWishlist(store:any,customer:any){
 const entries=parseWishlist((customer as any).wishlist);
 if(!entries.length)return[];
 const products=await prisma.product.findMany({where:{storeId:store.id,id:{in:entries.map(e=>e.productId)},...liveProductWhere()},
  select:{id:true,title:true,price:true,image:true,stock:true,slug:true,memberOnly:true,kind:true,preorderReleaseAt:true,preorderDepositPercent:true,requiresShipping:true,weightKg:true,
   variants:{where:{active:true},orderBy:{position:'asc'},
    select:{id:true,title:true,price:true,stock:true,trackStock:true,backorder:true,requiresShipping:true,weightKg:true,image:true}}}});
 await attachBundleAvailability(store.id,products as any[]);
 const by=new Map(products.map(p=>[p.id,p]));
 const live=entries.filter(e=>by.has(e.productId));
 if(live.length!==entries.length)
  await prisma.customer.update({where:{id:customer.id},data:{wishlist:serializeWishlist(live)} as any}).catch(()=>{});
 // Member-only rows are hidden (not pruned) while membership is inactive.
 const member=products.some((x:any)=>x.memberOnly)?await emailIsMember(store.id,customer.email):false;
 return live.filter(e=>member||!(by.get(e.productId) as any).memberOnly).map(e=>{const p:any=by.get(e.productId)!;
  // dec27-next21: buyable = any purchasable variant (backorder/untracked
  // included), digital/membership, live preorder, or product stock.
  // Cheapest purchasable variant rides along so account "Cart mein
  // dalein" adds a real variant line — a variant-less line for a
  // variant product only failed later at checkout ("option chunein").
  // dec28-next26: virtual variants all sell at stock 0 — without this
  // the account price fell back to base and "Cart mein dalein" added a
  // variant-less line that only failed at checkout.
  const virtual=['digital','membership'].includes(p.kind)
   ||(p.preorderReleaseAt&&new Date(p.preorderReleaseAt)>new Date());
  const bc=bundleCap(p); // dec28-next34: components, not own stock
  const vs=(p.variants||[]).filter((v:any)=>virtual||(bc!==undefined?bc>0:v.stock>0||v.trackStock===false||String(v.backorder||'').startsWith('allow')));
  // dec28-next24: cheapest purchasable variant even when it is the only
  // variant — base price lied for single-variant products and the
  // variant-less cart line only corrected itself at cart revalidation.
  // dec28-next38: a saved chosen variant wins over cheapest — account
  // rows repriced the picked size to the cheapest other size (and a
  // sold-out picked size looked buyable). No saved variant = cheapest.
  const chosen=e.variantId?(p.variants||[]).find((x:any)=>x.id===e.variantId):undefined;
  const v=chosen||(vs.length?[...vs].sort((a:any,b:any)=>a.price-b.price)[0]:undefined);
  const buyable=chosen?(virtual||(bc!==undefined?bc>0:chosen.stock>0||chosen.trackStock===false||String(chosen.backorder||'').startsWith('allow')))
   :(virtual||(bc!==undefined?bc>0:p.stock>0||vs.length>0));
  const cheapest=(p.variants||[]).length?Math.min(...(p.variants||[]).map((x:any)=>x.price)):p.price;
  // dec28-next29: cart-line truth rides along — account wishMove made
  // digital lines delivery items and merged past low stock to 99.
  const cap=bc!==undefined?bc:!v?99:(virtual||v.trackStock===false||String(v.backorder||'').startsWith('allow')||v.stock>5)?99:Math.max(0,v.stock);
  return {productId:p.id,title:p.title,slug:p.slug,price:v?v.price:cheapest,kind:p.kind,preorderReleaseAt:p.preorderReleaseAt,preorderDepositPercent:p.preorderDepositPercent,
   requiresShipping:!['digital','membership'].includes(p.kind)&&(v?v.requiresShipping!==false:true)&&p.requiresShipping!==false,
   weightKg:['digital','membership'].includes(p.kind)?0:(v&&v.weightKg>0?v.weightKg:(p.weightKg||0)),maxQuantity:cap,
   priceRange:!chosen&&vs.length>1&&Math.max(...vs.map((x:any)=>x.price))>Math.min(...vs.map((x:any)=>x.price)),
   savedPrice:e.savedPrice,image:(v&&v.image)||p.image,
   stock:buyable?99:0,variantId:v?.id||'',variantTitle:(p.variants||[]).length>1?(v?.title||''):'',addedAt:e.addedAt};});
}

/** Downloads library: eligible orders' items that have a digital file.
 * File URL is NEVER included — download goes through the grant endpoint. */
async function downloadsLibrary(store:any,customer:any){
 const orders=await prisma.order.findMany({where:ownWhere(store,customer),
  select:{id:true,number:true,status:true,paymentStatus:true,createdAt:true,
   items:{select:{id:true,productId:true,title:true,quantity:true}}},
  orderBy:{createdAt:'desc'},take:500}); // bounded library scan
 const eligible=orders.filter(o=>downloadEligible(o));
 const productIds=[...new Set(eligible.flatMap(o=>o.items.map(i=>i.productId).filter(Boolean) as string[]))];
 if(!productIds.length)return[];
 const [files,grants]=await Promise.all([
  (prisma as any).digitalFile.findMany({where:{storeId:store.id,productId:{in:productIds}}}),
  (prisma as any).downloadGrant.findMany({where:{storeId:store.id,assetId:'',
   orderItemId:{in:eligible.flatMap(o=>o.items.map(i=>i.id))}}})]);
 const fileBy=new Map<string,any>(files.map((f:any)=>[f.productId,f] as [string,any]));
 const grantBy=new Map<string,any>(grants.map((g:any)=>[g.orderItemId,g] as [string,any]));
 const out:any[]=[];
 for(const o of eligible)for(const i of o.items){
  const f=i.productId?fileBy.get(i.productId):null;if(!f)continue;
  const used=grantBy.get(i.id)?.downloadsUsed||0;
  const revoked=!!grantBy.get(i.id)?.revokedAt;
  const st=downloadState(f,o.createdAt,used);
  out.push({orderItemId:i.id,orderNumber:o.number,title:i.title,fileName:f.name||i.title,
   downloadsUsed:used,downloadLimit:f.downloadLimit,remaining:st.remaining,
   expiresAt:st.expiresAt,expired:st.expired,revoked,canDownload:st.canDownload&&!revoked,orderedAt:o.createdAt});
 }
 return out.sort((a,b)=>String(b.orderedAt).localeCompare(String(a.orderedAt)));
}

async function accountPayload(store:any,customer:any,opts:{page?:number;q?:string;status?:string}={}){
 const where=ownWhere(store,customer);
 const page=Math.max(1,Math.min(500,Math.floor(opts.page||1)));
 const q=(opts.q||'').trim().slice(0,80);
 const status=(opts.status||'all').trim();
 const listWhere:any={...where};
 if(status&&status!=='all')listWhere.status=status;
 if(q)listWhere.AND=[{OR:[{number:{contains:q,mode:'insensitive'}},
  {items:{some:{title:{contains:q,mode:'insensitive'}}}}]}];
 const [orders,filteredCount,orderCount,spentAgg,addresses,statusGroups,wishlist,downloads,returnCases]=await Promise.all([
  prisma.order.findMany({where:listWhere,include:{items:true},orderBy:{createdAt:'desc'},
   skip:(page-1)*PAGE_SIZE,take:PAGE_SIZE}),
  prisma.order.count({where:listWhere}),
  prisma.order.count({where}),
  prisma.order.aggregate({where:{...where,status:{notIn:[...PAID_EXCLUDED]}},_sum:{total:true}}),
  listAddresses(customer),
  prisma.order.groupBy({by:['status'],where,_count:{_all:true}}),
  hasApp(store,'wishlist')?resolvedWishlist(store,customer):Promise.resolve([]),
  downloadsLibrary(store,customer),
  (prisma as any).returnCase.findMany({where:{storeId:store.id,order:{OR:[{customerId:customer.id},{email:customer.email.toLowerCase()}]}},
   include:{lines:true,refunds:true},orderBy:{createdAt:'desc'},take:50})]);
 const orderNumberById=new Map<string,string>();
 if(returnCases.length){
  const os=await prisma.order.findMany({where:{storeId:store.id,id:{in:[...new Set<string>(returnCases.map((c:any)=>c.orderId as string))]}},
   select:{id:true,number:true}});
  for(const o of os)orderNumberById.set(o.id,o.number);
 }
 const variantOptionsByProduct:Record<string,string[]>={};
 const pageProductIds=[...new Set(orders.flatMap(o=>o.items.map(i=>i.productId).filter(Boolean) as string[]))];
 if(pageProductIds.length){
  const prods=await prisma.product.findMany({where:{id:{in:pageProductIds},storeId:store.id},
   select:{id:true,variants:{where:{active:true},select:{title:true},orderBy:{position:'asc'}}}}).catch(()=>[]);
  for(const pr of prods as any[])variantOptionsByProduct[pr.id]=pr.variants.map((v:any)=>String(v.title)).filter(Boolean);
 }
 // dec28-next31: preorder balance still due at release (next30 gap) —
 // order total is only the advance, history must say so.
 const preorderByOrder=new Map<string,{balance:number;releaseAt:string|null}>();
 if(orders.length){
  const res=await (prisma as any).preorderReservation.findMany({where:{storeId:store.id,orderId:{in:orders.map(o=>o.id)},status:{in:['reserved','released']}},select:{orderId:true,balanceDue:true,releaseAt:true}}).catch(()=>[]);
  for(const r of res){const cur=preorderByOrder.get(r.orderId)||{balance:0,releaseAt:null};cur.balance+=Number(r.balanceDue)||0;if(r.releaseAt&&(!cur.releaseAt||new Date(r.releaseAt)<new Date(cur.releaseAt)))cur.releaseAt=new Date(r.releaseAt).toISOString();preorderByOrder.set(r.orderId,cur);}
 }
 const rs=returnSettingsFromStore((store as any).settings);
 return {customer:publicCustomer(customer),addresses,wishlist,downloads,
  returnOptions:{enabled:rs.enabled,selfServe:rs.selfServe,storeCreditEnabled:rs.storeCreditEnabled,exchangeEnabled:rs.exchangeEnabled},
  returns:returnCases.map((c:any)=>({number:c.number,orderId:c.orderId,orderNumber:orderNumberById.get(c.orderId)||'',
   kind:c.kind,status:c.status,outcome:c.outcome,reasonCode:c.reasonCode,
   instructions:c.status==='approved'?c.instructions:'',declineReason:c.declineReason,
   returnTracking:c.returnTracking||'',createdAt:c.createdAt,
   lines:(c.lines||[]).map((l:any)=>({title:l.title,variant:l.variant,qtyRequested:l.qtyRequested,qtyReceived:l.qtyReceived})),
   refunds:(c.refunds||[]).map((r:any)=>({amountMinor:r.amountMinor,currency:r.currency,method:r.method,status:r.status,
    storeCreditCode:r.method==='store_credit'&&r.status==='paid'?r.storeCreditCode:''}))})),
  orders:orders.map(o=>({id:o.id,number:o.number,status:o.status,paymentMethod:o.paymentMethod,
   paymentStatus:o.paymentStatus,currency:o.currency,
   subtotal:o.subtotal,discount:o.discount,shipping:o.shipping,shippingDiscount:(o as any).shippingDiscount||0,tax:o.tax,total:o.total,
   // dec28-next35: lines must sum to total (see lib/order-tracking).
   promoDiscount:(o as any).promoDiscount||0,giftCardAmount:(o as any).giftCardAmount||0,
   loyaltyDiscount:(o as any).loyaltyDiscount||0,loyaltyPointsRedeemed:(o as any).loyaltyPointsRedeemed||0,
   codFee:(o as any).codFee||0,tip:(o as any).tip||0,giftWrap:!!(o as any).giftWrap,giftWrapFee:(o as any).giftWrapFee||0,
   taxLabel:(o as any).taxLabel||'',taxRate:(o as any).taxRate||0,taxInclusive:!!(o as any).taxInclusive,
   discountCode:o.discountCode,createdAt:o.createdAt,deliveredAt:o.deliveredAt,
   preorderBalance:preorderByOrder.get(o.id)?.balance||0,preorderReleaseAt:preorderByOrder.get(o.id)?.releaseAt||null,
   items:o.items.map(i=>({id:i.id,productId:i.productId,title:i.title,variant:i.variant,variantOptions:i.productId?(variantOptionsByProduct[i.productId]||[]):[],price:i.price,quantity:i.quantity}))})),
  ordersPage:{page,pageSize:PAGE_SIZE,total:filteredCount,hasMore:page*PAGE_SIZE<filteredCount},
  statusCounts:Object.fromEntries(statusGroups.map(g=>[g.status,g._count._all])),
  stats:{orders:orderCount,spent:spentAgg._sum.total||0,points:customer.points}};
}

async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const store=await storeOf(slug);
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const customer=await getCustomerSession(store.id);
 if(!customer)return NextResponse.json({customer:null},{status:401});
 const url=new URL(req.url);
 if(url.searchParams.get('export')==='1'){
  // Privacy self-service (C18): everything held about this customer, JSON.
  const payload=await accountPayload(store,customer,{page:1});
  // Bounded export (newest 2000) with an honest truncated flag instead of
  // loading a lifetime of orders+items into memory on one GET.
  const allOrders=await prisma.order.findMany({where:ownWhere(store,customer),
   include:{items:true},orderBy:{createdAt:'desc'},take:2001});
  const ordersTruncated=allOrders.length>2000;if(ordersTruncated)allOrders.length=2000;
  const exportPreorder=new Map<string,number>();
  if(allOrders.length){const res=await (prisma as any).preorderReservation.groupBy({by:['orderId'],where:{storeId:store.id,orderId:{in:allOrders.map(o=>o.id)},status:{in:['reserved','released']}},_sum:{balanceDue:true}}).catch(()=>[]);for(const r of res)exportPreorder.set(r.orderId,r._sum?.balanceDue||0);}
  const body=JSON.stringify({exportedAt:new Date().toISOString(),store:store.slug,
   customer:payload.customer,addresses:payload.addresses,
   // Privacy export always includes the customer's own stored wishlist,
   // even while the Wishlist app is uninstalled.
   wishlist:await resolvedWishlist(store,customer),
   downloads:payload.downloads,returns:payload.returns,ordersTruncated,
   orders:allOrders.map(o=>({number:o.number,status:o.status,paymentMethod:o.paymentMethod,
    paymentStatus:o.paymentStatus,currency:o.currency,subtotal:o.subtotal,discount:o.discount,
    shipping:o.shipping,shippingDiscount:(o as any).shippingDiscount||0,tax:o.tax,total:o.total,preorderBalanceDueAtRelease:exportPreorder.get(o.id)||0,createdAt:o.createdAt,
    items:o.items.map(i=>({title:i.title,variant:i.variant,price:i.price,quantity:i.quantity}))}))},null,2);
  return new NextResponse(body,{headers:{'Content-Type':'application/json',
   'Content-Disposition':`attachment; filename="my-data-${slug}.json"`,'Cache-Control':'no-store'}});
 }
 return NextResponse.json(await accountPayload(store,customer,{
  page:Number(url.searchParams.get('page')||1),
  q:url.searchParams.get('q')||'',status:url.searchParams.get('status')||'all'}));
}

const WishItem=z.object({id:z.string().max(64).optional(),productId:z.string().max(64).optional(),variantId:z.string().max(64).optional(),
 price:z.number().min(0).max(1e9).optional(),savedPrice:z.number().min(0).max(1e9).optional()});
const Post=z.discriminatedUnion('action',[
 z.object({action:z.literal('request-otp'),email:z.string().email()}),
 z.object({action:z.literal('verify'),email:z.string().email(),code:z.string().regex(/^\d{6}$/),name:z.string().trim().max(80).optional()}),
 z.object({action:z.literal('logout')}),
 z.object({action:z.literal('wishlist-merge'),items:z.array(WishItem).max(WISHLIST_MAX)}),
 z.object({action:z.literal('wishlist-set'),items:z.array(WishItem).max(WISHLIST_MAX)}),
 z.object({action:z.literal('reorder'),orderId:z.string().min(1).max(64)}),
 z.object({action:z.literal('link-order'),number:z.string().trim().min(3).max(64),phone:z.string().trim().min(7).max(30)}),
 z.object({action:z.literal('delete-account'),confirm:z.literal('DELETE'),email:z.string().email()}),
 z.object({action:z.literal('address-add'),address:z.object({label:z.string().trim().max(40).optional().default('Home'),name:z.string().trim().max(120).optional().default(''),phone:z.string().trim().max(40).optional().default(''),line:z.string().trim().min(1).max(500),city:z.string().trim().max(120).optional().default(''),country:z.string().trim().max(80).optional().default(''),isDefault:z.boolean().optional().default(false)})}),
 z.object({action:z.literal('address-update'),addressId:z.string().max(64),address:z.object({label:z.string().trim().max(40).optional().default('Home'),name:z.string().trim().max(120).optional().default(''),phone:z.string().trim().max(40).optional().default(''),line:z.string().trim().min(1).max(500),city:z.string().trim().max(120).optional().default(''),country:z.string().trim().max(80).optional().default(''),isDefault:z.boolean().optional().default(false)})}),
 z.object({action:z.literal('address-delete'),addressId:z.string().max(64)}),
 z.object({action:z.literal('address-default'),addressId:z.string().max(64)}),
]);
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const store=await storeOf(slug);
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const p=Post.safeParse(await readJsonCapped(req,65536));
 if(!p.success)return NextResponse.json({error:'Invalid request.'},{status:400});
 if(p.data.action==='logout'){
  // Revoke every presented token (both cookie names, any store) before
  // clearing: the old code bumped only this store's session and
  // swallowed failures, so a shadowed legacy token stayed replayable
  // and a failed bump still claimed logout. On failure keep the cookie
  // and 503 so the shopper can retry (merchant logout pattern).
  try{await revokeCustomerSessions();}
  catch(e){console.error('[account/logout] revocation failed:',e instanceof Error?e.message:e);
   return NextResponse.json({error:'Logout could not be completed. Please try again.'},{status:503,headers:{'cache-control':'private, no-store'}});}
  await clearCustomerSession();return NextResponse.json({ok:true});}
 // --- Signed-in account actions (wishlist / reorder / deletion) ---
 if(['wishlist-merge','wishlist-set','reorder','delete-account','link-order'].includes(p.data.action)){
  const session=await getCustomerSession(store.id);
  if(!session)return NextResponse.json({error:'Sign in first.'},{status:401});
  const d:any=p.data;
  if(d.action==='wishlist-merge'||d.action==='wishlist-set'){
   // Wishlist app uninstalled: feature is off, stored list kept untouched.
   if(!hasApp(store,'wishlist'))return NextResponse.json({ok:true,wishlist:[],disabled:true});
   const incoming=parseWishlist(d.items);
   // Only this store's live products may enter the account wishlist.
   const validAll=incoming.length?await prisma.product.findMany({where:{storeId:store.id,
    id:{in:incoming.map(e=>e.productId)},...liveProductWhere()},select:{id:true,price:true,memberOnly:true}}):[];
   const member=validAll.some((v:any)=>v.memberOnly)?await emailIsMember(store.id,session.email):false;
   const valid=validAll.filter((v:any)=>member||!v.memberOnly);
   const priceBy=new Map(valid.map(v=>[v.id,v.price]));
   const clean=incoming.filter(e=>priceBy.has(e.productId))
    .map(e=>({...e,savedPrice:e.savedPrice||priceBy.get(e.productId)||0,
     addedAt:e.addedAt.startsWith('1970')?new Date().toISOString():e.addedAt}));
   const next=d.action==='wishlist-merge'
    ?mergeWishlist(parseWishlist((session as any).wishlist),clean):clean;
   const updated=await prisma.customer.update({where:{id:session.id},
    data:{wishlist:serializeWishlist(next)} as any});
   return NextResponse.json({ok:true,wishlist:await resolvedWishlist(store,updated)});
  }
  if(d.action==='reorder'){
   const order=await prisma.order.findFirst({where:{id:d.orderId,...ownWhere(store,session)},
    include:{items:true}});
   if(!order)return NextResponse.json({error:'Order not found.'},{status:404});
   const productIds=[...new Set(order.items.map(i=>i.productId).filter(Boolean) as string[])];
   const products=productIds.length?await prisma.product.findMany({
    where:{storeId:store.id,id:{in:productIds}},include:{variants:true}}):[];
   await attachBundleAvailability(store.id,products as any[]);
   const by=new Map(products.map(x=>[x.id,x]));
   const member=products.some((x:any)=>x.memberOnly)?await emailIsMember(store.id,session.email):false;
   const lines:any[]=[];const skipped:any[]=[];
   for(const item of order.items){
    const product=item.productId?by.get(item.productId):null;
    // Hidden/scheduled (not yet published) products must not resurface
    // with current title/price/image via reorder — checkout blocks them,
    // but the line itself leaked the unreleased offer to a past buyer.
    if(product&&!isProductLive(product as any)){skipped.push({title:item.title,variant:item.variant,reason:'unavailable'});continue;}
    if((product as any)?.memberOnly&&!member){skipped.push({title:item.title,variant:item.variant,reason:'members_only'});continue;}
    const variants=(product?.variants||[]).filter((v:any)=>v.active!==false);
    const variant=item.variant
     ?variants.find((v:any)=>v.title===item.variant)||null
     :(variants.length===1?variants[0]:variants.find((v:any)=>v.isDefault)||variants[0]||null);
    // dec28-next27: virtual (digital/membership/live preorder) sells at
    // stock 0 — reorderQty read that as sold out, so a past ebook/course
    // order could never be reordered. Same truth as cart/checkout.
    const kind=(product as any).kind||'physical';
    const virtual=['digital','membership'].includes(kind)
     ||((product as any).preorderReleaseAt&&new Date((product as any).preorderReleaseAt)>new Date());
    const bc=bundleCap(product as any); // dec28-next34
    const r=virtual?{qty:Math.min(99,Math.max(1,item.quantity)),reason:undefined}
     :bc!==undefined?{qty:Math.min(bc,item.quantity),reason:bc>0?undefined:'out_of_stock'}
     :reorderQty(item.quantity,product as any,variant as any,!!item.variant);
    if(!r.qty){skipped.push({title:item.title,variant:item.variant,reason:r.reason||'unavailable'});continue;}
    const basePrice=variant?.price??product!.price;
    const pct=(product as any).preorderDepositPercent;
    const price=virtual&&(product as any).preorderReleaseAt&&new Date((product as any).preorderReleaseAt)>new Date()
     ?Math.round(basePrice*(pct==null?100:Math.min(100,Math.max(0,Number(pct)||0))))/100:basePrice;
    // Bucketed cap (<=5 exact) so cart steppers stop at real low stock.
    const track=variant?variant.trackStock!==false:true;
    const backorder=!!variant?.backorder&&variant.backorder!=='deny';
    const cap=bc!==undefined?bc:virtual||!track||backorder?99:Math.min(99,variant?variant.stock:product!.stock);
    lines.push({productId:product!.id,variantId:variant?.id||undefined, // dec28-next38: sole variant id too — variant-less line duplicated the AddToCart line in cart
     title:product!.title,variant:variants.length>1?(variant?.title||''):'',
     price,preorderBalance:virtual&&(product as any).preorderReleaseAt&&new Date((product as any).preorderReleaseAt)>new Date()&&basePrice>price?Math.round((basePrice-price)*100)/100:undefined,preorderReleaseAt:virtual?(product as any).preorderReleaseAt||undefined:undefined,image:variant?.image||product!.image,kind,
     quantity:r.qty,maxQuantity:cap<=5?cap:99,
     weightKg:['digital','membership'].includes(kind)?0:((variant as any)?.weightKg>0?(variant as any).weightKg:((product as any).weightKg||0)),
     requiresShipping:!['digital','membership'].includes(kind)&&(variant as any)?.requiresShipping!==false&&(product as any).requiresShipping!==false,
     capped:r.qty<item.quantity});
   }
   return NextResponse.json({ok:true,lines,skipped});
  }
  if(d.action==='link-order'){
   // Phone-only COD orders (no email, customerId null) are orphans: they
   // never show in the account. Safe claim = same proof as tracking
   // (order number + checkout mobile) while signed in. Phone alone in a
   // profile proves nothing, so no auto-link by phone. The order's email
   // stays '' — no dummy email is invented to make it fit.
   if(await sharedRateLimited(req,'link-order:'+slug,session.id+'|'+trustedClientIp(req.headers),10,15*60_000)
    ||await sharedRateLimited(null,'link-order-id:'+slug,session.id,50,15*60_000))
    return NextResponse.json({error:'Bohat zyada koshishein ho gayi hain — kuch minute ruk kar dobara try karein.'},{status:429,headers:{'Retry-After':'900'}});
   const digits=(v:string)=>v.replace(/\D/g,'').slice(-10);
   const candidates=await prisma.order.findMany({
    where:{storeId:store.id,number:{in:orderNumberCandidates(d.number)},status:{not:'draft'}},
    select:{id:true,number:true,email:true,phone:true,customerId:true},take:10});
   const order=candidates.find(o=>digits(o.phone||'')&&digits(o.phone||'')===digits(d.phone));
   // One generic answer: wrong number, wrong phone, already another
   // customer's order, or an order under a different email all look alike.
   if(!order||(order.customerId&&order.customerId!==session.id)
    ||(order.email&&order.email.toLowerCase().trim()!==session.email.toLowerCase()))
    return NextResponse.json({error:'Order nahi mila. Order number aur checkout wala mobile number check kar lein — wahi number jo order karte waqt diya tha.'},{status:404});
   const claimed=await prisma.order.updateMany({where:{id:order.id,OR:[{customerId:null},{customerId:session.id}]},
    data:{customerId:session.id}});
   // Lost a concurrent claim race: another account linked it between
   // the check above and this write. Same generic 404 — never report
   // linkedOrder (or plant the phone on this profile) for an order
   // this account does not own.
   if(!claimed.count)
    return NextResponse.json({error:'Order nahi mila. Order number aur checkout wala mobile number check kar lein — wahi number jo order karte waqt diya tha.'},{status:404});
   if(!session.phone)await prisma.customer.update({where:{id:session.id},data:{phone:d.phone}}).catch(()=>{});
   const fresh=await prisma.customer.findUnique({where:{id:session.id}});
   return NextResponse.json({...await accountPayload(store,fresh||session),linkedOrder:order.number});
  }
  // delete-account: typed DELETE + own email, then PII erased, orders
  // anonymised (totals/items kept), related PII rows removed, cookie dead.
  if(d.email.toLowerCase().trim()!==session.email.toLowerCase())
   return NextResponse.json({error:'Email does not match this account.'},{status:400});
  const email=session.email.toLowerCase();
  await prisma.$transaction(async(tx:any)=>{
   await tx.order.updateMany({where:ownWhere(store,session),data:anonymisedOrder(session.id)});
   await tx.returnCase.updateMany({where:{storeId:store.id,customerEmail:email},
    data:{customerEmail:'',customerPhone:'',reasonNote:'',photoUrl:''}});
   await tx.review.updateMany({where:{storeId:store.id,authorEmail:email},
    data:{authorName:'Deleted customer',authorEmail:''}});
   await tx.subscriber.deleteMany({where:{storeId:store.id,email}});
   await tx.stockAlert.deleteMany({where:{storeId:store.id,email}});
   await tx.abandonedCart.deleteMany({where:{storeId:store.id,email}});
   await tx.downloadGrant.deleteMany({where:{storeId:store.id,customerId:session.id}});
   // Token grants carry the email with customerId null — they survived
   // deletion as live download links + retained PII.
   await tx.downloadGrant.deleteMany({where:{storeId:store.id,email}});
   // Subscriptions keyed by email/customerId survived as ACTIVE rows:
   // cron renewal kept creating orders (and charges) for a deleted
   // account, and the manage token stayed valid. Cancel + anonymise.
   await tx.customerSubscription.updateMany({
    where:{storeId:store.id,OR:[{email},{customerId:session.id}],
     status:{notIn:['cancelled','expired']}},
    data:{status:'cancelled',cancelReason:'account deleted',
     email:`deleted-${session.id}@deleted.invalid`,customerId:'',tokenHash:''}});
   await tx.customerSubscription.updateMany({
    where:{storeId:store.id,OR:[{email},{customerId:session.id}]},
    data:{email:`deleted-${session.id}@deleted.invalid`,customerId:'',tokenHash:''}});
   // Gift cards issued to this address keep balance/code (bearer value
   // may be held by someone else) but not the recipient PII.
   await tx.giftCard.updateMany({where:{storeId:store.id,recipientEmail:email},
    data:{recipientEmail:'',recipientName:'',message:''}});
   // Memberships keyed by email survived as ACTIVE: re-registering the
   // same email resurrected member pricing/access after deletion.
   // Cancel + anonymise (unique store+email+plan stays satisfied).
   await tx.membership.updateMany({where:{storeId:store.id,OR:[{email},{customerId:session.id}]},
    data:{status:'cancelled',email:`deleted-${session.id}@deleted.invalid`,customerId:''}});
   // Preorder reservations carry the email for release notification:
   // anonymise so no release mail/PII survives (order row already anon).
   await tx.preorderReservation.updateMany({where:{storeId:store.id,email},
    data:{email:`deleted-${session.id}@deleted.invalid`}});
   // Queued mail to this address (order/newsletter html carries name/
   // address) must not send after deletion; sent-log recipient scrubbed.
   // 'sending' rows are in-flight: scrubbing flips them out of the claim
   // state so the drainer's completion write cannot resurrect content.
   await tx.emailOutbox.updateMany({where:{storeId:store.id,toEmail:email,status:{in:['pending','sending']}},
    data:{status:'dead',toEmail:'',subject:'',html:'',text:'',headers:'{}'}});
   await tx.emailLog.updateMany({where:{storeId:store.id,toEmail:email},data:{toEmail:''}});
   await tx.otpCode.deleteMany({where:{email,purpose:customerOtpPurpose(store.id)}});
   await tx.customer.delete({where:{id:session.id}}); // addresses/events cascade
  });
  await clearCustomerSession();
  return NextResponse.json({ok:true,deleted:true});
 }
 if(p.data.action.startsWith('address-')){
  const session=await getCustomerSession(store.id);
  if(!session)return NextResponse.json({error:'Sign in first.'},{status:401});
  const d:any=p.data;
  // Whole mutation under the per-customer address lock: parallel adds
  // blew the 20 cap and parallel default-sets left two defaults (or
  // none), with syncDefaultAddress resurrecting the stale one.
  const outcome:any=await addressBookTx(session.id,async(tx:any)=>{
   if(d.action==='address-add'||d.action==='address-update'){
    const count=await tx.customerAddress.count({where:{customerId:session.id}});
    if(d.action==='address-add'&&count>=20)return{error:'Maximum 20 addresses.',status:400};
    const data={...d.address,isDefault:d.address.isDefault||count===0};
    let row;
    if(d.action==='address-add')row=await tx.customerAddress.create({data:{customerId:session.id,...data}});
    else{
     const existing=await tx.customerAddress.findFirst({where:{id:d.addressId,customerId:session.id}});
     if(!existing)return{error:'Address not found.',status:404};
     row=await tx.customerAddress.update({where:{id:existing.id},data});
    }
    if(data.isDefault)await tx.customerAddress.updateMany({where:{customerId:session.id,NOT:{id:row.id}},data:{isDefault:false}});
    await syncDefaultAddress(session.id,tx);
    return{row};
   }
   const existing=await tx.customerAddress.findFirst({where:{id:d.addressId,customerId:session.id}});
   if(!existing)return{error:'Address not found.',status:404};
   if(d.action==='address-delete'){
    await tx.customerAddress.delete({where:{id:existing.id}});
    const next=await tx.customerAddress.findFirst({where:{customerId:session.id},orderBy:{createdAt:'asc'}});
    if(next&&existing.isDefault)await tx.customerAddress.update({where:{id:next.id},data:{isDefault:true}});
   }else{
    await tx.customerAddress.updateMany({where:{customerId:session.id},data:{isDefault:false}});
    await tx.customerAddress.update({where:{id:existing.id},data:{isDefault:true}});
   }
   await syncDefaultAddress(session.id,tx);
   return{row:existing};
  });
  if(outcome.error)return NextResponse.json({error:outcome.error},{status:outcome.status});
  if(d.action==='address-add'||d.action==='address-update')
   await logCustomerEvent(store.id,session.id,'address',`Address ${d.action==='address-add'?'added':'updated'} by customer: ${outcome.row.label}, ${outcome.row.city}`,session.email);
  const fresh=await prisma.customer.findUnique({where:{id:session.id}});
  return NextResponse.json(await accountPayload(store,fresh||session));
 }
 const email=(p.data as any).email.toLowerCase().trim().replace(/\.+$/,''); // trailing-dot = same mailbox; a fresh a@gmail.com. account dodged a seller block on a@gmail.com
 if(p.data.action==='request-otp'){
  if(process.env.NODE_ENV==='production'&&!(await mailReady()))
   return NextResponse.json({error:'Email is not configured, so a code cannot be sent. Try again later.'},{status:502});
  // No too-many block shown: same code re-sent while valid. Silent
  // IP+email cap (shared with signup) stops rotating-store mail bombs;
  // the generic answer is identical either way.
  if(await codeSendCapped(req,email))
   return NextResponse.json({ok:true,message:'If the email is valid, a code will be sent.',cooldown:true,limited:false,retryAfterSeconds:30});
  try{
   const r=await issueOtp(email,customerOtpPurpose(store.id));
   return NextResponse.json({ok:true,message:'If the email is valid, a code will be sent.',
    cooldown:r.cooldown,limited:r.limited,retryAfterSeconds:r.retryAfterSeconds,...(r.devOtp?{devOtp:r.devOtp}:{})});
  }catch{return NextResponse.json({error:'The code email could not be sent. Try again later.'},{status:502})}
 }
 // verify
 if(!await verifyOtp(email,customerOtpPurpose(store.id),(p.data as any).code,requestIp(req)))
  return NextResponse.json({error:'Wrong or expired code.'},{status:400});
 const customer=await prisma.customer.upsert({
  where:{storeId_email:{storeId:store.id,email}},
  update:(p.data as any).name?{name:(p.data as any).name}:{},
  create:{storeId:store.id,email,name:(p.data as any).name||email.split('@')[0]}});
 if((customer as any).status==='blocked')
  return NextResponse.json({error:'This account is blocked by the store. Contact the store.'},{status:403});
 await prisma.order.updateMany({where:{storeId:store.id,email,customerId:null},data:{customerId:customer.id}});
 await setCustomerSession(customer);
 return NextResponse.json(await accountPayload(store,customer));
}

const Patch=z.object({name:z.string().trim().min(1).max(80),phone:z.string().trim().max(30).default(''),
 address:z.string().trim().max(300).default(''),city:z.string().trim().max(80).default('')});
async function PATCHHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const store=await storeOf(slug);
 if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const session=await getCustomerSession(store.id);
 if(!session)return NextResponse.json({error:'Sign in first.'},{status:401});
 const p=Patch.safeParse(await readJsonCapped(req,65536));
 if(!p.success)return NextResponse.json({error:'Check your details.'},{status:400});
 const customer=await prisma.customer.update({where:{id:session.id},data:p.data});
 return NextResponse.json({customer:publicCustomer(customer)});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
export const PATCH=jsonRoute(PATCHHandler);
