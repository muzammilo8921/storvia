import {NextResponse} from 'next/server';
import {logEvent} from '@/lib/observability'; // dec31-next143
import {readJsonCapped} from '@/lib/capped-body';
import {assertStoreWritable} from '@/lib/tenant';
import {z} from 'zod';
import {requireStore,logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {prisma} from '@/lib/prisma';
import {MAIL_PRESETS,getStoreMail,saveStoreMail,sendViaStoreMail,storeMailError} from '@/lib/store-mail';
import {jsonRoute} from '@/lib/api-error';
export const dynamic='force-dynamic';
async function ctx(slug:string,admin=false){const c=await requireStore(slug);if(!c)return null;if(admin&&!['owner','admin'].includes(c.role))return null;return c}
async function GETHandler(_:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const c=await ctx(slug,true);if(!c)return NextResponse.json({error:'Owner/admin only'},{status:403});
 return NextResponse.json({connection:await getStoreMail(c.store.id),presets:MAIL_PRESETS});
}
const Body=z.object({provider:z.string().max(30),host:z.string().max(200).optional(),port:z.number().int().optional(),
 username:z.string().email(),fromEmail:z.string().email().optional(),fromName:z.string().max(80).optional(),
 replyTo:z.string().email().or(z.literal('')).optional(),appPassword:z.string().max(200).optional(),
 alerts:z.record(z.string(),z.boolean()).optional()});
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const c=await ctx(slug,true);if(!c)return NextResponse.json({error:'Owner/admin only'},{status:403});const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 const raw=await readJsonCapped(req,1048576);
 if(raw?.action==='test'){
   // dec31-next117: verified inbox only (unverified given email at
   // WhatsApp signup must not receive test mail — see email-templates).
   if(!(c.user as any).emailVerifiedAt)return NextResponse.json({error:'Test email ke liye pehle apna email verify karein.'},{status:400});
   if(await sharedRateLimited(null,'mail-test',c.store.id,5,3600_000))return NextResponse.json({error:'Too many test emails'},{status:429});
   try{const r=await sendViaStoreMail(c.store.id,c.user.email,`Test email from ${c.store.name}`,
     `<div style="font-family:sans-serif;padding:24px"><h2>${String(c.store.name).replace(/&/g,'&amp;').replace(/</g,'&lt;')}</h2><p>Your store mail is connected and working.</p></div>`,
     'Your store mail is connected and working.',undefined,{force:true});
     if(!r)return NextResponse.json({error:'Connect your mail first'},{status:400});
     await logActivity(c.user.email,'email_connection.test',slug);
     return NextResponse.json({ok:true,to:c.user.email});
   }catch(e:any){return NextResponse.json({error:'Test failed. '+storeMailError(e)},{status:400})}
 }
 const p=Body.safeParse(raw);if(!p.success)return NextResponse.json({error:'Invalid input'},{status:400});
 try{const connection=await saveStoreMail(c.store.id,p.data);
   await logActivity(c.user.email,'email_connection.saved',slug);
   return NextResponse.json({ok:true,connection});
 }catch(e:any){logEvent('error','email_connection.save_failed',{message:e instanceof Error?e.message:String(e)});return NextResponse.json({error:'Could not save. Check the email settings and try again.'},{status:400})}
}
async function DELETEHandler(_:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const c=await ctx(slug,true);if(!c)return NextResponse.json({error:'Owner/admin only'},{status:403});const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 await (prisma as any).storeEmailConnection.deleteMany({where:{storeId:c.store.id}});
 await logActivity(c.user.email,'email_connection.removed',slug);
 return NextResponse.json({ok:true});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
export const DELETE=jsonRoute(DELETEHandler);
