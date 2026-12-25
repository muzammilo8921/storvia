'use client';
// Searchable seller Settings nav: General, Markets, Payments, Checkout,
// Shipping, Taxes, Domains, Notifications, Staff, Billing. Minimal text.
import {useState} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {matchesSettingsQuery} from '@/lib/settings-search';

const ITEMS:{path:string;label:string;keywords:string}[]=[
  {path:'settings',label:'General',keywords:'name email phone address currency timezone seo sitemap robots google pixel'},
  {path:'settings/markets',label:'Markets',keywords:'country currency shipping cod international business'},
  {path:'settings/payments',label:'Payments',keywords:'safepay payfast jazzcash easypaisa raast stripe cod bank card'},
  {path:'settings/checkout',label:'Checkout',keywords:'fields discount gift card terms note'},
  {path:'settings/shipping',label:'Shipping',keywords:'zones rates delivery free shipping fee'},
  {path:'settings/taxes',label:'Taxes',keywords:'gst vat tax rate inclusive ntn'},
  {path:'settings/domains',label:'Domains',keywords:'domain slug address dns custom'},
  {path:'settings/notifications',label:'Notifications',keywords:'email alerts order confirmation'},
  {path:'staff',label:'Staff',keywords:'team roles invite admin'},
  {path:'settings/developer',label:'Developer',keywords:'api key webhook developer integration'},
  {path:'settings/languages',label:'Languages',keywords:'urdu english rtl language accessibility contrast translate'},
  {path:'settings/redirects',label:'Redirects',keywords:'redirect url slug 301 old link'},
  {path:'settings/activity',label:'Activity',keywords:'audit log history staff actions security'},
  {path:'settings/billing',label:'Billing',keywords:'plan trial growth pro subscription'},
  {path:'settings/integrations',label:'Integrations',keywords:'integration connect payment email pixel whatsapp domain api webhook'},
  {path:'settings/features',label:'Features · 800',keywords:'features all tools products orders customers marketing analytics'},
];
export function SettingsNav({slug}:{slug:string}){
  const pathname=usePathname()||'';
  const [q,setQ]=useState('');
  const base=`/dashboard/${slug}`;
  const query=q.trim().toLowerCase();
  const visible=ITEMS.filter(i=>matchesSettingsQuery(i.label+' '+i.keywords,query));
  return <aside className="set-side">
    <h2>Settings</h2>
    <p className="set-sub">Store ki har setting, tab wise.</p>
    <input className="input set-search" type="search" aria-label="Search settings" placeholder="Search settings…"
      value={q} onChange={e=>setQ(e.target.value)}/>
    <nav className="set-nav" aria-label="Settings">
      {visible.map(i=>{
        const href=`${base}/${i.path}`;
        const active=pathname===href||(i.path!=='settings'&&pathname.startsWith(href+'/'));
        return <Link key={i.path} href={href} className={`set-link${active?' on':''}`}
          aria-current={active?'page':undefined}>{i.label}</Link>;
      })}
      {visible.length===0&&<span className="muted" role="status">No settings match.</span>}
    </nav>
  </aside>;
}
