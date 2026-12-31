'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {FAQS,faqCategoryLabel} from '@/lib/faq';

/* Help search over the FAQ plus direct topic pages, so words people
   actually type (refund, cancel, domain, suspended) always match.
   Results render in flow (never covering the status strip below). */
const faqId=(q:string)=>`faq-${q.replace(/[^a-z0-9]+/gi,'-').toLowerCase()}`;
const TOPICS:{title:string;keys:string;href:string;sub:string}[]=[
 {title:'Refunds & cancellation',keys:'refund cancel cancellation money back plan billing charge card paisa paise paisy wapas wapis raqam chahiye',href:'/refund',sub:'Refund page'},
 {title:'Plans & billing',keys:'billing price pricing growth pro free month card pay payment stripe qeemat paisa paisy muft daam kitne kitny mahina kitnay paisay lagty lagte sasta sasti mehnga mehngi fees lazmi extra bill kab tak chalega upgrade baghair khud bakhud kat kholne paise pehle dene parenge قیمت مفت کتنی مہینے مہینہ',href:'/faq#faq-is-storvia-free-',sub:'Billing'},
 {title:'Themes & store look',keys:'theme themes design look colors fonts template minimal marzi rang badalna shakl logo banner header sajawat badalni رنگ بدلنا',href:'/faq#faq-can-i-change-how-my-store-looks-',sub:'Themes'},
 {title:'Customer payments',keys:'payments payment cod cash on delivery safepay payfast bank checkout paisa paise ghar gahak charges easypaisa jazzcash raast naqad aadha baqi udhar ادائیگی گاہک',href:'/faq#faq-how-do-my-customers-pay-me-',sub:'Orders'},
 {title:'Suspended account',keys:'suspended suspension blocked cannot sign in account band khata dukaan di',href:'/faq#faq-my-account-is-suspended-what-do-i-do-',sub:'Support'},
 {title:'Custom domain',keys:'domain dns custom domain website address link own buy purchase registrar apna naam muft milega khareedna khareed internet pata dukaan',href:'/faq#faq-can-i-use-my-own-domain-',sub:'Themes'},
 {title:'Forgot password / login code',keys:'password forgot reset otp code not received verification email login sign in bhool gaya nahi aya aaya dair der aata پاس ورڈ بھول',href:'/faq#faq-i-forgot-my-password-what-do-i-do-',sub:'Support'},
 {title:'Discounts & gift cards',keys:'discount coupon code gift card offer sale promo bachat tohfa saste purana khaas chhoot hafte purane gahak bech sakta qeemat purani kaat nayi dikhani',href:'/faq#faq-can-i-offer-discounts-and-gift-cards-',sub:'Orders'},
 {title:'Email sender / store mail',keys:'email sender from address newsletter campaign store mail gmail smtp khabar',href:'/faq#faq-how-do-i-email-my-customers-',sub:'Orders'},
 {title:'Returns & exchanges',keys:'returns return exchange exchanges refund customer order cancel wapis wapsi wapas paisy paisay cheez tabdeel tabdeeli size raqam milegi naraz رقم واپس گاہک parcel liya bhej paisa gahak',href:'/faq#faq-how-do-returns-exchanges-and-customer-refunds-work-',sub:'Orders'},
 {title:'Sales & customers',keys:'sales sale aaj kitni dekhni report analytics customer customers list hisab kitab dekhun',href:'/faq#faq-can-i-see-my-sales-and-customers-',sub:'Orders'},
 {title:'Cart recovery, points & wishlist',keys:'cart chor abandoned recover points inaam loyalty pasand dil wishlist haale dekha recently stock batao notify',href:'/faq#faq-can-i-recover-abandoned-carts-and-reward-repeat-customers-',sub:'Orders'},
 {title:'After the free month',keys:'trial ended expired grace paused delete account restart free month again muft mahina baad khatam dobara band guzar website jayegi dukaan',href:'/faq#faq-what-happens-after-the-free-month-',sub:'Billing'},
];
export function HelpSearch(){
 const [q,setQ]=useState('');
 const inputRef=useRef<HTMLInputElement>(null);
 // First paint: a visitor who typed before hydration must not lose
 // the query when React takes over the controlled input.
 useEffect(()=>{const v=inputRef.current?.value;if(v)setQ(v);},[]);
 // Typed "1499" must match printed "1,499" (and vice versa).
 const query=q.trim().toLowerCase().replace(/(\d),(\d)/g,'$1$2');
 const results=useMemo(()=>{
  if(!query)return[];
  // Ranked word match, not all-or-nothing: natural queries ("code not
  // received", "how do I pay") rarely match every word of an answer.
  const stop=new Set(['how','do','does','i','my','the','a','an','to','can','is','what','why','me','for','on','in','of',
   'hai','ho','gaya','gayi','karna','karo','kar','ki','ka','ke','ko','se','mein','par','bhi','wala','wali','me','kya','kaise','mujhe','mera','meri','chahiye','hain','hoga','hogi','hua','hui','raha','rahi','lena','leni','dena','deni','pas','paas','aur','ya','nahi','nahin','abhi','phir','sirf','koi','kuch','sab','banana','banani','lagana','lagani','lagao','chalani','chalana','karni','karne','de','le','lo','ga','gi','ge','tha','thi','ne','liye','sath','ha','hun',
   // Urdu-script glue words ("دکان کیسے بناؤں" matches on content).
   'کیسے','ہے','کیا','میں','کو','سے','کا','کی','کے','ہوں','چاہیے','ملے','گا','گی','ہیں','ہو','کر','پر','بھی','اور','یا','نہیں','ابھی','پھر','صرف','کوئی','کچھ','سب','لیے','نے','تو']);
  // Stem a trailing s: "prices"/"refunds"/"domains" must match the
  // singular copy (was: "prices" -> No match, open a ticket).
  const words=query.split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>1&&!stop.has(w))
   .map(w=>w.length>3&&w.endsWith('s')?w.slice(0,-1):w);
  if(!words.length)return null; // only stopwords typed: hint, not "no match"
  // Short words match whole-word (optional plural s): "pro" must
  // not hit "products", "rate" must not hit "separate".
  const score=(text:string)=>{const t=text.toLowerCase().replace(/(\d),(\d)/g,'$1$2');
   return words.filter(w=>w.length<=4&&/^[a-z0-9]+$/.test(w)
    ?new RegExp(`(?<![a-z0-9])${w}s?(?![a-z0-9])`).test(t):t.includes(w)).length;};
  const need=words.length>2?2:1;
  const ranked=[
   ...TOPICS.map(t=>({title:t.title,href:t.href,sub:t.sub,n:score(`${t.title} ${t.keys}`)})),
   // Include keyword aliases (voucher/register/ban/employee…): /faq
   // search already matches them, support search said "No match".
   ...FAQS.map(f=>({title:f.q,href:`/faq#${faqId(f.q)}`,sub:faqCategoryLabel(f.category),n:score(`${f.q} ${f.a} ${f.category} ${f.keywords??''}`)})),
  ].filter(r=>r.n>=need).sort((a,b)=>b.n-a.n);
  const seen=new Set<string>();
  return ranked.filter(r=>!seen.has(r.href)&&(seen.add(r.href),true)).slice(0,6);
 },[query]);
 // next127 (Zohaib): a topic-less query ("how do i", "kya hai", "a")
 // rendered nothing at all — the search looked dead while
 // aria-expanded="true" claimed a popup that did not exist (and
 // aria-expanded is not supported on a searchbox anyway). Show the
 // hint the null case always intended, announce result counts like
 // the FAQ/apps searches do, and drop the invalid attribute.
 const status=!query?'':results===null?'Type a topic — refund, domain, password.'
  :results.length?`${results.length} help result${results.length===1?'':'s'} below.`
  :'No match — open a ticket instead.';
 return <div className="help-search">
  <label htmlFor="help-search" style={{marginTop:0}}>Search help</label>
  <input id="help-search" ref={inputRef} className="input" type="search" autoComplete="off"
   placeholder="Refund, billing…"
   value={q} onChange={e=>setQ(e.target.value)}
   onKeyDown={e=>{if(e.key==='Escape')setQ('')}}
   aria-describedby={query?'help-search-status':undefined}
   aria-controls={query&&results!==null?'help-results':undefined}/>
  {query&&results===null&&<p className="help-hint" id="help-search-status" role="status">{status}</p>}
  {query&&results!==null&&<span className="sr-only" id="help-search-status" role="status">{status}</span>}
  {query&&results!==null&&<ul className="help-results" id="help-results">
   {results.length?results.map(r=><li key={r.href+r.title}>
     <Link href={r.href}>{r.title}<small>{r.sub}</small></Link>
    </li>)
   :<li><Link href="#ticket">No match — open a ticket instead<small>Support</small></Link></li>}
  </ul>}
 </div>;
}
