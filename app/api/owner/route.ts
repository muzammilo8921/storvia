import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {requireOwner,logActivity} from '@/lib/auth';
import {sendMail} from '@/lib/mailer';import {escapeHtml} from '@/lib/utils';
import {normalizeMeta,serializeBody,parseAnnouncement} from '@/lib/announcements';
import {normalizePlanName,ensureDefaultPlans} from '@/lib/plans';import {isPlatformOwner} from '@/lib/suspension';import {isOwnerEmail} from '@/lib/owner-role';
const S=z.object({action:z.string().max(60),id:z.string().max(100).optional().default(''),
 name:z.string().max(120).optional().default(''),body:z.string().max(5000).optional().default(''),
 price:z.coerce.number().min(0).max(10000000).optional().default(0),productLimit:z.coerce.number().int().min(0).max(1000000).optional().default(50),
 features:z.string().max(1000).optional().default(''),plan:z.string().max(60).optional().default(''),
 key:z.string().max(80).optional().default(''),value:z.string().max(1000).optional().default(''),
 subject:z.string().max(200).optional().default(''),
 level:z.enum(['info','success','warning','critical']).optional().default('info'),
 audience:z.enum(['all','sellers','owner']).optional().default('all'),
 linkUrl:z.string().max(500).optional().default(''),linkLabel:z.string().max(60).optional().default(''),
 pinned:z.boolean().optional().default(false),
 startsAt:z.string().max(40).optional().default(''),expiresAt:z.string().max(40).optional().default('')});
