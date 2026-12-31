import {NextResponse} from 'next/server';import {z} from 'zod';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';
import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {isHttpsUrl} from '@/lib/customer-account-features';
import {jsonRoute} from '@/lib/api-error';
import {emitWebhook,productWebhookData} from '@/lib/webhooks-out'; // dec31-next142
export const dynamic='force-dynamic';
/** Seller digital-download files (C12). URL stored only in DigitalFile,
 * never serialized with the product. Setting a file makes the product
 * no-shipping; removing it leaves shipping as the seller set it. */
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 // File rows carry the secret download URLs — plain staff must not list them.
 if(!ctx||!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const files=await (prisma as any).digitalFile.findMany({where:{storeId:ctx.store.id},take:5000});
 return NextResponse.json({files});
}
const Body=z.discriminatedUnion('action',[
 z.object({action:z.literal('set'),productId:z.string().min(1).max(64),
  name:z.string().trim().max(200).default(''),url:z.string().trim().max(2000),
  downloadLimit:z.number().int().min(0).max(1000).default(5),
  expiryDays:z.number().int().min(0).max(3650).default(0)}),
 z.object({action:z.literal('delete'),productId:z.string().min(1).max(64)}),
]);
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx||!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const writable=assertStoreWritable(ctx.store as any);
 if(!writable.ok)return NextResponse.json({error:writable.error},{status:writable.status});
 const p=Body.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:'Check the download details.'},{status:400});
 const d=p.data as any;
 const product=await prisma.product.findFirst({where:{id:d.productId,storeId:ctx.store.id}});
 if(!product)return NextResponse.json({error:'Product not found.'},{status:404});
 if(d.action==='delete'){
  await (prisma as any).digitalFile.deleteMany({where:{storeId:ctx.store.id,productId:product.id}});
  await logActivity(ctx.user.email,'digital-file.delete',`${slug} ${product.id}`);
  return NextResponse.json({ok:true});
 }
 if(!isHttpsUrl(d.url))
  return NextResponse.json({error:'Download link must be a valid https:// URL.'},{status:400});
 const{file,updatedProduct}=await prisma.$transaction(async(tx:any)=>{
  const f=await tx.digitalFile.upsert({where:{productId:product.id},
   update:{name:d.name,url:d.url,downloadLimit:d.downloadLimit,expiryDays:d.expiryDays},
   create:{storeId:ctx.store.id,productId:product.id,name:d.name,url:d.url,
    downloadLimit:d.downloadLimit,expiryDays:d.expiryDays}});
  const updatedProduct=await tx.product.update({where:{id:product.id},data:{requiresShipping:false,kind:'digital'}});
  return{file:f,updatedProduct};
 });
 await logActivity(ctx.user.email,'digital-file.set',`${slug} ${product.id}`);
 // next142: setting a file flips kind/requiresShipping on the product
 // row — product.updated parity (payload carries kind, never the URL).
 emitWebhook(ctx.store.id,'product.updated',productWebhookData(updatedProduct)).catch(()=>{});
 return NextResponse.json({ok:true,file});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
