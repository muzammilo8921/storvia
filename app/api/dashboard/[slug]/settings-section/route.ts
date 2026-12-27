import {assertStoreWritable} from '@/lib/tenant';
import {readJsonCapped} from '@/lib/capped-body';
// Taxes + Notifications + Payments (COD/bank) sections. Owner/admin only, allowlisted
// merge into Store.settings (other screens' keys survive).
import {NextResponse} from 'next/server';
import {requireStore,logActivity} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {normalizeTaxSettings,validateTaxSettings} from '@/lib/tax-settings';
import {notificationsFromSettings} from '@/lib/notifications-settings';
import {storeLanguageSettings} from '@/lib/i18n';
import {jsonRoute} from '@/lib/api-error';
import {updateStoreSettingsCas,presentPatch} from '@/lib/store-settings-cas';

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
  const body:any=await readJsonCapped(req,2097152);
  if(!body||typeof body!=='object')return NextResponse.json({error:'Invalid input'},{status:400});
  // Presence only, CAS write: each section merges just the keys sent
  // over the fresh stored blob. Normalizing the request alone filled
  // omitted tax/notification fields with defaults and wiped the rest,
  // and the unconditional write clobbered concurrent saves.
  const r=await updateStoreSettingsCas(c!.store.id,({settings:stored})=>{
    const settings={...stored};
    if(body.section==='taxes'){
      const patch=presentPatch(body.taxes,
        ['taxPercent','taxEnabled','taxLabel','taxInclusive','taxOnShipping','taxId','taxRegionRates']);
      const taxes=normalizeTaxSettings({...stored,...patch});
      const invalid=validateTaxSettings(taxes);
      if(invalid)return{error:invalid};
      Object.assign(settings,taxes);
    }else if(body.section==='payments'){
      // COD + bank transfer live ONLY in Settings -> Payments now.
      const patch=presentPatch(body.payments,
        ['codEnabled','codFee','codMinOrder','codMaxOrder','codInstructions',
         'bankTransferEnabled','bankDetails']);
      const num=(v:any)=>Math.max(0,Number(v)||0);
      if('codFee' in patch)patch.codFee=num(patch.codFee);
      if('codMinOrder' in patch)patch.codMinOrder=num(patch.codMinOrder);
      if('codMaxOrder' in patch)patch.codMaxOrder=num(patch.codMaxOrder);
      if('codEnabled' in patch)patch.codEnabled=!!patch.codEnabled;
      if('bankTransferEnabled' in patch)patch.bankTransferEnabled=!!patch.bankTransferEnabled;
      if('codInstructions' in patch)patch.codInstructions=String(patch.codInstructions||'').slice(0,1000);
      if('bankDetails' in patch)patch.bankDetails=String(patch.bankDetails||'').slice(0,2000);
      const merged={...stored,...patch};
      if(Number(merged.codMinOrder)>0&&Number(merged.codMaxOrder)>0&&
         Number(merged.codMinOrder)>Number(merged.codMaxOrder))
        return{error:'COD minimum order cannot be higher than the COD maximum order.'};
      Object.assign(settings,patch);
    }else if(body.section==='notifications'){
      const patch=presentPatch(body.notifications,
        ['orderConfirmation','newOrderSeller','sellerEmail']);
      const prev=notificationsFromSettings(stored);
      const merged={...prev,...patch};
      const sellerEmail=String(merged.sellerEmail||'').trim().slice(0,200).toLowerCase();
      if(sellerEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sellerEmail))
        return{error:'Enter a valid email.'};
      if(merged.newOrderSeller===true&&!sellerEmail)
        return{error:'Add the email for new-order alerts.'};
      settings.notifications={
        orderConfirmation:merged.orderConfirmation!==false,
        newOrderSeller:merged.newOrderSeller===true,sellerEmail};
    }else if(body.section==='languages'){
      // Allowlisted: only en/ur, at least one, default must be published.
      // Presence: omitted languages/defaultLanguage keep the stored pair.
      if('languages' in body&&(!Array.isArray(body.languages)||!body.languages.length))
        return{error:'Keep at least one language on.'};
      const prev=storeLanguageSettings(stored);
      const langs=storeLanguageSettings({
        languages:'languages' in body?body.languages:prev.languages,
        defaultLanguage:'defaultLanguage' in body?body.defaultLanguage:prev.defaultLanguage});
      settings.languages=langs.languages;
      settings.defaultLanguage=langs.defaultLanguage;
    }else return{error:'Unknown section.'};
    return{settings,value:settings};
  });
  if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
  const settings=r.value!;
  await logActivity(c!.user.email,'store.settings-section',`${slug} ${body.section}`,c!.store.id);
  return NextResponse.json({ok:true,taxes:normalizeTaxSettings(settings),
    notifications:notificationsFromSettings(settings),
    ...storeLanguageSettings(settings)});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
