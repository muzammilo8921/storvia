import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {requireOwner,logActivity} from '@/lib/auth';
import {slugify} from '@/lib/utils';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
// Owner blog manager: platform posts shown on public /blog.
const Input=z.object({
 id:z.string().optional(),
 title:z.string().trim().min(3).max(160),
 slug:z.string().trim().max(80).optional().default(''),
 excerpt:z.string().trim().max(400).default(''),
 body:z.string().max(60000).default(''),
 image:z.string().trim().max(600).default(''),
 tags:z.string().trim().max(200).default(''),
 published:z.boolean().default(false),
});
async function GETHandler(){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const posts=await (prisma as any).platformPost.findMany({orderBy:{updatedAt:'desc'}});
 return NextResponse.json({posts});
}
async function POSTHandler(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const body=await readJsonCapped(req,1048576);
 const {assertOwnerFresh}=await import('@/lib/owner-admin');
 const stale=await assertOwnerFresh(owner);
 if(stale)return NextResponse.json({error:stale.error},{status:stale.status});
 if(body?.action==='delete'){
  await (prisma as any).platformPost.delete({where:{id:String(body.id||'')}}).catch(()=>null);
  await logActivity(owner.email,'blog.delete',String(body.id||''));
  return NextResponse.json({ok:true,message:'Post deleted.'});
 }
 const p=Input.safeParse(body);
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Invalid post.'},{status:400});
 const d=p.data;
 let slug=slugify(d.slug||d.title);
 const clash=await (prisma as any).platformPost.findUnique({where:{slug}});
 if(clash&&clash.id!==d.id)slug=`${slug}-${Math.random().toString(36).slice(2,6)}`;
 const data={title:d.title,slug,excerpt:d.excerpt,body:d.body,image:d.image,tags:d.tags,published:d.published};
 const post=d.id
  ?await (prisma as any).platformPost.update({where:{id:d.id},data})
  :await (prisma as any).platformPost.create({data});
 await logActivity(owner.email,d.id?'blog.update':'blog.create',post.slug);
 return NextResponse.json({ok:true,message:d.published?'Published ✓':'Saved as draft.',post});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
