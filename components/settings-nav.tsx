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
];
export function SettingsNav({slug}:{slug:string}){
  const pathname=usePathname()||'';
  const [q,setQ]=useState('');
  const base=`/dashboard/${slug}`;
  const query=q.trim().toLowerCase();
  const visible=ITEMS.filter(i=>matchesSettingsQuery(i.label+' '+i.keywords,query));
  return <div style={{maxWidth:860,marginTop:14}}>
    <input className="input" type="search" aria-label="Search settings" placeholder="Search settings…"
      value={q} onChange={e=>setQ(e.target.value)}/>
    <nav className="row" style={{gap:8,flexWrap:'wrap',marginTop:10}} aria-label="Settings">
      {visible.map(i=>{
        const href=`${base}/${i.path}`;
        const active=pathname===href;
        return <Link key={i.path} href={href} className="pill" aria-current={active?'page':undefined}
          style={active?{background:'linear-gradient(90deg,#bef264,#a3e635)',borderColor:'#84cc16',color:'#1a2e05',fontWeight:750,transition:'all .18s'}:{transition:'all .18s'}}>{i.label}</Link>;
      })}
      {visible.length===0&&<span className="muted" role="status">No settings match.</span>}
    </nav>
  </div>;
}
