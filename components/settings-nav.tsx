'use client';
// Searchable seller Settings nav, grouped by job (Store / Selling /
// People & messages / System / Plan) so 16 tabs scan in one glance.
// Desktop: group headings in the left rail. <=1180px: headings hide and
// groups become display:contents, so the existing wrapped chip row in
// settings-shell.css lays the links out exactly as before.
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {matchesSettingsQuery,settingsQueryScore} from '@/lib/settings-search';
import {useTabPill} from './tab-pill';

type Item={path:string;label:string;keywords:string};
export type TabDot={tone:'ok'|'warn'|'off';label:string};
const DOT={ok:'#22c55e',warn:'#f59e0b',off:'#ef4444'} as const;
const GROUPS:{title:string;items:Item[]}[]=[
 {title:'Store',items:[
  {path:'settings',label:'General',keywords:'name email phone whatsapp number address currency timezone seo sitemap robots google pixel pause close open logo favicon description contact delete remove returns return policy wapsi holiday chutti minimum order restocking exchange'},
  {path:'settings/markets',label:'Markets',keywords:'country currency international business estimate'}, // cod is set in Payments; here it stole the "cod" search
  {path:'settings/domains',label:'Domains',keywords:'domain slug address dns custom'},
  {path:'settings/languages',label:'Languages',keywords:'urdu english rtl language accessibility contrast translate'},
 ]},
 {title:'Selling',items:[
  {path:'settings/payments',label:'Payments',keywords:'safepay payfast jazzcash easypaisa raast stripe cod cash bank card money paisa refund payout account iban'},
  {path:'settings/checkout',label:'Checkout',keywords:'fields discount gift card terms note tip wrap quantity limit thank company marketing opt-in'},
  {path:'settings/shipping',label:'Shipping',keywords:'zones rates delivery courier postage parcel free shipping fee charges pickup collect muft weight kg'},
  {path:'settings/taxes',label:'Taxes',keywords:'gst vat tax rate inclusive ntn'},
 ]},
 {title:'People & messages',items:[
  {path:'settings/staff',label:'Staff',keywords:'team roles invite admin'},
  {path:'settings/notifications',label:'Notifications',keywords:'email alerts order confirmation sms whatsapp message'},
 ]},
 {title:'System',items:[
  {path:'settings/integrations',label:'Integrations',keywords:'integration integrations connect connected status email sender smtp otp code pixel meta facebook tiktok google analytics gtm mail whatsapp'},
  {path:'settings/developer',label:'Developer',keywords:'api key webhook developer'},
  {path:'settings/redirects',label:'Redirects',keywords:'redirect url slug 301 old link'},
  {path:'settings/activity',label:'Activity',keywords:'audit log history staff actions security'},
 ]},
 {title:'Plan',items:[
  {path:'settings/billing',label:'Billing',keywords:'plan trial free month growth pro subscription invoice renew price pay payment card pakistan export download backup csv data'},
  {path:'settings/features',label:'Features index',keywords:'features index shortcuts all tools products orders customers marketing analytics'},
 ]},
];
export function SettingsNav({slug:rawSlug,dots:rawDots={}}:{slug:string;dots?:Record<string,TabDot>}){
  const pathname=usePathname()||'';
  const slug=typeof rawSlug==='string'?rawSlug:'';
  // dec30-next85: dots:null / a corrupt tone crashed the rail.
  const dots:Record<string,TabDot>={};
  if(rawDots&&typeof rawDots==='object')for(const[k,v]of Object.entries(rawDots as Record<string,any>))
    if(v&&typeof v==='object'&&(v.tone==='ok'||v.tone==='warn'||v.tone==='off')
      &&typeof v.label==='string')dots[k]=v as TabDot;
  const [q,setQ]=useState('');const searchRef=useRef<HTMLInputElement>(null);
  const navRef=useRef<HTMLElement>(null);const toggleRef=useRef<HTMLButtonElement>(null);
  const [open,setOpen]=useState(false); // mobile/tablet: tabs collapsed so page content is first, not a 16-tab wall
  // Nav lives in the settings layout, so a search typed on one tab
  // survived onto the next and hid every other tab (ghost filter).
  useEffect(()=>{setQ('')},[pathname]);
  const base=`/dashboard/${slug}`;
  const query=q.trim().toLowerCase();
  const groups=GROUPS
    .map(g=>({...g,items:g.items.filter(i=>
      matchesSettingsQuery(g.title+' '+i.label+' '+i.keywords,query))
      .sort((a,b)=>settingsQueryScore(b.label,b.keywords,query)
        -settingsQueryScore(a.label,a.keywords,query))}))
    .filter(g=>g.items.length)
    .sort((a,b)=>settingsQueryScore(b.items[0].label,b.items[0].keywords,query)
      -settingsQueryScore(a.items[0].label,a.items[0].keywords,query));
  const empty=groups.length===0;
  const first=groups[0]?.items[0];
  const expanded=open||!!query;
  const {pill,activeStyle,linkStyle}=useTabPill(navRef,[pathname,expanded,query]);
  const expandedRef=useRef(expanded);expandedRef.current=expanded;
  // dec30-next85 resize: shrinking past 1180 hid the focused search
  // (focus to body, typing lost); growing hid the focused toggle.
  // Keep the rail open around the search, or hand focus to it.
  useEffect(()=>{
    const mq=window.matchMedia('(max-width:1180px)');
    // The browser may blur the hidden toggle BEFORE the mq event
    // fires, so remember which rail control last held focus.
    let lastRail:HTMLElement|null=null;
    const onFocus=(e:FocusEvent)=>{
      if(e.target===searchRef.current||e.target===toggleRef.current)
        lastRail=e.target as HTMLElement;};
    document.addEventListener('focusin',onFocus);
    const onChange=()=>{
      const ae=document.activeElement;
      const rail=ae===searchRef.current||ae===toggleRef.current?ae:lastRail;
      if(mq.matches&&rail===searchRef.current&&!expandedRef.current)
        setOpen(true);
      else if(!mq.matches&&rail===toggleRef.current)
        requestAnimationFrame(()=>searchRef.current?.focus({preventScroll:true}));
    };
    mq.addEventListener('change',onChange);
    return ()=>{mq.removeEventListener('change',onChange);
      document.removeEventListener('focusin',onFocus);};
  },[]);
  return <aside className={`set-side${expanded?' set-open':' set-closed'}`}>
    <style>{`
     .set-groupwrap{display:block}
     .set-toggle{display:none}
     @media(max-width:1180px){
      .set-groupwrap{display:contents}
      .set-toggle{display:inline-flex;align-items:center;min-height:48px;padding:8px 16px;
       border-radius:999px;border:1px solid rgba(101,163,13,.45);background:#fff;
       font:inherit;font-weight:800;cursor:pointer;margin:0 0 8px}
      .set-closed .set-nav .set-link:not(.on){display:none}
      .set-closed .set-search{display:none}
     }
    `}</style>
    <h2>Settings</h2>
    {/* Hide must also clear a search: expanded=open||query, so the
        old toggle flipped `open` while the query kept it expanded —
        "Hide" visibly did nothing. */}
    <button ref={toggleRef} type="button" className="set-toggle" aria-expanded={expanded}
      onClick={()=>{if(expanded){setOpen(false);setQ('');}else setOpen(true);}}>{expanded?'Hide settings tabs':'All settings tabs'} {expanded?'▴':'▾'}
      {!expanded&&Object.values(dots).some(d=>d.tone!=='ok')&&<span aria-label="Some settings need attention"
       style={{width:9,height:9,borderRadius:99,flex:'none',marginLeft:8,background:'#f59e0b'}}/>}</button>
    <input dir="auto" ref={searchRef} className="input set-search" type="search" enterKeyHint="search" aria-label="Search settings tabs" placeholder="Search settings — e.g. delivery, bank, phone…"
      value={q} onChange={e=>setQ(e.target.value)}
      onKeyDown={e=>{
        // IME composition Enter/Escape confirms the candidate word;
        // it must not open a tab or clear the search (next85).
        if(e.nativeEvent.isComposing||e.keyCode===229)return;
        if(e.key==='Escape'){setQ('');
          // Clearing collapses the mobile nav and hides this input,
          // dropping focus to the page body.
          if(window.matchMedia('(max-width:1180px)').matches)
            requestAnimationFrame(()=>toggleRef.current?.focus());}
        if(e.key==='Enter'&&first){e.preventDefault();
          // Already on that tab: clicking it only fired the unsaved
          // guard for a page the seller never leaves (next85).
          if(pathname===`${base}/${first.path}`)return;
          // Click the real tab link so the unsaved-changes guard runs;
          // router.push jumped straight past it and discarded edits.
          navRef.current?.querySelector<HTMLAnchorElement>(
            `a[href="${base}/${first.path}"]`)?.click();}}}/>
    {query&&first&&<p className="muted" role="status" style={{fontSize:13,margin:'8px 8px',overflowWrap:'anywhere'}}>
      “{q.trim().slice(0,60)}{q.trim().length>60?'…':''}” → <b>{first.label}</b> tab{groups.reduce((n,g)=>n+g.items.length,0)>1?` (${groups.reduce((n,g)=>n+g.items.length,0)} matches below)`:''}. Press Enter to open.</p>}
    <nav ref={navRef} className="set-nav" aria-label="Settings" style={{position:'relative'}}>{pill}
      {groups.map(g=><div key={g.title} className="set-groupwrap">
        <div className="set-group">{g.title}</div>
        {g.items.map(i=>{
          const href=`${base}/${i.path}`;
          const active=pathname===href||(i.path!=='settings'&&pathname.startsWith(href+'/'));
          const dot=dots[i.path];
          return <Link key={i.path} href={href} className={`set-link${active?' on':''}`}
            aria-current={active?'page':undefined} style={active?activeStyle:linkStyle}
            aria-label={dot?`${i.label} — ${dot.label}`:undefined} title={dot?.label}>
            <span style={{minWidth:0,overflowWrap:'anywhere'}}>{i.label}</span>
            {dot&&<span aria-hidden="true" style={{width:9,height:9,borderRadius:99,flex:'none',marginLeft:'auto',background:DOT[dot.tone]}}/>}
          </Link>;
        })}
      </div>)}
      {empty&&<span className="muted" role="status" style={{overflowWrap:'anywhere'}}>Nothing in Settings matches “{q.trim().slice(0,60)}{q.trim().length>60?'…':''}” — try “delivery”, “bank” or “phone”. <button type="button"
        className="btn small secondary" style={{minHeight:48}} onClick={()=>{setQ('');searchRef.current?.focus()}}>Show all settings</button></span>}
    </nav>
  </aside>;
}
