import {assertStoreWritable} from '@/lib/tenant';
import {readJsonCapped} from '@/lib/capped-body';
// Agent 64 — WhatsApp Chat app settings (dedicated route; does not touch
// the shared [resource] route). Owner/admin only. Merges whatsapp* keys
// (including the number itself) into Store.settings JSON, preserving
// every other key.
import {NextResponse} from 'next/server';import {z} from 'zod';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';import {hasApp} from '@/lib/apps';
import {normalizeWhatsAppNumber,validateWhatsApp,whatsappConfig,whatsappNumberWarning} from '@/lib/whatsapp';
import {jsonRoute} from '@/lib/api-error';
import {updateStoreSettingsCas} from '@/lib/store-settings-cas';
export const dynamic='force-dynamic';
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 return NextResponse.json({ok:true,installed:hasApp(ctx.store as any,'whatsapp'),
  config:whatsappConfig(parseJSON<any>(ctx.store.settings,{}))});
}
const Body=z.object({
 number:z.string().max(30).optional().default(''),
 label:z.string().max(40).optional().default(''),
 greeting:z.string().max(300).optional().default(''),
 message:z.string().max(500).optional().default(''),
 agentName:z.string().max(60).optional().default(''),
 position:z.enum(['right','left']).optional().default('right'),
 showLabel:z.boolean().optional().default(true),
 delaySeconds:z.number().int().min(0).max(30).optional().default(0),
 hideOnCheckout:z.boolean().optional().default(true),
});
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!['owner','admin'].includes(ctx.role))
  return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const __pw=assertStoreWritable(ctx.store as any);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!hasApp(ctx.store as any,'whatsapp'))
  return NextResponse.json({error:'Install the WhatsApp Chat app first.'},{status:400});
 const parsed=Body.safeParse(await readJsonCapped(req,1048576));
 if(!parsed.success)return NextResponse.json({error:'Invalid WhatsApp settings.'},{status:400});
 const d=parsed.data;
 const stored=parseJSON<any>(ctx.store.settings,{});
 const base=(stored&&typeof stored==='object')?stored:{}; // validation only; write re-merges fresh
 // Clearing the number disables the button: whatsappOff stops the phone
 // fallback in whatsappConfig from resurrecting it. A non-empty but invalid
 // number is still an error, never a silent off.
 const rawNumber=d.number.trim();
 const number=rawNumber?normalizeWhatsAppNumber(d.number):'';
 if(rawNumber&&!number)
  return NextResponse.json({error:'Enter a valid WhatsApp number with country code (e.g. 923001234567), or clear it to turn the button off.'},{status:400});
 const patch={whatsapp:number,whatsappOff:!number,
  whatsappLabel:d.label.trim(),whatsappGreeting:d.greeting.trim(),
  whatsappMessage:d.message.trim(),whatsappAgentName:d.agentName.trim(),
  whatsappPosition:d.position,whatsappShowLabel:d.showLabel,
  whatsappDelaySeconds:d.delaySeconds,whatsappHideOnCheckout:d.hideOnCheckout};
 const invalid=number?validateWhatsApp(whatsappConfig({...base,...patch}),d.number):null;
 if(invalid)return NextResponse.json({error:invalid},{status:400});
 const r=await updateStoreSettingsCas(ctx.store.id,({settings:stored})=>{
  const settings={...stored,...patch};return{settings,value:settings};});
 if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
 const settings=r.value;
 await logActivity(ctx.user.email,'store.whatsapp-settings',
  `${slug} ${number?'number-set':'button-off'} position=${d.position}`,ctx.store.id);
 return NextResponse.json({ok:true,config:whatsappConfig(settings),
  warning:number?whatsappNumberWarning(number,String((settings as any).phone||'')):null});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
