import {NextResponse} from 'next/server';import {clearSession,revokeCurrentSession} from '@/lib/auth';
import {sameOriginOk} from '@/lib/auth-guard';
import {jsonRoute} from '@/lib/api-error';
// Same-origin only: a cross-site POST must not log the user out (CSRF).
// Revocation is server-side: tokenVersion is bumped so replaying the
// old JWT after logout is rejected (401), not just cookie-cleared.
// If the bump fails the cookie is KEPT and 503 returned, so the user
// can retry — never claim a logout that did not actually revoke.
async function POSTHandler(req:Request){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 try{await revokeCurrentSession();}
 catch(e){
  console.error('[auth/logout] revocation failed:',e instanceof Error?e.message:e);
  return NextResponse.json({error:'Logout could not be completed. Please try again.'},{status:503});
 }
 await clearSession();return NextResponse.json({ok:true});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
