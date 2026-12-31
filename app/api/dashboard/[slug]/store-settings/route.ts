import {assertStoreWritable,requireWritableStore} from '@/lib/tenant';
import {readJsonCapped} from '@/lib/capped-body';
// Agent 27 — Store settings API (dedicated route; does not touch the shared
// [resource] route). Owner/admin only. Merges into Store.settings JSON so keys
// owned by other features survive, syncs currency into theme JSON (the
// storefront reads currency from theme), and supports owner-only store deletion.
import {NextResponse} from 'next/server';
import {z} from 'zod';
import {prisma} from '@/lib/prisma';
import {requireStore,logActivity} from '@/lib/auth';
import {STORE_CATEGORIES,normalizeStoreSettings,parseStoreSettings,validateStoreSettings,redactStoreSettings,scrubSecretSettingsKeys,stripForgeSettingsKeys} from '@/lib/store-settings';
import {jsonRoute} from '@/lib/api-error';
import {updateStoreSettingsCas} from '@/lib/store-settings-cas';
import {mergeSettingsBlob} from '@/lib/tenant';
import {whatsappNumberWarning} from '@/lib/whatsapp';
import {passwordReauthError} from '@/lib/password-reauth'; // dec31-next121
import {isImpersonatingStoreName} from '@/lib/slug-guard'; // dec31-next144

