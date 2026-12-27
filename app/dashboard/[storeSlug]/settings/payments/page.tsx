import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {ALL_PROVIDERS,PROVIDER_META,marketsFromSettings,providerUnavailableReason,providerKeysUnavailableReason} from '@/lib/markets';
import {CREDENTIAL_FIELDS,connectionStatuses} from '@/lib/payment-connections';
import {PaymentsSettings} from '@/components/markets-payments-settings';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 if(!['owner','admin'].includes(ctx.role))return <div><h1>Payments</h1><p className="muted">Owner/admin only.</p></div>;
 const settings=parseJSON<any>(ctx.store.settings,{});
 const {businessCountry,markets}=marketsFromSettings(settings);
 const statuses=await connectionStatuses(ctx.store.id);
 const byProvider=Object.fromEntries(statuses.map(s=>[s.provider,s]));
 const providers=ALL_PROVIDERS.filter(p=>PROVIDER_META[p].kind==='online').map(p=>({
  provider:p,label:PROVIDER_META[p].label,
  unavailableReason:providerUnavailableReason(p,businessCountry),
  keysUnavailableReason:providerKeysUnavailableReason(p,businessCountry),
  liveCheckout:PROVIDER_META[p].liveCheckout,
  fields:(CREDENTIAL_FIELDS[p]||[]).map(f=>({key:f.key,label:f.label,secret:f.secret})),
  status:byProvider[p]?.status||'ready',mode:byProvider[p]?.mode||'live',
  publicLabel:byProvider[p]?.publicLabel||'',hasCredentials:!!byProvider[p]?.hasCredentials,
  lastVerifiedAt:byProvider[p]?.lastVerifiedAt||null}));
 // Online methods shoppers can actually pick: offered in an active market
 // AND connected with live keys for a live-checkout provider.
 const offered=new Set(markets.filter(m=>m.active!==false).flatMap(m=>m.paymentMethods));
 const onlineOffered=providers.filter(p=>offered.has(p.provider as any)&&p.liveCheckout
  &&p.hasCredentials&&p.mode!=='test'&&!p.unavailableReason).map(p=>p.label);
 return <div><h1>Payments</h1>
  <PaymentsSettings slug={storeSlug} businessCountry={businessCountry} providers={providers}
   onlineOffered={onlineOffered}
   codBank={{codEnabled:settings.codEnabled!==false,codFee:Number(settings.codFee)||0,
    codMinOrder:Number(settings.codMinOrder)||0,codMaxOrder:Number(settings.codMaxOrder)||0,
    codInstructions:String(settings.codInstructions||''),
    bankTransferEnabled:!!settings.bankTransferEnabled,
    bankDetails:String(settings.bankDetails||''),currency:String(settings.currency||'PKR')}}/></div>;
}
