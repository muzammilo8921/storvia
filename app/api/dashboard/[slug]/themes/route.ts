import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {themeCtx,themeError} from '@/lib/theme-drafts-http';
import {listThemes,createDraft,normalizeThemePayload,parsePayload,
 payloadFromStore,serializeTheme,ThemeDraftError,MAX_THEME_DRAFTS} from '@/lib/theme-drafts';
import {defaultTheme} from '@/lib/utils';
import {newSection} from '@/lib/sections';
import {jsonRoute} from '@/lib/api-error';

/** Theme library: live + server drafts + snapshots + saved sections. */
async function GETHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const {ctx,error}=await themeCtx(slug,false,req);
 if(error)return error;
 try{
  const {live,drafts,snapshots,saved}=await listThemes(ctx!.store);
  return NextResponse.json({ok:true,
   live:live?serializeTheme(live,true):null,
   drafts:drafts.map((d:any)=>serializeTheme(d,true)),
   snapshots:snapshots.map((s:any)=>({id:s.id,name:s.name,label:s.label,
    createdAt:new Date(s.createdAt).toISOString()})),
   savedSections:saved.map((s:any)=>({id:s.id,name:s.name,
    section:JSON.parse(s.section||'{}'),
    createdAt:new Date(s.createdAt).toISOString()})),
   caps:{drafts:MAX_THEME_DRAFTS}});
 }catch(e){return themeError(e);}
}

/** Create a draft: {name, payload} | {name, blank:true} | {name, duplicateOf:id|'live'} */
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const {ctx,error}=await themeCtx(slug,true,req);
 if(error)return error;
 if(await sharedRateLimited(null,'theme-draft-create',ctx!.store.id,30,3600_000))
  return NextResponse.json({error:'Too many drafts created. Try again in a while.'},{status:429});
 try{
  const body=await readJsonCapped(req,2097152);
  if(!body||typeof body!=='object')throw new ThemeDraftError('Invalid request.');
  let payload;
  if(body.payload)payload=normalizeThemePayload(body.payload,defaultTheme);
  else if(body.blank)payload=normalizeThemePayload({
   theme:{...defaultTheme,themeName:'Blank theme',preset:'custom'},
   sections:[newSection('hero'),newSection('products'),newSection('newsletter')],
   header:{},footer:{}},defaultTheme);
  else if(body.duplicateOf){
   const {live,drafts}=await listThemes(ctx!.store);
   const src=body.duplicateOf==='live'?live
    :drafts.find((d:any)=>d.id===body.duplicateOf)||
     (live?.id===body.duplicateOf?live:null);
   payload=src?parsePayload(src.payload):payloadFromStore(ctx!.store);
  }else payload=payloadFromStore(ctx!.store);
  const row=await createDraft(ctx!.store,ctx!.user.email,
   String(body.name||payload.theme.themeName||'Draft theme'),payload);
  await logActivity(ctx!.user.email,'theme.draft.create',`${slug}: ${row.name}`);
  return NextResponse.json({ok:true,theme:serializeTheme(row,true)});
 }catch(e){return themeError(e);}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
