import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {themeCtx,themeError} from '@/lib/theme-drafts-http';
import {ThemeDraftError} from '@/lib/theme-drafts';
import {jsonRoute} from '@/lib/api-error';

async function DELETEHandler(_req:Request,
 {params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;
 const {ctx,error}=await themeCtx(slug,true);
 if(error)return error;
 try{
  const res=await (prisma as any).savedSection.deleteMany(
   {where:{id,storeId:ctx!.store.id}});
  if(!res.count)throw new ThemeDraftError('Saved section not found.',404);
  return NextResponse.json({ok:true});
 }catch(e){return themeError(e);}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const DELETE=jsonRoute(DELETEHandler);
