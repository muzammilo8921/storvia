import {SettingsNav,type TabDot} from '@/components/settings-nav';
import {requireStore} from '@/lib/auth';import {redirect} from 'next/navigation';
import {headers} from 'next/headers';
import Link from 'next/link';
import {prisma} from '@/lib/prisma';
import {parseStoreSettings} from '@/lib/store-settings';
import {hasApp} from '@/lib/apps';
import {whatsappTruth} from '@/lib/whatsapp';
import {metaStatus} from '@/lib/meta-pixel';
import {getStoreMail} from '@/lib/store-mail';
import {StaffMiniNav} from '@/components/staff-mini-nav';
// Staff may only open non-sensitive settings pages: their own activity log,
// the read-only redirects list (edit is owner/admin-gated in the page/API)
// and the features index (links only; every target page/API re-gates).
// Everything else under settings/ - billing, payments, domains, developer,
// integrations, checkout, shipping, taxes, markets, notifications,
// languages, general - is owner/admin only, enforced here in the layout so
// a page that forgets its own check still cannot leak to staff.
const STAFF_OK=['activity','redirects','features'];

/** Tab dots: only states we can prove from stored data. No dot = nothing
 *  proven either way (never a guessed green/red). Query failures drop
 *  that dot instead of inventing a status. */
async function tabDots(ctx:any):Promise<Record<string,TabDot>>{
  const dots:Record<string,TabDot>={};
  const s:any=parseStoreSettings(ctx.store.settings);
  const wa=whatsappTruth(s,hasApp(ctx.store,'whatsapp'));
  // next129: corrupt/non-object blob is closed at the tenant gate but
  // parseStoreSettings defaults storeOpen on — dot must say paused.
  const blobOk=(()=>{const raw=ctx.store.settings;if(!raw||!String(raw).trim())return true;
   try{const v=JSON.parse(raw);return !!v&&typeof v==='object'&&!Array.isArray(v)}catch{return false}})();
  if(!blobOk||s.storeOpen===false)dots['settings']={tone:'warn',label:'Store paused'};
  else if(metaStatus(s).verified)dots['settings']={tone:'ok',label:'Meta Pixel verified'};
  // Only 'live' serves the store: 'verified' is DNS-proven but hosting/SSL
  // may not be attached yet, so it must never read as live.
  if(s.customDomain)dots['settings/domains']=
    s.domainStatus==='live'
     ?{tone:'ok',label:'Domain live'}
     :{tone:'warn',label:s.domainStatus==='verified'?'Domain DNS verified — hosting/SSL not live yet':'Domain pending — not live yet'};
  // Integrations dot only for a broken-truth state worth fixing there.
  if(!wa.installed&&wa.number)dots['settings/integrations']=
    {tone:'warn',label:'WhatsApp number saved, app off — no button'};
  const planStatus=String(ctx.store.planStatus||'');
  if(['past_due','unpaid'].includes(planStatus))
    dots['settings/billing']={tone:'off',label:'Payment due'};
  else if(planStatus==='canceled'||planStatus==='cancelled')
    dots['settings/billing']={tone:'warn',label:'Plan cancelled'};
  const [payments,staff,mail]=await Promise.all([
    prisma.storePaymentConnection.findMany({where:{storeId:ctx.store.id},
      select:{lastVerifiedAt:true}}).catch(()=>null),
    prisma.staff.findMany({where:{storeId:ctx.store.id},
      select:{status:true}}).catch(()=>null),
    getStoreMail(ctx.store.id).catch(()=>null),
  ]);
  if(payments?.length)dots['settings/payments']=payments.every((p:any)=>p.lastVerifiedAt)
    ?{tone:'ok',label:'Payments verified'}
    :{tone:'warn',label:'Some payment methods not tested'};
  if(staff){
    const pending=staff.filter((r:any)=>['invited','suspended','expired'].includes(r.status)).length;
    if(pending)dots['settings/staff']={tone:'warn',label:`${pending} staff invite/access item${pending===1?'':'s'} to check`};
    else if(staff.some((r:any)=>r.status==='active'))
      dots['settings/staff']={tone:'ok',label:'Staff active'};
  }
  const m:any=mail;
  if(m&&(m.hasPassword||m.provider!=='smtp'))dots['settings/notifications']=m.lastVerifiedAt
    ?{tone:'ok',label:'Store email verified'}
    :{tone:'warn',label:'Store email set · not tested'};
  return dots;
}

export default async function Layout({children,params}:{children:React.ReactNode;params:Promise<{storeSlug:string}>}){
  const {storeSlug}=await params;
  const ctx=await requireStore(storeSlug);
  if(!ctx)redirect('/login');
  const isAdmin=ctx.role==='owner'||ctx.role==='admin';
  if(!isAdmin){
    // x-pathname is set (overwritten) by middleware for dashboard paths;
    // a missing/foreign value fails closed.
    const path=(await headers()).get('x-pathname')||'';
    const seg=path.split('/settings/')[1]?.split('/')[0]||'';
    const allowed=path.startsWith(`/dashboard/${storeSlug}/settings/`)&&STAFF_OK.includes(seg);
    const miniNav=<StaffMiniNav slug={storeSlug} seg={seg}/>;
    if(!allowed)
      return <div className="set-shell"><div className="set-main">{miniNav}<h1>Settings</h1>
        <p className="muted">Owner/admin only. Ask the store owner if you need a change.</p></div></div>;
    return <div className="set-shell"><div className="set-main">{miniNav}{children}</div></div>;
  }
  const dots=await tabDots(ctx).catch(()=>({} as Record<string,TabDot>));
  return <div className="set-shell"><SettingsNav slug={storeSlug} dots={dots}/><div className="set-main">{children}</div></div>;
}
