import type {NextResponse} from 'next/server';
import {passwordReauthError} from './password-reauth';

/**
 * Password reauth for sensitive theme mutations (publish/activate,
 * draft delete, owner catalog activate/delete/reset/toggle/update).
 * A hijacked session alone cannot change what a storefront shows or
 * the platform catalog. The password is the signed-in actor's own —
 * added platform owners reauth with their own password, exactly like
 * owner settings; this never restricts themes to the primary owner.
 * Returns a ready error response, or null when reauth passes.
 * dec31-next121: delegates to the shared lib/password-reauth gate
 * (same 'theme-reauth' rate bucket as before).
 */
export async function themeReauthError(
 req:Request,user:any,password:unknown):Promise<NextResponse|null>{
 return passwordReauthError(req,user,password,'theme-reauth');
}
