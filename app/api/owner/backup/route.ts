import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireOwner,logActivity} from '@/lib/auth';
import {buildBackup} from '@/lib/backup-manifest';
import {jsonRoute} from '@/lib/api-error';
import {sharedRateLimited} from '@/lib/auth-guard';
import {passwordReauthError} from '@/lib/password-reauth';
import {readJsonCapped} from '@/lib/capped-body';
import {logEvent} from '@/lib/observability';
export const dynamic='force-dynamic';

/**
 * Owner platform backup export (next142 audit32 RELIABLE).
 * Seller per-store export already existed (export-all); the platform
 * owner had no whole-platform export. POST {password} only — GET
 * refuses, same as export-all — owner session + password reauth +
 * durable rate limit + audit log. Secrets are stripped by
 * buildBackup/stripSecrets and passwordHash/tokenVersion are never
 * selected. Row caps are detected (cap+1) and reported in the
 * X-Backup-Truncated header + manifest warnings, never silent.
 * This is a manual export, NOT automated backup: scheduling guidance
 * (provider PITR / cron download) is in docs/production-ops.md.
 */
const CAPS:Record<string,number>={users:10000,stores:10000,orders:10000,products:10000,customers:10000,plans:100};

async function GETHandler(){
 return NextResponse.json({error:'Enter your password to confirm.',code:'reauth_required'},{status:401});
}
async function POSTHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const body=await readJsonCapped(req,16384);
 const denied=await passwordReauthError(req,owner,body?.password,'owner-backup-reauth');
 if(denied)return denied;
 if(await sharedRateLimited(null,'owner-backup',String((owner as any).id||''),5,3600_000))
  return NextResponse.json({error:'Too many backups. Try again in a while.'},{status:429});
 const capped=async(name:string,rows:Promise<any[]>)=>{
  const all=await rows;return{rows:all.slice(0,CAPS[name]),truncated:all.length>CAPS[name]};};
 const [users,stores,orders,products,customers,plans]=await Promise.all([
  capped('users',prisma.user.findMany({orderBy:{createdAt:'asc'},take:CAPS.users+1,
   select:{id:true,name:true,email:true,role:true,status:true,emailVerifiedAt:true,createdAt:true} as any})),
  capped('stores',prisma.store.findMany({orderBy:{createdAt:'asc'},take:CAPS.stores+1,
   select:{id:true,ownerId:true,name:true,slug:true,plan:true,status:true,createdAt:true} as any})),
  capped('orders',prisma.order.findMany({orderBy:{createdAt:'desc'},take:CAPS.orders+1,
   select:{id:true,storeId:true,number:true,email:true,status:true,paymentStatus:true,total:true,currency:true,createdAt:true} as any})),
  capped('products',prisma.product.findMany({orderBy:{createdAt:'asc'},take:CAPS.products+1,
   select:{id:true,storeId:true,title:true,slug:true,price:true,stock:true,status:true,createdAt:true} as any})),
  capped('customers',prisma.customer.findMany({orderBy:{createdAt:'asc'},take:CAPS.customers+1,
   select:{id:true,storeId:true,name:true,email:true,createdAt:true} as any})),
  capped('plans',(prisma as any).plan.findMany({take:CAPS.plans+1})),
 ]);
 const sets={users,stores,orders,products,customers,plans};
 const truncated=Object.fromEntries(Object.entries(sets).map(([k,v])=>[k,v.truncated]));
 const backup=buildBackup(
  Object.fromEntries(Object.entries(sets).map(([k,v])=>[k,v.rows])),
  {exportedAt:new Date().toISOString()});
 await logActivity((owner as any).email,'owner.backup',`Platform backup exported (${backup.manifest.totalRecords} records)`)
  .catch((e:any)=>logEvent('error','owner.backup.audit_failed',{code:e?.code||''}));
 logEvent('info','owner.backup.exported',{records:backup.manifest.totalRecords,truncated});
 return new NextResponse(JSON.stringify({...backup,truncated}),{headers:{
  'Content-Type':'application/json',
  'Content-Disposition':`attachment; filename="storvia-backup-${new Date().toISOString().slice(0,10)}.json"`,
  'Cache-Control':'no-store',
  'X-Backup-Truncated':Object.entries(truncated).filter(([,v])=>v).map(([k])=>k).join(',')||'none',
 }});
}
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
