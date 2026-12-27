import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {themeCtx,themeError} from '@/lib/theme-drafts-http';
import {publishTheme,normalizeThemePayload,serializeTheme} from '@/lib/theme-drafts';
import {defaultTheme} from '@/lib/utils';
import {jsonRoute} from '@/lib/api-error';
import {themeReauthError} from '@/lib/theme-reauth';

/** Explicit, atomic publish. Optional {payload, baseVersion} saves the
 *  editor's current document and publishes it in the same transaction. */
async function POSTHandler(req:Request,
 {params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;
 const {ctx,error}=await themeCtx(slug,true,req);
 if(error)return error;
 if(await sharedRateLimited(null,'theme-publish',ctx!.store.id,30,3600_000))
  return NextResponse.json({error:'Too many publishes. Try again in a while.'},{status:429});
 try{
  const body=(await readJsonCapped(req,1048576))??{};
  // Publish = activate: sensitive, password reauth (own password).
  const denied=await themeReauthError(req,ctx!.user,body?.password);
  if(denied)return denied;
  const payload=body?.payload
   ?normalizeThemePayload(body.payload,defaultTheme):undefined;
  const row=await publishTheme(ctx!.store,ctx!.user.email,id,payload,
   typeof body?.baseVersion==='number'?body.baseVersion:undefined);
  await logActivity(ctx!.user.email,'theme.publish',`${slug}: ${row.name} v${row.version}`);
  return NextResponse.json({ok:true,theme:serializeTheme(row,true),
   previousKeptAsDraft:(row as any).previousKeptAsDraft!==false});
 }catch(e){return themeError(e);}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
