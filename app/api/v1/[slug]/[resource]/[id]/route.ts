// GET one product/order/customer; PATCH order status (write:orders) or
// product price/stock/status (write:products). Money totals never writable.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {authenticateApiKey,hasScope,apiResourceDto,apiOrderDto,apiProductDto,type ApiScope} from '@/lib/api-keys';
import {assertStoreWritable,requireWritableStore} from '@/lib/tenant';
import {appendOrderTimeline,canOrderTransition} from '@/lib/order-detail';
import {sharedRateLimited} from '@/lib/auth-guard';
import {emitWebhook,productWebhookData} from '@/lib/webhooks-out';
import {jsonRoute} from '@/lib/api-error';
import {readTextCapped} from '@/lib/capped-body';
import {parseStrictNumber} from '@/lib/validation';
import {runForwardTransitionEffects} from '@/lib/order-transition-effects'; // dec31-next134
const READ:Record<string,ApiScope>={products:'read:products',orders:'read:orders',customers:'read:customers'};
const err=(m:string,s=400)=>NextResponse.json({error:m},{status:s});
async function auth(req:Request,slug:string,resource:string,scope:ApiScope):Promise<{ctx:any}|{error:NextResponse}>{
 const a=await authenticateApiKey(req,slug);if('error' in a)return{error:err(a.error,a.status)};
 if(!hasScope(a.ctx,scope))return{error:err(`This key lacks the ${scope} scope.`,403)};
 if(await sharedRateLimited(null,'apiv1',a.ctx.key.id,600,3600_000))return{error:err('Rate limit: 600 requests/hour per key.',429)};
 return{ctx:a.ctx};
}
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string;resource:string;id:string}>}){
 const{slug,resource,id}=await params;
 const scope=Object.prototype.hasOwnProperty.call(READ,resource)?READ[resource]:undefined;
 if(!scope)return err('Unknown resource.',404);
 const a=await auth(req,slug,resource,scope);if('error' in a)return a.error;
 const sid=a.ctx.store.id;
 const data=resource==='products'?await prisma.product.findFirst({where:{id,storeId:sid},include:{variants:true}})
  :resource==='orders'?await prisma.order.findFirst({where:{id,storeId:sid},include:{items:true}})
  :await prisma.customer.findFirst({where:{id,storeId:sid}});
 if(!data)return err('Not found.',404);
 return NextResponse.json({data:apiResourceDto(resource,data)});
}
async function PATCHHandler(req:Request,{params}:{params:Promise<{slug:string;resource:string;id:string}>}){
 const{slug,resource,id}=await params;
 if(resource!=='orders'&&resource!=='products')return err('Only orders and products can be updated via API.',405);
 const a=await auth(req,slug,resource,resource==='orders'?'write:orders':'write:products');
 if('error' in a)return a.error;
 // Suspended blocks order-status and product writes alike; plan-paused
 // order fulfilment stays allowed, product edits re-gate below.
 const suspended=requireWritableStore(a.ctx.store,{suspendedOnly:true});
 if(!suspended.ok)return NextResponse.json({error:suspended.error,code:suspended.code},{status:suspended.status});
 const sid=a.ctx.store.id;
 const rawText=await readTextCapped(req,100_000);
 if(rawText===null)return err('Request body too large.',413);
 let rawBody:any=null;try{rawBody=JSON.parse(rawText||'null')}catch{rawBody=null}
 if(!rawBody||typeof rawBody!=='object'||Array.isArray(rawBody))
  return err('Request body must be a JSON object.');
 const body=rawBody;
 if(resource==='orders'){
  const status=String(body.status||'');
  if(!['pending','confirmed','shipped','delivered','cancelled'].includes(status))
   return err('status must be pending, confirmed, shipped, delivered or cancelled.');
  const existing=await prisma.order.findFirst({where:{id,storeId:sid},include:{items:true}});
  if(!existing)return err('Not found.',404);
  if(['refunded','returned','partially_refunded'].includes(existing.status))return err(`This order is ${existing.status} and cannot change status.`);
  if(existing.status==='draft')return err('This is a draft order. Convert or delete it in the dashboard.',409);
  if(!canOrderTransition(existing.status,status,false))return err(`Cannot move order from ${existing.status} to ${status}.`,409);
  // Cancelling via API would skip stock/discount/gift-card restoration that
  // the dashboard PATCH does transactionally — refuse rather than corrupt.
  if(status==='cancelled'&&existing.status!=='cancelled')
   return err('Cancel orders in the dashboard so stock and payments are restored correctly.');
  if(existing.status==='cancelled'&&status!=='cancelled')
   return err('Reactivate cancelled orders in the dashboard so stock is re-checked.');
  // Atomic on the status we read: a concurrent refund/cancel in the
  // dashboard wins instead of being overwritten by this key.
  const r=await prisma.order.updateMany({where:{id,storeId:sid,status:existing.status},
   data:{status,...(status==='delivered'&&!existing.deliveredAt?{deliveredAt:new Date()}:{}),
    ...(status!==existing.status?{timeline:appendOrderTimeline(existing.timeline,
     {kind:'status',body:`Status ${existing.status} -> ${status} (API key ${a.ctx.key.prefix}…)`,
      actor:'api:'+a.ctx.key.name})}:{})}});
  if(!r.count)return err('Order status changed just now. Re-read and try again.',409);
  const data=await prisma.order.findFirst({where:{id,storeId:sid},include:{items:true}});
  // dec31-next134: not a bare-status door — forward transitions run
  // the seller PATCH effects (activation, loyalty/CAPI, status mail);
  // webhook only on an actual transition, same-status replay heals.
  const warning=await runForwardTransitionEffects({store:a.ctx.store,order:data,
   from:existing.status,to:status,origin:new URL(req.url).origin,
   actorLabel:'api:'+a.ctx.key.name,logRef:slug});
  return NextResponse.json({ok:true,data:apiOrderDto(data),
   ...(warning ? { warning } : {})});
 }
 // Product edits obey the same paused-plan read-only gate as the dashboard
 // (order fulfilment above stays allowed, reads stay allowed).
 const writable=assertStoreWritable(a.ctx.store);
 if(!writable.ok)return err(writable.error,writable.status);
 const data:any={};
 // Number(true)=1 / Number(null|[]|'')=0 manufactured a Rs1/free
 // product from a corrupt client payload; only real numbers count.
 if('price' in body){data.price=parseStrictNumber(body.price);
  if(data.price==null||data.price<0||data.price>100_000_000)return err('Invalid price');}
 if('stock' in body){const st=parseStrictNumber(body.stock);data.stock=st==null?NaN:Math.floor(st);
  if(!Number.isFinite(data.stock)||data.stock<0||data.stock>1_000_000)return err('Invalid stock');}
 if('status' in body){if(!['active','draft','archived'].includes(body.status))return err('status must be active, draft or archived');data.status=body.status;}
 if(!Object.keys(data).length)return err('Send price, stock and/or status.');
 const existing=await prisma.product.findFirst({where:{id,storeId:sid},
  include:{variants:{select:{id:true}}}});
 if(!existing)return err('Not found.',404);
 // Variant products price/stock from their variants at checkout; writing
 // the parent fields would silently do nothing (and desync stock totals).
 if(existing.variants.length&&('price' in data||'stock' in data))
  return err('This product has variants — price and stock are per-variant. Edit variants in the dashboard (status can still be changed via API).',409);
 const r=await prisma.product.updateMany({where:{id,storeId:sid},data});
 if(!r.count)return err('Not found.',404);
 const updated=await prisma.product.findFirst({where:{id,storeId:sid},include:{variants:true}});
 emitWebhook(sid,'product.updated',productWebhookData(updated)).catch(()=>{});
 return NextResponse.json({ok:true,data:apiProductDto(updated)});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const PATCH=jsonRoute(PATCHHandler);
