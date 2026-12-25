import {NextResponse} from 'next/server';
import {getUser} from '@/lib/auth';
import {getMyStores,filterMyStores,summarizeMyStores} from '@/lib/my-stores';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
/** GET /api/my-stores?q=&role=owner|staff&status=&plan=&sort=recent|name|revenue|orders|products|pending|oldest */
async function GETHandler(req:Request){
 const user=await getUser();if(!user)return NextResponse.json({error:'Login required'},{status:401});
 const p=new URL(req.url).searchParams;
 const all=await getMyStores(user);
 const stores=filterMyStores(all,{q:p.get('q')||'',role:p.get('role')||'',status:p.get('status')||'',plan:p.get('plan')||'',sort:p.get('sort')||'recent'});
 return NextResponse.json({stores,summary:summarizeMyStores(all),total:all.length,shown:stores.length});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
