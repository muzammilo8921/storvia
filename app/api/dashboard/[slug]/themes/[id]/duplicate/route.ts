import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {themeCtx,themeError} from '@/lib/theme-drafts-http';
import {createDraft,parsePayload,serializeTheme,ThemeDraftError} from '@/lib/theme-drafts';
import {jsonRoute} from '@/lib/api-error';

async function POSTHandler(req:Request,
 {params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;
 const {ctx,error}=await themeCtx(slug,true,req);
 if(error)return error;
 if(await sharedRateLimited(null,'theme-duplicate',ctx!.store.id,30,3600_000))
  return NextResponse.json({error:'Too many requests. Try again in a while.'},{status:429});
 try{
  const src=await (prisma as any).storeTheme.findFirst(
   {where:{id,storeId:ctx!.store.id}});
  if(!src)throw new ThemeDraftError('Theme not found.',404);
  const row=await createDraft(ctx!.store,ctx!.user.email,
   `${src.name} copy`,parsePayload(src.payload));
  await logActivity(ctx!.user.email,'theme.draft.duplicate',`${slug}: ${src.name}`);
  return NextResponse.json({ok:true,theme:serializeTheme(row,true)});
 }catch(e){return themeError(e);}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
