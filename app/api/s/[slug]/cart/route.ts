import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {isPurchasable,purchasableCap,featuredImage} from '@/lib/product-options';
// Cart revalidation: the browser cart (localStorage) can hold stale prices/titles
// or products that were deleted, deactivated or sold out since they were added.
// POST the cart lines, get back server-truth price/stock/availability per line
// so the cart page matches what checkout will actually charge.
const S=z.object({items:z.array(z.object({productId:z.string().min(1).max(100),variantId:z.string().max(100).optional(),quantity:z.number().int().min(1).max(99)})).max(50)});
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const store=await prisma.store.findUnique({where:{slug},select:{id:true}});if(!store)return NextResponse.json({error:'Store not found'},{status:404});
 const p=S.safeParse(await req.json().catch(()=>null));if(!p.success)return NextResponse.json({error:'Invalid cart.'},{status:400});
 const ids=[...new Set(p.data.items.map(i=>i.productId))];
 const products=ids.length?await prisma.product.findMany({where:{id:{in:ids},storeId:store.id},include:{variants:true}}):[];
 const byId=new Map(products.map(pr=>[pr.id,pr]));
 const lines=p.data.items.map(item=>{
  const prod=byId.get(item.productId);
  if(!prod||prod.status!=='active')return{productId:item.productId,variantId:item.variantId||null,available:false,reason:'unavailable',quantity:item.quantity};
  const variant=item.variantId?prod.variants.find(v=>v.id===item.variantId):prod.variants[0];
  if(item.variantId&&!variant)return{productId:item.productId,variantId:item.variantId,available:false,reason:'unavailable',quantity:item.quantity};
  const stock=variant?variant.stock:prod.stock;
  const cap=variant?purchasableCap(variant as any):Math.min(99,Math.max(0,stock));
  const available=variant?isPurchasable(variant as any):stock>0;
  return{productId:prod.id,variantId:variant?.id||null,available,reason:available?null:'out_of_stock',
   title:prod.title,variant:prod.variants.length>1?(variant?.title||''):'',
   image:(variant as any)?.image||featuredImage(prod as any),
   price:variant?variant.price:prod.price,stock,quantity:Math.min(item.quantity,Math.max(1,cap||1)),
   weightKg:(variant as any)?.weightKg>0?(variant as any).weightKg:((prod as any).weightKg||0),
   requiresShipping:(variant as any)?.requiresShipping!==false&&(prod as any).requiresShipping!==false};
 });
 return NextResponse.json({lines});
}
