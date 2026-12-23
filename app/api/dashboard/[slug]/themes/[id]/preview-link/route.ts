import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {logActivity} from '@/lib/auth';
import {themeCtx,themeError} from '@/lib/theme-drafts-http';
import {makePreviewToken,ThemeDraftError} from '@/lib/theme-drafts';

/** Shareable draft preview link (7 days; revoked by any draft save). */
export async function POST(_req:Request,
 {params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;
 const {ctx,error}=await themeCtx(slug,false);
 if(error)return error;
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
