import {NextResponse} from 'next/server';
import bcrypt from 'bcryptjs';
import {sharedRateLimited} from './auth-guard';

/**
 * Password reauth for sensitive theme mutations (publish/activate,
 * draft delete, owner catalog activate/delete/reset/toggle/update).
 * A hijacked session alone cannot change what a storefront shows or
 * the platform catalog. The password is the signed-in actor's own —
 * added platform owners reauth with their own password, exactly like
 * owner settings; this never restricts themes to the primary owner.
 * Returns a ready error response, or null when reauth passes.
 */
export async function themeReauthError(
 req:Request,user:any,password:unknown):Promise<NextResponse|null>{
 if(typeof password!=='string'||!password||password.length>200)
  return NextResponse.json(
   {error:'Enter your password to confirm.',code:'reauth_required'},
   {status:401});
 if(await sharedRateLimited(req,'theme-reauth',String(user?.id||user?.email||''),20,3600_000))
  return NextResponse.json(
   {error:'Too many attempts. Try again later.'},{status:429});
 const ok=!!user?.passwordHash
  &&await bcrypt.compare(password,user.passwordHash).catch(()=>false);
 return ok?null:NextResponse.json(
  {error:'Enter your password to confirm.',code:'reauth_required'},
  {status:401});
}
