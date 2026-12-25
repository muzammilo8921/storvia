import {assertStoreWritable} from '@/lib/tenant';
// Taxes + Notifications settings sections. Owner/admin only, allowlisted
// merge into Store.settings (other screens' keys survive).
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireStore,logActivity} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {normalizeTaxSettings,validateTaxSettings} from '@/lib/tax-settings';
import {notificationsFromSettings} from '@/lib/notifications-settings';
import {storeLanguageSettings} from '@/lib/i18n';
import {jsonRoute} from '@/lib/api-error';

async function ctx(slug:string){
  const c=await requireStore(slug);
  if(!c)return{error:NextResponse.json({error:'Not allowed'},{status:403})};
  if(!['owner','admin'].includes(c.role))
    return{error:NextResponse.json({error:'Owner/admin only.'},{status:403})};
  return{c};
}
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
  const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;
  const settings=parseJSON<any>(c!.store.settings,{});
  return NextResponse.json({ok:true,taxes:normalizeTaxSettings(settings),
    notifications:notificationsFromSettings(settings),
    ...storeLanguageSettings(settings)});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
  const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  const body:any=await req.json().catch(()=>null);
  const stored=parseJSON<any>(c!.store.settings,{});
  const settings={...(stored&&typeof stored==='object'&&!Array.isArray(stored)?stored:{})};
  if(body?.section==='taxes'){
    const taxes=normalizeTaxSettings(body.taxes||{});
    const invalid=validateTaxSettings(taxes);
    if(invalid)return NextResponse.json({error:invalid},{status:400});
    Object.assign(settings,taxes);
  }else if(body?.section==='notifications'){
    const n=body.notifications||{};
    const sellerEmail=String(n.sellerEmail||'').trim().slice(0,200).toLowerCase();
    if(sellerEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sellerEmail))
      return NextResponse.json({error:'Enter a valid email.'},{status:400});
    if(n.newOrderSeller&&!sellerEmail)
      return NextResponse.json({error:'Add the email for new-order alerts.'},{status:400});
    settings.notifications={orderConfirmation:n.orderConfirmation!==false,
      newOrderSeller:n.newOrderSeller===true,sellerEmail};
  }else if(body?.section==='languages'){
    // Allowlisted: only en/ur, at least one, default must be published.
    const langs=storeLanguageSettings({languages:body.languages,defaultLanguage:body.defaultLanguage});
    if(!Array.isArray(body.languages)||!body.languages.length)
      return NextResponse.json({error:'Keep at least one language on.'},{status:400});
    settings.languages=langs.languages;
    settings.defaultLanguage=langs.defaultLanguage;
  }else return NextResponse.json({error:'Unknown section.'},{status:400});
  await prisma.store.update({where:{id:c!.store.id},data:{settings:JSON.stringify(settings)}});
  await logActivity(c!.user.email,'store.settings-section',`${slug} ${body.section}`,c!.store.id);
  return NextResponse.json({ok:true,taxes:normalizeTaxSettings(settings),
    notifications:notificationsFromSettings(settings),
    ...storeLanguageSettings(settings)});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
