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
import {parseStrictNumber,isOnValue,isOffValue} from '@/lib/validation';
import {passwordReauthError} from '@/lib/password-reauth'; // dec31-next123
import {bankDestinationChanged} from '@/lib/payment-destination-reauth';

// Wrong-type booleans on SAVE: codEnabled:"false" persisted COD ON
// (!!patch), orderConfirmation:"false" persisted mail ON, corrupt
// cod money zeroed (free COD, bounds lifted) — the read paths fail
// closed on corrupt rows, but this writer manufactured them.
const boolOrNull=(v:any)=>isOnValue(v)?true:isOffValue(v)?false:null;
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
  // dec31-next123: changing where bank-transfer money goes (new/changed/
  // cleared details, or switching bank on) needs the actor's password —
  // a hijacked session alone must not divert future transfers. COD-only,
  // unchanged-bank and bank-off saves stay ungated (helper compares vs
  // stored; the UI always resends the whole form).
  let bankReauthed=false;
  if(body.section==='payments'
    &&bankDestinationChanged(parseJSON<any>(c!.store.settings,{}),
      presentPatch(body.payments,['bankTransferEnabled','bankDetails']))){
    const denied=await passwordReauthError(req,c!.user,body.password,'bank-destination-reauth');
    if(denied)return denied;
    bankReauthed=true;
  }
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
      for(const k of ['codFee','codMinOrder','codMaxOrder'])if(k in patch){
        // Strict (next51): codFee:[] persisted free COD, codMaxOrder:[]
        // unbounded — arrays passed the boolean/NaN writer guard.
        const n=parseStrictNumber(patch[k]);
        if(n===null||n<0)
          return{error:'COD amounts must be numbers (0 or more).'};
        patch[k]=Math.max(0,n);}
      for(const k of ['codEnabled','bankTransferEnabled'])if(k in patch){
        const b=boolOrNull(patch[k]);
        if(b===null)return{error:'Payment toggles must be on or off.'};
        patch[k]=b;}
      if('codInstructions' in patch)patch.codInstructions=String(patch.codInstructions||'').slice(0,1000);
      if('bankDetails' in patch)patch.bankDetails=String(patch.bankDetails||'').slice(0,2000);
      // Race: bank destination changed in another tab after the auth-time
      // snapshot said "unchanged" — this write would now divert money
      // without reauth. Refuse; retry carries the password field.
      if(!bankReauthed&&bankDestinationChanged(stored,patch))
        return{error:'Bank details were just changed in another tab. Enter your password and save again.',status:401};
      const merged={...stored,...patch};
      const codMin=parseStrictNumber(merged.codMinOrder)??0;
      const codMax=parseStrictNumber(merged.codMaxOrder)??0;
      if(codMin>0&&codMax>0&&codMin>codMax)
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
      if(boolOrNull(merged.newOrderSeller)===true&&!sellerEmail)
        return{error:'Add the email for new-order alerts.'};
      const oc=merged.orderConfirmation===undefined?true:boolOrNull(merged.orderConfirmation);
      const nos=merged.newOrderSeller===undefined?false:boolOrNull(merged.newOrderSeller);
      if(oc===null||nos===null)return{error:'Notification toggles must be on or off.'};
      settings.notifications={
        orderConfirmation:oc,
        newOrderSeller:nos,sellerEmail};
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
