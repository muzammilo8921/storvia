import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {getCustomerSession} from '@/lib/customer-account';
import {downloadEligible,downloadState,isHttpsUrl} from '@/lib/customer-account-features';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
/** Grant-checked download (C12): signed-in customer + own eligible order +
 * limit/expiry enforced with an atomic conditional increment, then redirect
 * to the seller's https file URL (never exposed in any payload). */
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 // State-changing GET (burns one download): a cross-site OR same-site
 // top-level link must not spend the customer's grant — a seller store
 // subdomain is same-site with the platform and Lax sends the customer
 // cookie on top-level GET. Downloads start from the store account
 // page (same-origin). Header absent = non-browser, pass.
 if(['cross-site','same-site'].includes(req.headers.get('sec-fetch-site')||''))
  return NextResponse.json({error:'Open this download from your store account page.'},{status:403});
 const store=await prisma.store.findUnique({where:{slug}});
 if(!store||store.status!=='active')return NextResponse.json({error:'Store not found'},{status:404});
 const customer=await getCustomerSession(store.id);
 if(!customer)return NextResponse.json({error:'Sign in first.'},{status:401});
 const itemId=new URL(req.url).searchParams.get('item')||'';
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(itemId))
  return NextResponse.json({error:'Download not found.'},{status:404});
 const item=await prisma.orderItem.findFirst({where:{id:itemId},
  include:{order:true}});
 const order=item?.order;
 const own=order&&order.storeId===store.id&&
  (order.customerId===customer.id||order.email.toLowerCase()===customer.email.toLowerCase());
 if(!item||!own||!item.productId||!downloadEligible(order))
  return NextResponse.json({error:'Download not found.'},{status:404});
 const file=await (prisma as any).digitalFile.findFirst({
  where:{storeId:store.id,productId:item.productId}});
 if(!file||!isHttpsUrl(file.url))
  return NextResponse.json({error:'Download not found.'},{status:404});
 const grant=await (prisma as any).downloadGrant.upsert({
  where:{orderItemId_assetId:{orderItemId:item.id,assetId:''}},
  update:{},
  create:{storeId:store.id,customerId:customer.id,productId:item.productId,orderItemId:item.id,
   orderId:order.id,email:customer.email}});
 // Seller revoke-grant / order-cancel revocation must bite here too:
 // this endpoint previously ignored revokedAt entirely, so a revoked
 // account-library grant kept downloading (token path already checked).
 if(grant.revokedAt)return NextResponse.json({error:'This download was revoked. Contact the store.'},{status:410});
 const st=downloadState(file,order.createdAt,grant.downloadsUsed);
 if(st.expired)return NextResponse.json({error:'This download has expired.'},{status:410});
 if(!st.canDownload)return NextResponse.json({error:'Download limit reached.'},{status:410});
 // Atomic claim: only succeeds while still under the limit (race-safe).
 const claimed=await (prisma as any).downloadGrant.updateMany({
  where:{id:grant.id,revokedAt:null,...(file.downloadLimit>0?{downloadsUsed:{lt:file.downloadLimit}}:{})},
  data:{downloadsUsed:{increment:1},lastDownloadAt:new Date()}});
 if(!claimed.count)return NextResponse.json({error:'Download limit reached.'},{status:410});
 const res=NextResponse.redirect(file.url,302);
 res.headers.set('Cache-Control','no-store');
 return res;
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
