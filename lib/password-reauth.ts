import {NextResponse} from 'next/server';
import {hashPassword,verifyPassword} from '@/lib/password';
import {sharedRateLimited} from './auth-guard';

/**
 * Password reauth for sensitive mutations a hijacked session alone
 * must not perform (theme publish/delete, store delete, …). The
 * password is the signed-in actor's own. Fail closed: missing /
 * oversized password or a user row without a hash is denied, and
 * guessing is capped durably per actor (20/hour per bucket).
 * Returns a ready error response, or null when reauth passes.
 * dec31-next121: extracted from lib/theme-reauth so the seller
 * store-delete route shares the exact same gate.
 */
export async function passwordReauthError(
 req:Request,user:any,password:unknown,bucket='password-reauth'):Promise<NextResponse|null>{
 if(typeof password!=='string'||!password||password.length>200)
  return NextResponse.json(
   {error:'Enter your password to confirm.',code:'reauth_required'},
   {status:401});
 if(await sharedRateLimited(req,bucket,String(user?.id||user?.email||''),20,3600_000))
  return NextResponse.json(
   {error:'Too many attempts. Try again later.'},{status:429});
 const ok=!!user?.passwordHash
  &&await verifyPassword(password,user.passwordHash).catch(()=>false);
 return ok?null:NextResponse.json(
  {error:'Enter your password to confirm.',code:'reauth_required'},
  {status:401});
}
