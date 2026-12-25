import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {themeCtx,themeError} from '@/lib/theme-drafts-http';
import {ThemeDraftError,MAX_SAVED_SECTIONS} from '@/lib/theme-drafts';
import {normalizeSections} from '@/lib/sections';
import {sanitizeHtml,scopeCss,customSectionClass} from '@/lib/sanitize';
import {jsonRoute} from '@/lib/api-error';

/** Server custom-section library (was per-browser localStorage). */
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const {ctx,error}=await themeCtx(slug,false);
 if(error)return error;
 try{
  const rows=await (prisma as any).savedSection.findMany(
   {where:{storeId:ctx!.store.id},orderBy:{createdAt:'desc'},take:MAX_SAVED_SECTIONS});
  return NextResponse.json({ok:true,savedSections:rows.map((s:any)=>({
   id:s.id,name:s.name,section:JSON.parse(s.section||'{}'),
   createdAt:new Date(s.createdAt).toISOString()}))});
 }catch(e){return themeError(e);}
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const {ctx,error}=await themeCtx(slug,true);
 if(error)return error;
 try{
  const body=await req.json().catch(()=>null);
  const [section]=normalizeSections([body?.section]);
  if(!section||section.type!=='custom'||!section.html?.trim())
   throw new ThemeDraftError('Add some HTML first, then save it to your library.');
  section.html=sanitizeHtml(section.html);
  section.css=section.css?scopeCss(section.css,customSectionClass(section.id)):'';
  const count=await (prisma as any).savedSection.count(
   {where:{storeId:ctx!.store.id}});
  if(count>=MAX_SAVED_SECTIONS)
   throw new ThemeDraftError(
    `Your section library is full (${MAX_SAVED_SECTIONS}). Delete one first.`,409);
  const row=await (prisma as any).savedSection.create({data:{
   storeId:ctx!.store.id,
   name:String(body?.name||section.title||'My section').slice(0,80),
   section:JSON.stringify(section)}});
  return NextResponse.json({ok:true,savedSection:{id:row.id,name:row.name,
   section,createdAt:new Date(row.createdAt).toISOString()}});
 }catch(e){return themeError(e);}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
