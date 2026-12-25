// Public developer API v1 (API-key auth, scoped, store-bound).
// GET /api/v1/:slug/products|orders|customers?take=&skip=
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {authenticateApiKey,hasScope,apiResourceDto,type ApiScope} from '@/lib/api-keys';
import {rateLimit} from '@/lib/auth';
import {jsonRoute} from '@/lib/api-error';
const SCOPES:Record<string,ApiScope>={products:'read:products',orders:'read:orders',customers:'read:customers'};
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string;resource:string}>}){
 const{slug,resource}=await params;
 const scope=SCOPES[resource];if(!scope)return NextResponse.json({error:'Unknown resource. Use products, orders or customers.'},{status:404});
 const a=await authenticateApiKey(req,slug);if('error' in a)return NextResponse.json({error:a.error},{status:a.status});
 if(!hasScope(a.ctx,scope))return NextResponse.json({error:`This key lacks the ${scope} scope.`},{status:403});
 if(!rateLimit('apiv1:'+a.ctx.key.id,600,3600_000))return NextResponse.json({error:'Rate limit: 600 requests/hour per key.'},{status:429});
 const u=new URL(req.url);
 const take=Math.min(200,Math.max(1,parseInt(u.searchParams.get('take')||'',10)||50));
 const skip=Math.max(0,parseInt(u.searchParams.get('skip')||'',10)||0);
 const sid=a.ctx.store.id;let data:any,total=0;
 if(resource==='products'){[data,total]=await Promise.all([
   prisma.product.findMany({where:{storeId:sid},include:{variants:true},orderBy:{createdAt:'desc'},take,skip}),
   prisma.product.count({where:{storeId:sid}})]);}
 else if(resource==='orders'){[data,total]=await Promise.all([
   prisma.order.findMany({where:{storeId:sid},include:{items:true},orderBy:{createdAt:'desc'},take,skip}),
   prisma.order.count({where:{storeId:sid}})]);}
 else{[data,total]=await Promise.all([
   prisma.customer.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'},take,skip}),
   prisma.customer.count({where:{storeId:sid}})]);}
 return NextResponse.json({data:(data as any[]).map(r=>apiResourceDto(resource,r)),pagination:{take,skip,total}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
