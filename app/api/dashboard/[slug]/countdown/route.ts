import {assertStoreWritable} from '@/lib/tenant';
import {readJsonCapped} from '@/lib/capped-body';
// Agent 60 — Announcement Countdown app settings (dedicated route; does not
// touch the shared [resource] route). Owner/admin only. Merges countdown*
// keys into Store.settings JSON, preserving every other key.
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';import {hasApp} from '@/lib/apps';
import {countdownConfig,validateCountdown} from '@/lib/countdown';
import {jsonRoute} from '@/lib/api-error';
import {updateStoreSettingsCas} from '@/lib/store-settings-cas';
export const dynamic='force-dynamic';
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 return NextResponse.json({ok:true,installed:hasApp(ctx.store as any,'countdown'),
  config:countdownConfig(parseJSON<any>(ctx.store.settings,{}))});
}
const Body=z.object({
 message:z.string().max(160).optional().default(''),
 endsAt:z.string().max(40).optional().default(''),
 expiredText:z.string().max(160).optional().default(''),
 link:z.string().max(500).optional().default(''),
 evergreen:z.boolean().optional().default(false), // dec31-next146 legacy, forced off below
});
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!['owner','admin'].includes(ctx.role))
  return NextResponse.json({error:'Owner/admin only.'},{status:403});
 if(!hasApp(ctx.store as any,'countdown'))
  return NextResponse.json({error:'Install the Announcement Countdown app first.'},{status:400});
 const parsed=Body.safeParse(await readJsonCapped(req,1048576));
 if(!parsed.success)return NextResponse.json({error:'Invalid countdown settings.'},{status:400});
 const d=parsed.data;
 const config={message:d.message.trim(),endsAt:d.endsAt.trim(),
  expiredText:d.expiredText.trim(),link:d.link.trim(),evergreen:false}; // dec31-next146: no invented daily deadline
 const invalid=validateCountdown({...config,
  message:config.message||'x',expiredText:config.expiredText||'x'});
 if(invalid)return NextResponse.json({error:invalid},{status:400});
 const r=await updateStoreSettingsCas(ctx.store.id,({settings:stored})=>{
  const settings={...stored,
   countdownMessage:config.message,countdownEndsAt:config.endsAt,
   countdownExpiredText:config.expiredText,countdownLink:config.link,
   countdownEvergreen:config.evergreen};
  return{settings,value:settings};});
 if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
 return NextResponse.json({ok:true,config:countdownConfig(r.value)});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