export async function POST(req:Request){
 const owner=await requireOwner();
 if(!owner)return NextResponse.json({error:'Owner only.'},{status:403});
 const p=S.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:'Invalid input.'},{status:400});
 const d=p.data;const actor=owner.email;
 try{
  switch(d.action){
   case 'user.suspend':case 'user.activate':{
     if(!d.id)return NextResponse.json({error:'User id required.'},{status:400});
     const target=await prisma.user.findUnique({where:{id:d.id}});
     if(!target)return NextResponse.json({error:'User not found.'},{status:404});
     if(d.action==='user.suspend'&&(d.id===owner.id||isPlatformOwner(target as any)))
       return NextResponse.json({error:'The platform owner cannot be suspended.'},{status:400});
     const status=d.action==='user.suspend'?'suspended':'active';
     const updated=await prisma.user.update({where:{id:d.id},data:status==='suspended'?{status,tokenVersion:{increment:1}} as any:{status} as any});
     if(status==='suspended')await prisma.otpCode.updateMany({where:{email:target.email,usedAt:null},data:{usedAt:new Date()}});
     await logActivity(actor,d.action,`${target.email} -> ${status}`);
     return NextResponse.json({ok:true,user:{id:updated.id,email:updated.email,status:(updated as any).status}});}
   case 'user.makeOwner':{const t=await prisma.user.findUnique({where:{id:d.id}});if(!t)return NextResponse.json({error:'User not found.'},{status:404});
     await prisma.user.update({where:{id:d.id},data:{role:'OWNER'} as any});await logActivity(actor,d.action,t.email);break}
   case 'user.removeOwner':{if(d.id===owner.id)return NextResponse.json({error:'Cannot remove yourself.'},{status:400});
     const t=await prisma.user.findUnique({where:{id:d.id}});if(!t)return NextResponse.json({error:'User not found.'},{status:404});
     if(isOwnerEmail(t.email))return NextResponse.json({error:'muzammilhussain7143@gmail.com is the platform owner and cannot be demoted.'},{status:400});
     await prisma.user.update({where:{id:d.id},data:{role:'USER'} as any});await logActivity(actor,d.action,t.email);break}
   case 'store.suspend':await prisma.store.update({where:{id:d.id},data:{status:'suspended'} as any});break;
   case 'store.activate':await prisma.store.update({where:{id:d.id},data:{status:'active'} as any});break;
   case 'store.delete':await prisma.store.delete({where:{id:d.id}});break;
   case 'store.plan':{const name=normalizePlanName(d.plan)||'free';await ensureDefaultPlans();
     const pl=await prisma.plan.findUnique({where:{name}});
     if(!pl||!pl.active)return NextResponse.json({error:`Plan "${name}" does not exist or is inactive.`},{status:400});
     await prisma.store.update({where:{id:d.id},data:{plan:name} as any});break}
   case 'plan.create':{const name=normalizePlanName(d.name);
     if(!name)return NextResponse.json({error:'Plan name is required (letters/numbers).'},{status:400});
     if(await prisma.plan.findUnique({where:{name}}))return NextResponse.json({error:`Plan "${name}" already exists — edit it below.`},{status:409});
     await prisma.plan.create({data:{name,price:d.price,productLimit:d.productLimit,features:d.features.trim()}});break}
   case 'plan.update':{const name=normalizePlanName(d.name);
     if(!d.id||!name)return NextResponse.json({error:'Plan name is required.'},{status:400});
     const cur=await prisma.plan.findUnique({where:{id:d.id}});
     if(!cur)return NextResponse.json({error:'Plan not found.'},{status:404});
     if(cur.name==='free'&&name!=='free')return NextResponse.json({error:'The free plan cannot be renamed.'},{status:400});
     const clash=name!==cur.name?await prisma.plan.findUnique({where:{name}}):null;
     if(clash)return NextResponse.json({error:`Plan "${name}" already exists.`},{status:409});
     await prisma.$transaction(async tx=>{
       await tx.plan.update({where:{id:d.id},data:{name,price:d.price,productLimit:d.productLimit,features:d.features.trim()}});
       if(name!==cur.name)await tx.store.updateMany({where:{plan:cur.name} as any,data:{plan:name} as any});
     });break}
   case 'plan.toggle':{const pl=await prisma.plan.findUnique({where:{id:d.id}});if(!pl)return NextResponse.json({error:'Plan not found.'},{status:404});
     if(pl.name==='free'&&pl.active)return NextResponse.json({error:'The free plan must stay active.'},{status:400});
     await prisma.plan.update({where:{id:d.id},data:{active:!pl.active}});break}
   case 'plan.delete':{const pl=await prisma.plan.findUnique({where:{id:d.id}});
     if(!pl)return NextResponse.json({error:'Plan not found.'},{status:404});
     if(pl.name==='free')return NextResponse.json({error:'The free plan cannot be deleted.'},{status:400});
     await ensureDefaultPlans();
     await prisma.$transaction(async tx=>{
       await tx.store.updateMany({where:{plan:pl.name} as any,data:{plan:'free'} as any});
       await tx.plan.delete({where:{id:d.id}});
     });break}
   case 'announcement.create':
   case 'announcement.update':{
     const title=d.name.trim();if(!title)return NextResponse.json({error:'Announcement title is required.'},{status:400});
     const meta=normalizeMeta(d);
     if(meta.startsAt&&meta.expiresAt&&meta.expiresAt<=meta.startsAt)return NextResponse.json({error:'Expiry must be after the start time.'},{status:400});
     if(d.linkUrl.trim()&&!meta.linkUrl)return NextResponse.json({error:'Button link must be an internal /path or an https:// URL.'},{status:400});
     const data={title,body:serializeBody(d.body,meta)};
     if(d.action==='announcement.create')await prisma.announcement.create({data});
     else{const ex=await prisma.announcement.findUnique({where:{id:d.id}});if(!ex)return NextResponse.json({error:'Announcement not found.'},{status:404});
       await prisma.announcement.update({where:{id:d.id},data});}
     break}
   case 'announcement.toggle':{const a=await prisma.announcement.findUnique({where:{id:d.id}});if(!a)return NextResponse.json({error:'Announcement not found.'},{status:404});await prisma.announcement.update({where:{id:d.id},data:{active:!a.active}});break}
   case 'announcement.delete':{const a=await prisma.announcement.findUnique({where:{id:d.id}});if(!a)return NextResponse.json({error:'Announcement not found.'},{status:404});await prisma.announcement.delete({where:{id:d.id}});break}
   case 'announcement.email':{
     const row=await prisma.announcement.findUnique({where:{id:d.id}});
     if(!row)return NextResponse.json({error:'Announcement not found.'},{status:404});
     const a=parseAnnouncement(row);
     const users=await prisma.user.findMany({where:{status:'active',emailVerifiedAt:{not:null}},select:{email:true}});
     const html=`<div style="font-family:sans-serif"><h2>${escapeHtml(a.title)}</h2><p>${escapeHtml(a.body).replace(/\n/g,'<br>')}</p>${a.linkUrl?`<p>${escapeHtml(a.linkUrl)}</p>`:''}<p style="color:#6b7280">— Storvia</p></div>`;
     let sent=0;for(const u of users){await sendMail(u.email,a.title,html,`${a.title}\n\n${a.body}`).catch(()=>{});sent++}
     await logActivity(actor,d.action,`id=${a.id} sent=${sent}`);
     return NextResponse.json({ok:true,sent});
   }
   case 'setting.save':await prisma.platformSetting.upsert({where:{key:d.key},update:{value:d.value},create:{key:d.key,value:d.value}});break;
   case 'newsletter.send':{
     const subs=await prisma.subscriber.findMany({where:{storeId:null,status:'subscribed'}});
     const html=`<div style="font-family:sans-serif">${escapeHtml(d.body).replace(/\n/g,'<br>')}</div>`;
     let sent=0;for(const s of subs){await sendMail(s.email,d.subject||'Storvia news',html,d.body).catch(()=>{});sent++}
     await logActivity(actor,d.action,`sent=${sent}`);
     return NextResponse.json({ok:true,sent});
   }
   case 'subscriber.delete':await prisma.subscriber.delete({where:{id:d.id}});break;
   default:return NextResponse.json({error:'Unknown action.'},{status:400});
  }
 }catch(e:any){return NextResponse.json({error:'Could not complete action.'},{status:400})}
 await logActivity(actor,d.action,d.id||d.name||d.key);
 return NextResponse.json({ok:true});
}
