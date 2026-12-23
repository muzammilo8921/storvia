import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireStore,logActivity} from '@/lib/auth';
import {isOwnerAdmin,assertStoreWritable} from '@/lib/tenant';
import {validateRedirectForStore} from '@/lib/redirects';
export async function PATCH(req:Request,{params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const writable=assertStoreWritable(ctx.store as any);
 if(!writable.ok)return NextResponse.json({error:writable.error},{status:writable.status});
 const existing=await prisma.urlRedirect.findFirst({where:{id,storeId:ctx.store.id}});
 if(!existing)return NextResponse.json({error:'Not found'},{status:404});
 const body=await req.json().catch(()=>({}));
 const v=await validateRedirectForStore(ctx.store.id,
  body.fromPath??existing.fromPath,body.toPath??existing.toPath,
  body.statusCode??existing.statusCode,slug,id);
 if(!v.ok)return NextResponse.json({error:v.error},{status:400});
 try{
  const data=await prisma.urlRedirect.update({where:{id},
   data:{fromPath:v.fromPath,toPath:v.toPath,statusCode:v.statusCode}});
  await logActivity(ctx.user.email,'redirects.update',`${slug} ${v.fromPath} -> ${v.toPath} ${v.statusCode}`);
  return NextResponse.json({ok:true,data});
 }catch{return NextResponse.json({error:'A redirect for that old address already exists.'},{status:400})}
}
export async function DELETE(_req:Request,{params}:{params:Promise<{slug:string;id:string}>}){
 const {slug,id}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!isOwnerAdmin(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const writable=assertStoreWritable(ctx.store as any);
 if(!writable.ok)return NextResponse.json({error:writable.error},{status:writable.status});
 const r=await prisma.urlRedirect.deleteMany({where:{id,storeId:ctx.store.id}});
 if(!r.count)return NextResponse.json({error:'Not found'},{status:404});
 await logActivity(ctx.user.email,'redirects.delete',`${slug} ${id}`);
 return NextResponse.json({ok:true});
}
