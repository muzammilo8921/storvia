import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';
import {isPurchasable,purchasableCap,featuredImage} from '@/lib/product-options';
import {normalizeKind,isVirtualKind,isPreorder,preorderSplit,planPrice,romanIntervalLabel} from '@/lib/product-types';
import {bundleStock} from '@/lib/product-types-server';
import {makeStockPool,bucketPoolUse,type PoolSpec} from '@/lib/cart-pool';
import {liveProductWhere} from '@/lib/products';
import {jsonRoute} from '@/lib/api-error';
import {isStorefrontClosed,STOREFRONT_CLOSED_SELECT} from '@/lib/tenant'; // dec31-next112
import {sessionIsMember} from '@/lib/member-access';
import {sharedRateLimited} from '@/lib/auth-guard';import {clientIp} from '@/lib/rate-limit';
// Cart revalidation: the browser cart (localStorage) can hold stale prices/titles
// or products that were deleted, deactivated or sold out since they were added.
// POST the cart lines, get back server-truth price/stock/availability per line
// so the cart page matches what checkout will actually charge. Product types:
// digital/membership always available, bundle stock from components, preorder
// deposit pricing, selling-plan (subscription) pricing incl. trial = 0.
const S=z.object({items:z.array(z.object({productId:z.string().min(1).max(100),variantId:z.string().max(100).optional(),sellingPlanId:z.string().max(100).optional(),quantity:z.number().int().min(1).max(99)})).max(50)});
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 // Public resolver had no cap: unbounded product+variant (+bundle/plan)
 // DB fan-out per request. 240/min/IP is far above real cart use.
 if(await sharedRateLimited(null,'cart-resolve:'+slug,clientIp(req.headers),240,60_000))return NextResponse.json({error:'Too many requests. Try again in a minute.'},{status:429,headers:{'Retry-After':'60'}});
 const store=await prisma.store.findUnique({where:{slug},select:{id:true,...STOREFRONT_CLOSED_SELECT}});if(!store||isStorefrontClosed(store))return NextResponse.json({error:'Store not found'},{status:404}); // dec31-next112
 const p=S.safeParse(await readJsonCapped(req,65536));if(!p.success)return NextResponse.json({error:'Invalid cart.'},{status:400});
 const ids=[...new Set(p.data.items.map(i=>i.productId))];
 const products=ids.length?await prisma.product.findMany({where:{id:{in:ids},storeId:store.id,...liveProductWhere()},include:{variants:true}}):[];
 const byId=new Map(products.map(pr=>[pr.id,pr]));
 // Member-only lines reveal nothing (no title/price) to non-members.
 const member=products.some((pr:any)=>pr.memberOnly)?await sessionIsMember(store.id):false;
 const lines:any[]=[];
 // dec28-next37/39: shared stock pool — same variant in one-time +
 // subscription lines, bundle lines and their components bought
 // separately all draw ONE component stock. Per-line caps let
 // bundle x2 + component x4 pass on stock 4; checkout tx then
 // rejected after the whole form. Clamp later lines to what remains.
 const pool=makeStockPool();
 for(const item of p.data.items){
  const prod:any=byId.get(item.productId);
  if(prod?.memberOnly&&!member){lines.push({productId:item.productId,variantId:item.variantId||null,sellingPlanId:item.sellingPlanId||null,available:false,reason:'members_only',quantity:item.quantity});continue}
  if(!prod){lines.push({productId:item.productId,variantId:item.variantId||null,sellingPlanId:item.sellingPlanId||null,available:false,reason:'unavailable',quantity:item.quantity});continue}
  // No invented variant (mirrors checkout): a multi-variant product with no
  // chosen variant is unavailable, never silently priced as variants[0].
  // A single-variant product resolves to that sole variant; none = base row.
  if(!item.variantId&&prod.variants.length>1){lines.push({productId:item.productId,variantId:null,sellingPlanId:item.sellingPlanId||null,available:false,reason:'unavailable',quantity:item.quantity});continue}
  const variant=item.variantId?prod.variants.find((v:any)=>v.id===item.variantId):prod.variants[0];
  if(item.variantId&&!variant){lines.push({productId:item.productId,variantId:item.variantId,sellingPlanId:item.sellingPlanId||null,available:false,reason:'unavailable',quantity:item.quantity});continue}
  // dec29-next54: inactive variant checkout reject karta hai — virtual/
  // preorder/bundle override usay cart mein buyable bana deta tha.
  if(variant&&(variant as any).active===false){lines.push({productId:item.productId,variantId:variant.id,sellingPlanId:item.sellingPlanId||null,available:false,reason:'unavailable',quantity:item.quantity});continue}
  const kind=normalizeKind(prod.kind);const virtual=isVirtualKind(kind);
  const preorder=isPreorder(prod)?preorderSplit(variant?variant.price:prod.price,prod.preorderDepositPercent):null;
  let stock=variant?variant.stock:prod.stock;
  // dec29-next48: no-variant backorder/untracked — card/catalog buyable,
  // cart resolver unavailable kar deta tha.
  let cap=variant?purchasableCap(variant as any):purchasableCap({stock,trackStock:prod.trackStock,backorder:prod.backorder} as any);
  let available=variant?isPurchasable(variant as any):isPurchasable({stock,trackStock:prod.trackStock,backorder:prod.backorder} as any);
  if(virtual||preorder){available=true;cap=99;stock=Math.max(stock,99)}
  let specs:PoolSpec[]=[];
  if(kind==='bundle'){
    const b=await bundleStock(store.id,prod.id);
    stock=b.available==null?99:b.available;cap=Math.min(99,stock);available=stock>0;
    // Tracked, non-backorder components are the pool this bundle eats
    // (checkout decrements exactly these, preorder bundle included).
    specs=b.components.filter((c:any)=>c.trackStock&&!(c.backorder==='allow'||c.backorder==='allow_notify')&&c.qty>0)
      .map((c:any)=>({key:c.componentProductId+':'+(c.variantId||''),per:c.qty,stock:c.stock}));
  }else if(!virtual&&!preorder&&(variant?(variant as any).trackStock!==false&&!((variant as any).backorder==='allow'||(variant as any).backorder==='allow_notify'):prod.trackStock!==false&&!(prod.backorder==='allow'||prod.backorder==='allow_notify'))){ // dec29-next48: backorder pool nahi khaata
    specs=[{key:prod.id+':'+(variant?.id||''),per:1,stock}];
  }
  let price=preorder?preorder.deposit:(variant?variant.price:prod.price);
  let planLabel='';
  if(item.sellingPlanId){
    const plan=await (prisma as any).sellingPlan.findFirst({where:{id:item.sellingPlanId,storeId:store.id,productId:prod.id,active:true}}).catch(()=>null);
    if(!plan||(plan.variantId&&plan.variantId!==(variant?.id||''))){lines.push({productId:prod.id,variantId:variant?.id||null,sellingPlanId:item.sellingPlanId,available:false,reason:'unavailable',quantity:item.quantity});continue}
    price=plan.trialDays>0?0:planPrice(variant?variant.price:prod.price,plan.discountPercent);
    planLabel=`Subscription — ${romanIntervalLabel(plan.interval,plan.intervalCount)} khud order${plan.trialDays?` · pehle ${plan.trialDays} din muft trial, aaj paisay nahi`:''}`;
  }
  let qty=Math.min(item.quantity,Math.max(1,cap||1));let maxQ=available?(cap<=5?cap:99):0;
  if(available&&specs.length){
    qty=pool.take(specs,qty);
    // dec28-next38: maxQuantity = the whole pool cap on EVERY line
    // (bucketed like stock); dec28-next39 poolUse carries the shared
    // component pools so steppers stop bundle+component together.
    maxQ=cap<=5?cap:99;
    if(qty<=0){lines.push({productId:prod.id,variantId:variant?.id||null,sellingPlanId:item.sellingPlanId||null,available:false,reason:'out_of_stock',quantity:item.quantity});continue}
  }
  lines.push({productId:prod.id,variantId:variant?.id||null,sellingPlanId:item.sellingPlanId||null,planLabel,kind,memberOnly:!!prod.memberOnly, // dec29-next47: checkout email-required truth up front
   preorderReleaseAt:preorder?prod.preorderReleaseAt:null,preorderBalance:preorder?preorder.balance:0,available,reason:available?null:'out_of_stock', // dec28-next31: available/reason restored (next30 comment had swallowed them, emptying every revalidated cart)
   title:prod.title,variant:prod.variants.length>1?(variant?.title||''):'',
   image:(variant as any)?.image||featuredImage(prod as any),
   price,stock:available?99:0,quantity:qty,maxQuantity:maxQ,poolUse:specs.length?bucketPoolUse(specs):undefined, // dec28-next27 bucketed cap: cart steppers stop at real low stock instead of re-inflating to 99 after clamp
   weightKg:virtual?0:((variant as any)?.weightKg>0?(variant as any).weightKg:(prod.weightKg||0)),
   requiresShipping:!virtual&&(variant as any)?.requiresShipping!==false&&prod.requiresShipping!==false});
 }
 return NextResponse.json({lines});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
