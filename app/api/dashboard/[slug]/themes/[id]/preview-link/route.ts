import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {themeCtx,themeError} from '@/lib/theme-drafts-http';
import {requireWritableStore} from '@/lib/tenant';
import {makePreviewToken,ThemeDraftError} from '@/lib/theme-drafts';
import {jsonRoute} from '@/lib/api-error';

/** Shareable draft preview link (7 days; revoked by any draft save). */
async function POSTHandler(req:Request,
 {params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;
 const {ctx,error}=await themeCtx(slug,false,req);
 if(error)return error;
 // Minting a shareable preview token is a write: suspended blocks it
 // (plan-paused preview, a read, stays allowed).
 const w=requireWritableStore(ctx!.store as any,{suspendedOnly:true});
 if(!w.ok)return NextResponse.json({error:w.error,code:w.code},{status:w.status});
 if(await sharedRateLimited(null,'theme-preview-link',ctx!.store.id,30,3600_000))
  return NextResponse.json({error:'Too many preview links. Try again in a while.'},{status:429});
 try{
  const row=await (prisma as any).storeTheme.findFirst(
   {where:{id,storeId:ctx!.store.id}});
  if(!row)throw new ThemeDraftError('Theme not found.',404);
  const {token,expiresAt}=makePreviewToken(ctx!.store.id,row.id,row.version);
  await logActivity(ctx!.user.email,'theme.preview-link',`${slug}: ${row.name}`);
  return NextResponse.json({ok:true,
   url:`/s/${slug}/preview?token=${encodeURIComponent(token)}`,
   expiresAt:expiresAt.toISOString()});
 }catch(e){return themeError(e);}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
