import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';
import {logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {themeCtx,themeError} from '@/lib/theme-drafts-http';
import {normalizeThemePayload,serializeTheme,ThemeDraftError} from '@/lib/theme-drafts';
import {defaultTheme} from '@/lib/utils';
import {jsonRoute} from '@/lib/api-error';
import {themeReauthError} from '@/lib/theme-reauth';
import {maskedActorIdentity} from '@/lib/whatsapp-otp-shared'; // dec31-next118

const db=()=>(prisma as any);
async function find(ctx:any,id:string){
 const row=await db().storeTheme.findFirst({where:{id,storeId:ctx.store.id}});
 if(!row)throw new ThemeDraftError('Theme not found.',404);
 return row;
}
async function GETHandler(req:Request,
 {params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;
 const {ctx,error}=await themeCtx(slug,false,req);
 if(error)return error;
 try{return NextResponse.json({ok:true,theme:serializeTheme(await find(ctx,id),true)});}
 catch(e){return themeError(e);}
}
/** Autosave a draft (or rename). baseVersion required for payload saves:
 *  a stale editor gets 409 instead of silently overwriting another admin. */
async function PATCHHandler(req:Request,
 {params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;
 const {ctx,error}=await themeCtx(slug,true,req);
 if(error)return error;
 if(await sharedRateLimited(null,'theme-autosave',ctx!.store.id,600,3600_000))
  return NextResponse.json({error:'Saving too often. Wait a moment.'},{status:429});
 try{
  const body=await readJsonCapped(req,2097152);
  if(!body||typeof body!=='object')throw new ThemeDraftError('Invalid request.');
  const row=await find(ctx,id);
  if(row.status==='live'&&body.payload)
   throw new ThemeDraftError(
    'The Live theme cannot be edited directly — save a Draft, then Make Live.',409);
  const data:any={updatedBy:maskedActorIdentity(ctx!.user.email)};
  if(body.payload)data.version={increment:1}; // rename-only must not break autosave locking or revoke preview links
  if(typeof body.name==='string'&&body.name.trim())data.name=body.name.trim().slice(0,80);
  if(body.payload){
   if(body.baseVersion!==row.version)
    throw new ThemeDraftError(
     'This draft changed elsewhere (another tab or admin). Reload the editor to see the newest version.',409);
   data.payload=JSON.stringify(normalizeThemePayload(body.payload,defaultTheme));
  }
  // Atomic version check: only update if version is still what we read.
  const res=await db().storeTheme.updateMany(
   {where:{id:row.id,storeId:ctx!.store.id,version:row.version,
     ...(body.payload?{status:'draft'}:{})},data});
  if(res.count!==1)
   throw new ThemeDraftError(
    'This draft changed elsewhere (another tab or admin). Reload the editor.',409);
  const updated=await find(ctx,id);
  if(data.name&&data.name!==row.name)
   await logActivity(ctx!.user.email,'theme.draft.rename',`${slug}: ${row.name} -> ${data.name}`);
  return NextResponse.json({ok:true,theme:serializeTheme(updated,true)});
 }catch(e){return themeError(e);}
}
async function DELETEHandler(req:Request,
 {params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;
 const {ctx,error}=await themeCtx(slug,true,req);
 if(error)return error;
 if(await sharedRateLimited(null,'theme-delete',ctx!.store.id,60,3600_000))
  return NextResponse.json({error:'Too many deletes. Try again in a while.'},{status:429});
 try{
  const body=await readJsonCapped(req,2097152);
  const denied=await themeReauthError(req,ctx!.user,body?.password);
  if(denied)return denied;
  const row=await find(ctx,id);
  if(row.status==='live')
   throw new ThemeDraftError('The Live theme cannot be deleted. Make another Draft Live first.',409);
  // Atomic: a publish racing this delete must not lose the live row.
  const del=await db().storeTheme.deleteMany(
   {where:{id:row.id,storeId:ctx!.store.id,status:'draft'}});
  if(del.count!==1)
   throw new ThemeDraftError('The Live theme cannot be deleted. Make another Draft Live first.',409);
  await logActivity(ctx!.user.email,'theme.draft.delete',`${slug}: ${row.name}`);
  return NextResponse.json({ok:true});
 }catch(e){return themeError(e);}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const PATCH=jsonRoute(PATCHHandler);
export const DELETE=jsonRoute(DELETEHandler);
