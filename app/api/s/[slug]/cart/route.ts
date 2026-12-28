import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';
import {isPurchasable,purchasableCap,featuredImage} from '@/lib/product-options';
import {normalizeKind,isVirtualKind,isPreorder,preorderSplit,planPrice,romanIntervalLabel} from '@/lib/product-types';
import {bundleStock} from '@/lib/product-types-server';
import {liveProductWhere} from '@/lib/products';
import {jsonRoute} from '@/lib/api-error';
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
 const store=await prisma.store.findUnique({where:{slug},select:{id:true,status:true}});if(!store||store.status!=='active')return NextResponse.json({error:'Store not found'},{status:404});
 const p=S.safeParse(await readJsonCapped(req,65536));if(!p.success)return NextResponse.json({error:'Invalid cart.'},{status:400});
 const ids=[...new Set(p.data.items.map(i=>i.productId))];
 const products=ids.length?await prisma.product.findMany({where:{id:{in:ids},storeId:store.id,...liveProductWhere()},include:{variants:true}}):[];
 const byId=new Map(products.map(pr=>[pr.id,pr]));
 // Member-only lines reveal nothing (no title/price) to non-members.
 const member=products.some((pr:any)=>pr.memberOnly)?await sessionIsMember(store.id):false;
 const lines:any[]=[];
 // dec28-next37: shared stock pool — same variant in one-time +
 // subscription lines (or same product, no variant) draws one stock.
 // Per-line caps let 5+5 pass on stock 5; checkout tx then rejected
 // after the whole form. Clamp later lines to what remains.
 const poolLeft=new Map<string,number>();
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
  const kind=normalizeKind(prod.kind);const virtual=isVirtualKind(kind);
  const preorder=isPreorder(prod)?preorderSplit(variant?variant.price:prod.price,prod.preorderDepositPercent):null;
  let stock=variant?variant.stock:prod.stock;
  let cap=variant?purchasableCap(variant as any):Math.min(99,Math.max(0,stock));
  let available=variant?isPurchasable(variant as any):stock>0;
  if(virtual||preorder){available=true;cap=99;stock=Math.max(stock,99)}
  if(kind==='bundle'){
    const b=await bundleStock(store.id,prod.id);
    stock=b.available==null?99:b.available;cap=Math.min(99,stock);available=stock>0;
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
  if(available&&!virtual&&!preorder&&kind!=='bundle'&&cap<99){
    const pk=prod.id+':'+(variant?.id||'');
    const left=poolLeft.has(pk)?poolLeft.get(pk)!:cap;
    qty=Math.min(qty,left);poolLeft.set(pk,Math.max(0,left-qty));
    // dec28-next38: maxQuantity = the whole pool cap on EVERY line
    // (bucketed like stock) — qty+remaining was asymmetric, so cart
    // steppers could not compute the shared-pool limit per line.
    maxQ=cap<=5?cap:99;
    if(qty<=0){lines.push({productId:prod.id,variantId:variant?.id||null,sellingPlanId:item.sellingPlanId||null,available:false,reason:'out_of_stock',quantity:item.quantity});continue}
  }
  lines.push({productId:prod.id,variantId:variant?.id||null,sellingPlanId:item.sellingPlanId||null,planLabel,kind,
   preorderReleaseAt:preorder?prod.preorderReleaseAt:null,preorderBalance:preorder?preorder.balance:0,available,reason:available?null:'out_of_stock', // dec28-next31: available/reason restored (next30 comment had swallowed them, emptying every revalidated cart)
   title:prod.title,variant:prod.variants.length>1?(variant?.title||''):'',
   image:(variant as any)?.image||featuredImage(prod as any),
   price,stock:available?99:0,quantity:qty,maxQuantity:maxQ, // dec28-next27 bucketed cap: cart steppers stop at real low stock instead of re-inflating to 99 after clamp
   weightKg:virtual?0:((variant as any)?.weightKg>0?(variant as any).weightKg:(prod.weightKg||0)),
   requiresShipping:!virtual&&(variant as any)?.requiresShipping!==false&&prod.requiresShipping!==false});
 }
 return NextResponse.json({lines});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
