import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {themeCtx,themeError} from '@/lib/theme-drafts-http';
import {createDraft,parsePayload,serializeTheme,ThemeDraftError} from '@/lib/theme-drafts';
import {jsonRoute} from '@/lib/api-error';

/** Restore a backup snapshot into a NEW draft (never straight to live). */
async function POSTHandler(req:Request,
 {params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;
 const {ctx,error}=await themeCtx(slug,true,req);
 if(error)return error;
 if(await sharedRateLimited(null,'theme-restore',ctx!.store.id,30,3600_000))
  return NextResponse.json({error:'Too many requests. Try again in a while.'},{status:429});
 try{
  const snap=await (prisma as any).themeSnapshot.findFirst(
   {where:{id,storeId:ctx!.store.id}});
  if(!snap)throw new ThemeDraftError('Backup not found.',404);
  const row=await createDraft(ctx!.store,ctx!.user.email,
   `Restored · ${snap.name||'backup'}`,parsePayload(snap.payload));
  await logActivity(ctx!.user.email,'theme.snapshot.restore',`${slug}: ${snap.name}`);
  return NextResponse.json({ok:true,theme:serializeTheme(row,true)});
 }catch(e){return themeError(e);}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
