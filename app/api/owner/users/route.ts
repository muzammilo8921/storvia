import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireOwner} from '@/lib/auth';
import {parseOwnerUserFilters,ownerUserWhere,ownerUsersCsv} from '@/lib/owner-users';
import {csvDownloadResponse} from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';

// GET /api/owner/users?q=&role=&status=&verified=[&format=csv] (owner only)
// Same filters as /owner/users; CSV exports the whole filtered set
// (max 5000 rows, like owner orders), not just the visible page.
async function GETHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const sp=new URL(req.url).searchParams;
 const where=ownerUserWhere(parseOwnerUserFilters(k=>sp.get(k)));
 const users=await prisma.user.findMany({where,orderBy:{createdAt:'desc'},take:5000,
  select:{id:true,name:true,email:true,role:true,status:true,emailVerifiedAt:true,createdAt:true,
   stores:{select:{name:true,slug:true,plan:true,status:true},orderBy:{createdAt:'asc'}}}});
 if(sp.get('format')==='csv')
  return csvDownloadResponse(ownerUsersCsv(users), `storvia-users-${new Date().toISOString().slice(0,10)}.csv`);
 return NextResponse.json({count:users.length,users:users.map(u=>({
  id:u.id,name:u.name,email:u.email,role:u.role,status:u.status,
  emailVerified:!!u.emailVerifiedAt,createdAt:u.createdAt,stores:u.stores}))},
  {headers:{'Cache-Control':'no-store'}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
