'use client';
import {useMemo,useState} from 'react';
import Link from 'next/link';
import {FAQS} from '@/lib/faq';

/* Help search over the FAQ plus direct topic pages, so words people
   actually type (refund, cancel, domain, suspended) always match.
   Results render in flow (never covering the status strip below). */
const faqId=(q:string)=>`faq-${q.replace(/[^a-z0-9]+/gi,'-').toLowerCase()}`;
const TOPICS:{title:string;keys:string;href:string;sub:string}[]=[
 {title:'Refunds & cancellation',keys:'refund cancel cancellation money back plan billing charge card',href:'/refund',sub:'Direct page'},
 {title:'Plans & billing',keys:'billing price pricing growth pro free month card pay payment stripe',href:'/faq#faq-is-storvia-free-',sub:'Billing'},
 {title:'Themes & store look',keys:'theme themes design look colors fonts template minimal',href:'/faq#faq-can-i-change-how-my-store-looks-',sub:'Themes'},
 {title:'Customer payments',keys:'payments payment cod cash on delivery safepay payfast bank checkout',href:'/faq#faq-how-do-my-customers-pay-me-',sub:'Orders'},
 {title:'Suspended account',keys:'suspended suspension blocked login cannot sign in account',href:'/faq#faq-my-account-is-suspended-what-do-i-do-',sub:'Support'},
 {title:'Custom domain',keys:'domain dns custom domain website address link',href:'/faq#faq-can-i-use-my-own-domain-',sub:'Themes'},
];
export function HelpSearch(){
 const [q,setQ]=useState('');
 const query=q.trim().toLowerCase();
 const results=useMemo(()=>{
  if(!query)return[];
  const words=query.split(/\s+/);
  const hit=(text:string)=>words.every(w=>text.toLowerCase().includes(w));
  const topics=TOPICS.filter(t=>hit(`${t.title} ${t.keys}`))
   .map(t=>({title:t.title,href:t.href,sub:t.sub}));
  const faqs=FAQS.filter(f=>hit(`${f.q} ${f.a} ${f.category}`))
   .map(f=>({title:f.q,href:`/faq#${faqId(f.q)}`,sub:f.category}));
  const seen=new Set<string>();
  return [...topics,...faqs].filter(r=>!seen.has(r.href)&&(seen.add(r.href),true)).slice(0,6);
 },[query]);
 return <div className="help-search">
  <label htmlFor="help-search" style={{marginTop:0}}>Search help</label>
  <input id="help-search" className="input" type="search" autoComplete="off"
   placeholder="Search — refund, billing, themes, payments…"
   value={q} onChange={e=>setQ(e.target.value)}
   onKeyDown={e=>{if(e.key==='Escape')setQ('')}}
   aria-expanded={!!query} aria-controls="help-results"/>
  {query&&<ul className="help-results" id="help-results">
   {results.length?results.map(r=><li key={r.href+r.title}>
     <Link href={r.href}>{r.title}<small>{r.sub}</small></Link>
    </li>)
   :<li><Link href="#ticket">No match — open a ticket instead<small>Support</small></Link></li>}
  </ul>}
 </div>;
}
