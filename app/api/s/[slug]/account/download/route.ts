import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {getCustomerSession} from '@/lib/customer-account';
import {downloadDeliveryAllowed,downloadState,isHttpsUrl} from '@/lib/customer-account-features';
import {claimAccountDownload} from '@/lib/product-types-server';
import {jsonRoute} from '@/lib/api-error';
import {isNonConsumingRequest,nonConsumingResponse,consumingHeadResponse} from '@/lib/prefetch-guard';
export const dynamic='force-dynamic';
/** Grant-checked download (C12): signed-in customer + own eligible order +
 * limit/expiry enforced with an atomic conditional increment, then redirect
 * to the seller's https file URL (never exposed in any payload).
 * dec31-next122: eligibility mirrors the emailed-token path
 * (downloadDeliveryAllowed) — a merely confirmed unpaid COD/bank order
 * no longer downloads an "After payment" file, and a deposit-only
 * preorder stays held; the limit is one budget across token + account. */
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 if(isNonConsumingRequest(req))return nonConsumingResponse(req); // dec30-next79: HEAD/prefetch never burns the grant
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
 if(!item||!own||!item.productId)
  return NextResponse.json({error:'Download not found.'},{status:404});
 const [file,product]=await Promise.all([
  (prisma as any).digitalFile.findFirst({where:{storeId:store.id,productId:item.productId}}),
  prisma.product.findFirst({where:{id:item.productId,storeId:store.id},
   select:{digitalDelivery:true,preorderReleaseAt:true,preorderDepositPercent:true} as any}),
 ]);
 if(!file||!isHttpsUrl(file.url))
  return NextResponse.json({error:'Download not found.'},{status:404});
 // An activated token grant means payment/seller fulfilment already
 // released this file (incl. preorder balance collected pre-release).
 const tokenGrant=await (prisma as any).downloadGrant.findFirst({
  where:{orderItemId:item.id,assetId:file.id},select:{revokedAt:true}});
 if(!downloadDeliveryAllowed(order,product as any,{activated:!!tokenGrant&&!tokenGrant.revokedAt}))
  return NextResponse.json({error:'Download not found.'},{status:404});
 const accountGrant=await (prisma as any).downloadGrant.findFirst({
  where:{orderItemId:item.id,assetId:''},select:{revokedAt:true,downloadsUsed:true}});
 if(accountGrant?.revokedAt||tokenGrant?.revokedAt)
  return NextResponse.json({error:'This download was revoked. Contact the store.'},{status:410});
 const st=downloadState(file,order.createdAt,accountGrant?.downloadsUsed||0);
 if(st.expired)return NextResponse.json({error:'This download has expired.'},{status:410});
 // Shared-budget claim (account + token counters, advisory-locked).
 const claimed=await claimAccountDownload({storeId:store.id,customerId:customer.id,
  productId:item.productId,orderItemId:item.id,orderId:order.id,
  email:customer.email,file});
 if(claimed==='revoked')
  return NextResponse.json({error:'This download was revoked. Contact the store.'},{status:410});
 if(claimed!=='ok')
  return NextResponse.json({error:'Download limit reached.'},{status:410});
 const res=NextResponse.redirect(file.url,302);
 res.headers.set('Cache-Control','no-store');
 return res;
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const HEAD=consumingHeadResponse;
