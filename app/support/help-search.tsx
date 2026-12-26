'use client';
import {useMemo,useState} from 'react';
import Link from 'next/link';
import {FAQS} from '@/lib/faq';

/* Live help search over the real FAQ (single source: lib/faq).
   Results deep-link to the matching answer on /faq. */
const faqId=(q:string)=>`faq-${q.replace(/[^a-z0-9]+/gi,'-').toLowerCase()}`;

export function HelpSearch(){
 const [q,setQ]=useState('');
 const query=q.trim().toLowerCase();
 const results=useMemo(()=>!query?[]:FAQS
  .filter(f=>f.q.toLowerCase().includes(query)||f.a.toLowerCase().includes(query)||f.category.toLowerCase().includes(query))
  .slice(0,6),[query]);
 return <div className="help-search">
  <label htmlFor="help-search" style={{marginTop:0}}>Search help</label>
  <input id="help-search" className="input" type="search" autoComplete="off"
   placeholder="Search questions — billing, themes, payments…"
   value={q} onChange={e=>setQ(e.target.value)}
   onKeyDown={e=>{if(e.key==='Escape')setQ('')}}
   aria-expanded={!!query} aria-controls="help-results"/>
  {query&&<ul className="help-results" id="help-results">
   {results.length?results.map(f=><li key={f.q}>
     <Link href={`/faq#${faqId(f.q)}`}>{f.q}<small>{f.category}</small></Link>
    </li>)
   :<li><Link href="#ticket">No match — open a ticket instead<small>Support</small></Link></li>}
  </ul>}
 </div>;
}
