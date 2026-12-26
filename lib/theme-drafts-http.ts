import {NextResponse} from 'next/server';
import {requireStore} from './auth';
import {isOwnerAdmin,requireWritableStore} from './tenant';
import {sameOriginOk} from './auth-guard';
import {ThemeDraftError} from './theme-drafts';

/** Shared guard for theme-draft APIs: owner/admin only (staff 403, as the
 *  old theme save), paused-plan stores read-only for writes. */
export async function themeCtx(slug:string,write:boolean,req?:Request){
 // Defense in depth: middleware blocks cross-site writes, but a matcher
 // change must not silently drop CSRF cover from theme publish/delete.
 if(req&&!['GET','HEAD','OPTIONS'].includes(req.method)&&!sameOriginOk(req))
  return{error:NextResponse.json({error:'Cross-site request blocked.'},{status:403})};
 const ctx=await requireStore(slug);
 if(!ctx||!isOwnerAdmin(ctx.role))
  return{error:NextResponse.json({error:'Owner/admin only.'},{status:403})};
 if(write){
  const w=requireWritableStore(ctx.store as any);
  if(!w.ok)return{error:NextResponse.json({error:w.error,code:w.code},{status:w.status})};
 }
 return{ctx};
}
export function themeError(e:any){
 if(e instanceof ThemeDraftError)
  return NextResponse.json({error:e.message},{status:e.status});
 if(/does not exist|relation|table/i.test(String(e?.message||'')))
  return NextResponse.json(
   {error:'Theme drafts are not set up on the server yet. Try again after the next deploy.'},
   {status:503});
 return NextResponse.json({error:'Could not save the theme. Try again.'},{status:400});
}
