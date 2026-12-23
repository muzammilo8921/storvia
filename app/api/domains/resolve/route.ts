import {NextResponse} from 'next/server';
import {slugForHost} from '@/lib/store-domains';
export const runtime='nodejs';
export const dynamic='force-dynamic';
// Middleware-only host -> store resolution. Returns a slug ONLY for a
// DNS-verified custom domain or <slug>.<platform domain>; the mapping is
// public by nature (the domain itself points here), no store data leaks.
export async function GET(req:Request){
 const host=(new URL(req.url).searchParams.get('host')||'').slice(0,253);
 if(!host||!/^[a-z0-9.-]+$/i.test(host))return NextResponse.json({slug:null});
 const slug=await slugForHost(host).catch(()=>null);
 return NextResponse.json({slug},{headers:{'Cache-Control':'public, max-age=60, stale-while-revalidate=300'}});
}
