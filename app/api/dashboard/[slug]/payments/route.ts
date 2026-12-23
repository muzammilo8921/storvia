import {assertStoreWritable} from '@/lib/tenant';
// Seller payment providers API. Owner/admin only. Credentials are accepted
// once, encrypted at rest, and NEVER returned (masked status only).
// Saving keys = "keys_saved" (ready-to-connect), not a fake "connected":
// only a verified webhook/charge can mark a provider connected.
import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireStore,logActivity} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {ALL_PROVIDERS,PROVIDER_META,marketsFromSettings,providerUnavailableReason,type ProviderId} from '@/lib/markets';
import {CREDENTIAL_FIELDS,REQUIRED_FIELDS,connectionStatuses,encryptCredentials} from '@/lib/payment-connections';

async function ctx(slug:string){
  const c=await requireStore(slug);
  if(!c)return{error:NextResponse.json({error:'Not allowed'},{status:403})};
  if(!['owner','admin'].includes(c.role))
    return{error:NextResponse.json({error:'Owner/admin only.'},{status:403})};
  return{c};
}
export async function GET(_req:Request,{params}:{params:Promise<{slug:string}>}){
  const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;
  const settings=parseJSON<any>(c!.store.settings,{});
  const {businessCountry}=marketsFromSettings(settings);
  const statuses=await connectionStatuses(c!.store.id);
  const byProvider=Object.fromEntries(statuses.map(s=>[s.provider,s]));
  return NextResponse.json({ok:true,businessCountry,
    codEnabled:settings.codEnabled!==false,
    bankTransferEnabled:!!settings.bankTransferEnabled,
    bankReady:!!String(settings.bankDetails||'').trim(),
    providers:ALL_PROVIDERS.filter(p=>PROVIDER_META[p].kind==='online').map(p=>({
      provider:p,label:PROVIDER_META[p].label,
      unavailableReason:providerUnavailableReason(p,businessCountry),
      liveCheckout:PROVIDER_META[p].liveCheckout,
      fields:(CREDENTIAL_FIELDS[p]||[]).map(f=>({key:f.key,label:f.label,secret:f.secret})),
      status:byProvider[p]?.status||'ready',
      mode:byProvider[p]?.mode||'live',
      publicLabel:byProvider[p]?.publicLabel||'',
      hasCredentials:!!byProvider[p]?.hasCredentials,
    }))});
}
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
  const{slug}=await params;const{error,c}=await ctx(slug);if(error)return error;const __pw=assertStoreWritable((c as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  const body:any=await req.json().catch(()=>null);
  const provider=String(body?.provider||'') as ProviderId;
  const action=String(body?.action||'save');
  if(!ALL_PROVIDERS.includes(provider)||PROVIDER_META[provider].kind!=='online')
    return NextResponse.json({error:'Unknown provider.'},{status:400});
  const settings=parseJSON<any>(c!.store.settings,{});
  const {businessCountry}=marketsFromSettings(settings);
  const reason=providerUnavailableReason(provider,businessCountry);
  if(reason)return NextResponse.json({error:reason},{status:400});
  const db=(prisma as any).storePaymentConnection;
  if(action==='disconnect'){
    await db.deleteMany({where:{storeId:c!.store.id,provider}});
    await logActivity(c!.user.email,'store.payments.disconnect',`${slug} ${provider}`);
    return NextResponse.json({ok:true,provider,status:'ready'});
  }
  if(action!=='save')return NextResponse.json({error:'Unknown action.'},{status:400});
  const fields=CREDENTIAL_FIELDS[provider]||[];
  const creds:Record<string,string>={};
  for(const f of fields){
    const v=String(body?.credentials?.[f.key]||'').trim().slice(0,500);
    if(v)creds[f.key]=v;
  }
  // All required fields, webhook secret included where the provider signs
  // webhooks — a half-saved connection must never reach checkout.
  const requiredKeys=REQUIRED_FIELDS[provider]||fields.map(f=>f.key);
  const missing=requiredKeys.find(k=>!creds[k]);
  if(missing){
    const label=fields.find(f=>f.key===missing)?.label||missing;
    return NextResponse.json({error:`Add your ${PROVIDER_META[provider].label} ${label.toLowerCase()}.`},{status:400});
  }
  if(provider==='stripe'&&!/^(sk|rk)_(live|test)_/.test(creds.secretKey||''))
    return NextResponse.json({error:'That does not look like a Stripe secret key.'},{status:400});
  const mode=body?.mode==='test'||/^(sk|rk)_test_/.test(creds.secretKey||'')?'test':'live';
  let encrypted:string;
  try{encrypted=encryptCredentials(creds)}
  catch{return NextResponse.json({error:'Payment encryption is not configured on the server yet.'},{status:503})}
  const publicLabel=creds.merchantId||creds.storeId||'';
  await db.upsert({
    where:{storeId_provider:{storeId:c!.store.id,provider}},
    create:{storeId:c!.store.id,provider,status:'keys_saved',mode,encryptedCredentials:encrypted,publicLabel},
    update:{status:'keys_saved',mode,encryptedCredentials:encrypted,publicLabel},
  });
  await logActivity(c!.user.email,'store.payments.keys',`${slug} ${provider} ${mode}`);
  return NextResponse.json({ok:true,provider,status:'keys_saved',mode,publicLabel});
}
