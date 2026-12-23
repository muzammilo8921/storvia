// GET one product/order/customer; PATCH order status (write:orders) or
// product price/stock/status (write:products). Money totals never writable.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {authenticateApiKey,hasScope,type ApiScope} from '@/lib/api-keys';
import {rateLimit} from '@/lib/auth';
import {emitWebhook,orderWebhookData,productWebhookData} from '@/lib/webhooks-out';
const READ:Record<string,ApiScope>={products:'read:products',orders:'read:orders',customers:'read:customers'};
const err=(m:string,s=400)=>NextResponse.json({error:m},{status:s});
async function auth(req:Request,slug:string,resource:string,scope:ApiScope){
 const a=await authenticateApiKey(req,slug);if('error' in a)return{error:err(a.error,a.status)};
 if(!hasScope(a.ctx,scope))return{error:err(`This key lacks the ${scope} scope.`,403)};
 if(!rateLimit('apiv1:'+a.ctx.key.id,600,3600_000))return{error:err('Rate limit: 600 requests/hour per key.',429)};
 return{ctx:a.ctx};
}
export async function GET(req:Request,{params}:{params:Promise<{slug:string;resource:string;id:string}>}){
 const{slug,resource,id}=await params;const scope=READ[resource];
 if(!scope)return err('Unknown resource.',404);
 const a=await auth(req,slug,resource,scope);if('error' in a)return a.error;
 const sid=a.ctx.store.id;
 const data=resource==='products'?await prisma.product.findFirst({where:{id,storeId:sid},include:{variants:true}})
  :resource==='orders'?await prisma.order.findFirst({where:{id,storeId:sid},include:{items:true}})
  :await prisma.customer.findFirst({where:{id,storeId:sid}});
 if(!data)return err('Not found.',404);
 return NextResponse.json({data});
}
export async function PATCH(req:Request,{params}:{params:Promise<{slug:string;resource:string;id:string}>}){
 const{slug,resource,id}=await params;
 if(resource!=='orders'&&resource!=='products')return err('Only orders and products can be updated via API.',405);
 const a=await auth(req,slug,resource,resource==='orders'?'write:orders':'write:products');
 if('error' in a)return a.error;
 const sid=a.ctx.store.id,body=await req.json().catch(()=>({}));
 if(resource==='orders'){
  const status=String(body.status||'');
  if(!['pending','confirmed','shipped','delivered','cancelled'].includes(status))
   return err('status must be pending, confirmed, shipped, delivered or cancelled.');
  const existing=await prisma.order.findFirst({where:{id,storeId:sid},include:{items:true}});
  if(!existing)return err('Not found.',404);
  if(['refunded','returned'].includes(existing.status))return err(`This order is ${existing.status} and cannot change status.`);
  // Cancelling via API would skip stock/discount/gift-card restoration that
  // the dashboard PATCH does transactionally — refuse rather than corrupt.
  if(status==='cancelled'&&existing.status!=='cancelled')
   return err('Cancel orders in the dashboard so stock and payments are restored correctly.');
  if(existing.status==='cancelled'&&status!=='cancelled')
   return err('Reactivate cancelled orders in the dashboard so stock is re-checked.');
  const data=await prisma.order.update({where:{id},data:{status}});
  emitWebhook(sid,'order.updated',orderWebhookData({...data,items:existing.items})).catch(()=>{});
  return NextResponse.json({ok:true,data});
 }
 const data:any={};
 if('price' in body){data.price=Number(body.price);if(!Number.isFinite(data.price)||data.price<0)return err('Invalid price');}
 if('stock' in body){data.stock=Math.floor(Number(body.stock));if(!Number.isFinite(data.stock)||data.stock<0)return err('Invalid stock');}
 if('status' in body){if(!['active','draft'].includes(body.status))return err('status must be active or draft');data.status=body.status;}
 if(!Object.keys(data).length)return err('Send price, stock and/or status.');
 const r=await prisma.product.updateMany({where:{id,storeId:sid},data});
 if(!r.count)return err('Not found.',404);
 const updated=await prisma.product.findFirst({where:{id,storeId:sid}});
 emitWebhook(sid,'product.updated',productWebhookData(updated)).catch(()=>{});
 return NextResponse.json({ok:true,data:updated});
}
