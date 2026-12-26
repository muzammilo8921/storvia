import {NextResponse} from 'next/server';import {getUser} from '@/lib/auth';
import {isOwnerUserLike} from '@/lib/owner-role';
import {jsonRoute} from '@/lib/api-error';
// 401 when there is no valid session (incl. a JWT replayed after logout
// revocation); user:null kept in the body for existing callers.
async function GETHandler(){
 const u=await getUser();
 if(!u)return NextResponse.json({user:null,error:'Unauthorized'},{status:401,headers:{'cache-control':'private, no-store'}});
 return NextResponse.json({user:{id:u.id,email:u.email,name:u.name,role:(u as any).role,isOwner:isOwnerUserLike(u as any)}},{headers:{'cache-control':'private, no-store'}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
