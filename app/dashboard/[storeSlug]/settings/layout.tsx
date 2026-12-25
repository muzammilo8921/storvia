import {SettingsNav} from '@/components/settings-nav';
import {requireStore} from '@/lib/auth';import {redirect} from 'next/navigation';
import {headers} from 'next/headers';
// Staff may only open non-sensitive settings pages: their own activity log,
// the read-only redirects list (edit is owner/admin-gated in the page/API)
// and the features index (links only; every target page/API re-gates).
// Everything else under settings/ - billing, payments, domains, developer,
// integrations, checkout, shipping, taxes, markets, notifications,
// languages, general - is owner/admin only, enforced here in the layout so
// a page that forgets its own check still cannot leak to staff.
const STAFF_OK=['activity','redirects','features'];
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
    if(!path.startsWith(`/dashboard/${storeSlug}/settings/`)||!STAFF_OK.includes(seg))
      return <div className="set-shell"><div className="set-main"><h1>Settings</h1>
        <p className="muted">Owner/admin only. Ask the store owner if you need a change.</p></div></div>;
  }
  return <div className="set-shell">{isAdmin&&<SettingsNav slug={storeSlug}/>}<div className="set-main">{children}</div></div>;
}
