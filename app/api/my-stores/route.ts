import {NextResponse} from 'next/server';
import {getUser} from '@/lib/auth';
import {getMyStores,filterMyStores,summarizeMyStores} from '@/lib/my-stores';
export const dynamic='force-dynamic';
/** GET /api/my-stores?q=&role=owner|staff&status=&plan=&sort=recent|name|revenue|orders|products|pending|oldest */
export async function GET(req:Request){
 const user=await getUser();if(!user)return NextResponse.json({error:'Login required'},{status:401});
 const p=new URL(req.url).searchParams;
 const all=await getMyStores(user);
 const stores=filterMyStores(all,{q:p.get('q')||'',role:p.get('role')||'',status:p.get('status')||'',plan:p.get('plan')||'',sort:p.get('sort')||'recent'});
 return NextResponse.json({stores,summary:summarizeMyStores(all),total:all.length,shown:stores.length});
}
