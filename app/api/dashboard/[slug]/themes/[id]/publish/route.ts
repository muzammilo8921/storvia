import {NextResponse} from 'next/server';
import {logActivity} from '@/lib/auth';
import {themeCtx,themeError} from '@/lib/theme-drafts-http';
import {publishTheme,normalizeThemePayload,serializeTheme} from '@/lib/theme-drafts';
import {defaultTheme} from '@/lib/utils';

/** Explicit, atomic publish. Optional {payload, baseVersion} saves the
 *  editor's current document and publishes it in the same transaction. */
export async function POST(req:Request,
 {params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;
 const {ctx,error}=await themeCtx(slug,true);
 if(error)return error;
 try{
  const body=await req.json().catch(()=>({}));
  const payload=body?.payload
   ?normalizeThemePayload(body.payload,defaultTheme):undefined;
  const row=await publishTheme(ctx!.store,ctx!.user.email,id,payload,
   typeof body?.baseVersion==='number'?body.baseVersion:undefined);
  await logActivity(ctx!.user.email,'theme.publish',`${slug}: ${row.name} v${row.version}`);
  return NextResponse.json({ok:true,theme:serializeTheme(row,true)});
 }catch(e){return themeError(e);}
}