const Body=z.object({
 // No defaults: omitted = keep stored. A partial save must never wipe
 // description/category/name back to ''/'General'.
 name:z.string().trim().min(2).max(80).optional(),
 category:z.enum(STORE_CATEGORIES).optional(),
 description:z.string().max(5000).optional(),
 settings:z.record(z.unknown()),
 clearFields:z.array(z.string().max(60)).max(50).optional(),
});
async function ctx(slug:string){
 const c=await requireStore(slug);
 if(!c)return{error:NextResponse.json({error:'Not allowed'},{status:403})};
 if(!['owner','admin'].includes(c.role))
  return{error:NextResponse.json({error:'Owner/admin only.'},{status:403})};
 return{c};
}
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;
 return NextResponse.json({ok:true,name:c!.store.name,category:c!.store.category,
  description:c!.store.description,slug:c!.store.slug,plan:(c!.store as any).plan,
  status:(c!.store as any).status,settings:redactStoreSettings(parseStoreSettings(c!.store.settings))});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 const p=Body.safeParse(await readJsonCapped(req,2097152));
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Invalid input'},{status:400});
 // dec31-next144: renaming INTO a platform claim is refused (create
 // parity). An unchanged legacy name round-tripping through the form
 // must not trap every settings save — render guards neutralise it
 // until the seller renames to a safe name.
 if(p.data.name!==undefined&&p.data.name!==c!.store.name&&isImpersonatingStoreName(p.data.name))
  return NextResponse.json({error:'Store name cannot claim to be Storvia or an official/security/billing team. Use your own store name.'},{status:400});
 // Presence + nested deep-merge + CAS: only keys actually sent merge
 // over the FRESH stored blob (nested objects like returns/checkout
 // merge field-by-field instead of replacing with a default-filled
 // partial), and the write compare-and-swaps on the previous blob so a
 // concurrent save is re-merged, never clobbered.
 const r=await updateStoreSettingsCas(c!.store.id,({store:fresh,settings:stored})=>{
  // Secret-shaped keys (any depth) are never writable through the
  // general form (dedicated routes own them, encrypted + reauth-gated).
  const incoming=scrubSecretSettingsKeys({...p.data.settings as any});
  delete incoming.metaPixelId;
  // Keys owned by dedicated routes (each with its own validation/reauth)
  // are dropped here: presence-merge keeps the stored value, so the
  // general form round-tripping the whole blob still works, but this
  // endpoint cannot bypass e.g. notifications/checkout/shipping-zone/
  // marketing/loyalty validation or fake Meta verification state.
  for(const k of ['notifications','checkout','shippingZones','pickupLocations',
    'shippingUncovered','shippingHidePaidWhenFree','marketing','emailTemplates',
    'markets','loyalty','metaVerifiedAt','metaConnectedAt','metaPixelName',
    'metaTestEventCode','messaging',
    // WhatsApp button config belongs to the Apps route (installed-app +
    // validateWhatsApp + warning there). The general form only edits the
    // number itself; letting it also write whatsappOff/label/message
    // resurrected a button the seller turned off in Apps (whatsappOff
    // false + phone fallback) with no warning. Presence-merge keeps the
    // stored values, so form round-trips are unaffected.
    'whatsappOff','whatsappLabel','whatsappGreeting','whatsappMessage',
    'whatsappAgentName','whatsappPosition','whatsappShowLabel',
    'whatsappDelaySeconds','whatsappHideOnCheckout',
    // batch64: Payments/Taxes/Shipping/Languages have dedicated tabs
    // (settings-section allowlists + COD min/max validation); the
    // general form strips these client-side, but the server accepted
    // them, so a stale/forged general save could redirect bankDetails
    // or break COD bounds bypassing that validation. Domain keys are
    // already stripped in mergeSettingsBlob; listed for the record.
    'bankDetails','bankTransferEnabled','codEnabled','codFee',
    'codMinOrder','codMaxOrder','codInstructions','taxEnabled',
    'taxPercent','taxLabel','taxInclusive','taxOnShipping','taxId',
    'taxRegionRates','shippingFee','freeShippingOver','languages',
    'defaultLanguage','customDomain','domainStatus','domainVerifiedAt',
    'domainClaimedAt','domainLiveAt','sslStatus','domainDetail',
    'slugHistory'])delete incoming[k];
  // Partial-save guard: blank/null incoming values never wipe stored email,
  // phone, address, pixels, currency, shipping/tax numbers etc. Explicit
  // clearing goes through clearFields:[...] so intent is unambiguous.
  const clear=new Set(p.data.clearFields||[]);
  for(const k of Object.keys(incoming)){
   if(incoming[k]===undefined){delete incoming[k];continue;}
   if((incoming[k]===''||incoming[k]===null)&&stored[k]!==undefined&&stored[k]!==''&&stored[k]!==null&&!clear.has(k))delete incoming[k];
  }
  const merged=mergeSettingsBlob(JSON.stringify(stored),incoming);
  const settings=stripForgeSettingsKeys(normalizeStoreSettings(merged)); // legacy forge keys not re-persisted
  // WhatsApp number set here turns the button back on; explicitly clearing a
  // previously-set number turns it off (whatsappOff beats the phone fallback).
  // An always-empty field leaves the flag untouched.
  if(settings.whatsapp)settings.whatsappOff=false;
  else if(stored.whatsapp)settings.whatsappOff=true;
  const invalid=validateStoreSettings(settings);
  if(invalid)return{error:invalid};
  // Currency lives in settings AND theme; storefront/cart/checkout read theme.currency.
  // Corrupt/non-object theme blob must not read as {}: the extra theme
  // write below would replace the whole theme (preset/colours/hero/
  // menus) with just {currency} and claim success (settings CAS guards
  // the settings blob; this currency sync bypassed the theme guard).
  let themeObj:Record<string,any>={};
  if(String(fresh.theme||'').trim()){
   let theme:any;try{theme=JSON.parse(fresh.theme)}catch{theme=null}
   if(!theme||typeof theme!=='object'||Array.isArray(theme))
    return{error:'Store theme data is corrupted. Contact support before saving.',status:500};
   themeObj=theme;
  }
  return{settings,value:settings,extra:{
   ...(p.data.name!==undefined?{name:p.data.name}:{}),
   ...(p.data.category!==undefined?{category:p.data.category}:{}),
   ...(p.data.description!==undefined?{description:p.data.description}:{}),
   theme:JSON.stringify({...themeObj,currency:settings.currency}),
  }};
 });
 if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
 const settings=r.value!;
 await logActivity(c!.user.email,'store.settings',`${slug} open=${settings.storeOpen} currency=${settings.currency}`,c!.store.id);
 // Same typo warning as the WhatsApp app route: saving the number here
 // must not silently skip the sequential/different-from-phone check.
 // Effective number too: with no WhatsApp number saved, the button
 // falls back to the store phone — a sequential/placeholder phone
 // typed here silently becomes the shoppers' WhatsApp target.
 const effectiveWhatsApp=settings.whatsapp
  ||(settings.whatsappOff?'':String(settings.phone||''));
 return NextResponse.json({ok:true,settings:redactStoreSettings(settings),
  warning:effectiveWhatsApp?whatsappNumberWarning(effectiveWhatsApp,
   settings.whatsapp?String(settings.phone||''):''):null});
}
// Danger zone: only the store owner (not admin/staff, not platform owner via
// another store) may delete, by typing the exact slug AND re-entering their
// password. Cascades in schema. dec31-next121: the slug is public (it is the
// storefront URL), so slug-only confirmation let a hijacked 7-day session
// permanently destroy the store; owner-side store.delete and theme
// publish/delete already required password reauth, this did not.
async function DELETEHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const{slug}=await params;const c=await requireStore(slug);
 if(!c||c.role!=='owner')return NextResponse.json({error:'Only the store owner can delete this store.'},{status:403});
 // Suspended store cannot be deleted by the seller (support/owner path
 // only); plan-paused owners keep the delete escape hatch.
 const w=requireWritableStore(c.store as any,{suspendedOnly:true});if(!w.ok)return NextResponse.json({error:w.error,code:w.code},{status:w.status});
 const body=(await readJsonCapped(req,16384))??{};
 if(body?.confirmSlug!==slug)return NextResponse.json({error:'Type the store slug exactly to confirm deletion.'},{status:400});
 const denied=await passwordReauthError(req,c.user,body?.password,'store-delete-reauth');
 if(denied)return denied;
 const {deleteStoreCleanly}=await import('@/lib/store-delete');
 try{await deleteStoreCleanly(c.store.id,c.user.email,{expectedSlug:slug});}
 catch(e:any){if(e?.code==='STORE_CHANGED')return NextResponse.json({error:e.message},{status:409});throw e}
 return NextResponse.json({ok:true});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
export const DELETE=jsonRoute(DELETEHandler);
