import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {previewPayload,PREVIEW_COOKIE} from '@/lib/theme-drafts';

/**
 * Shareable draft preview entry: validates the token, sets a short-lived
 * httpOnly cookie scoped to this store, and redirects to the real
 * storefront home (which then renders the draft theme/sections/chrome
 * with a "Draft preview" bar). ?exit=1 clears it. Invalid/expired/revoked
 * tokens just land on the live store — never an error page for shoppers.
 */
export async function GET(req:Request,
 {params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 const url=new URL(req.url);
 const home=new URL(`/s/${storeSlug}`,url.origin);
 const res=NextResponse.redirect(home);
 const cookieOpts={httpOnly:true,sameSite:'lax' as const,
  path:`/s/${storeSlug}`,maxAge:3600,
  secure:process.env.NODE_ENV==='production'};
 if(url.searchParams.get('exit')){
  res.cookies.set(PREVIEW_COOKIE,'',{...cookieOpts,maxAge:0});
  return res;
 }
 const token=url.searchParams.get('token')||'';
 const store=await prisma.store.findUnique({where:{slug:storeSlug}})
  .catch(()=>null);
 if(store&&token&&await previewPayload(store,token))
  res.cookies.set(PREVIEW_COOKIE,token,cookieOpts);
 return res;
}
