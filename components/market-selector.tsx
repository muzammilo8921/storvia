'use client';
// Storefront country/currency selector (header). Choice is stored per store
// and read by checkout, which recomputes shipping/COD/methods/exact total
// for that market server-side. Rendered only when the seller sells to >1
// country, so single-market stores see no extra UI.
import {useEffect,useState} from 'react';
import CustomSelect from './custom-select';
import {currencySymbol} from '@/lib/countries';
export const marketKey=(slug:string)=>`storvia-market-${slug}`;
export function MarketSelector({slug,markets:rawMarkets,fg}:{slug:string;markets:{country:string;currency:string;label:string;isDefault?:boolean}[];fg?:string}){
 // dec29-next74: corrupt/duplicate market, isDefault:'false' ghalat mulk chunta tha
 // dec30-next79: 'pk' aur 'PK' do alag mulk ban jate thay, saved 'PK'
 // chhote wale se match nahi hota tha, currency 'Pkr' chhapti thi.
 const seen=new Set<string>();const markets=(Array.isArray(rawMarkets)?rawMarkets:[])
  .map(m=>m&&typeof m.country==='string'&&typeof m.label==='string'&&typeof m.currency==='string'
   ?{...m,country:m.country.trim().toUpperCase(),currency:m.currency.trim().toUpperCase(),label:m.label.trim()}:null)
  .filter((m):m is NonNullable<typeof m>=>!!m&&/^[A-Z]{2}$/.test(m.country)&&/^[A-Z]{3}$/.test(m.currency)&&!!m.label&&!seen.has(m.country)&&(seen.add(m.country),true)) // dec30-next84: '../../evil' mulk + be-had label/currency
  .map(m=>({...m,label:m.label.slice(0,60)}));
 const def=markets.find(m=>m.isDefault===true)?.country||markets[0]?.country||'';
 const [country,setCountry]=useState(def);const [note,setNote]=useState('');const [noteBad,setNoteBad]=useState(false);
 useEffect(()=>{const read=(e?:Event)=>{const d=(e as CustomEvent)?.detail?.country;
   // dec29-next66: storage band par chuna mulk event se aata hai, warna
   // purana saved mulk select ko khamoshi se wapas kar deta tha.
   if(d&&markets.some(m=>m.country===d)){setCountry(d);return}
   try{const saved=localStorage.getItem(marketKey(slug))?.trim().toUpperCase();
   if(saved&&markets.some(m=>m.country===saved))setCountry(saved)}catch{}};
  read();
  const g=(e:StorageEvent)=>{if(e.key===marketKey(slug))read()};
  window.addEventListener('storvia-market',read);
  window.addEventListener('storage',g);
  return()=>{window.removeEventListener('storvia-market',read);window.removeEventListener('storage',g)}},[slug]); // eslint-disable-line
 if(markets.length<2)return null;
 const hint='Mulk / currency chunein — delivery, COD aur total checkout par is mulk ke hisaab se hoga';
 const safeFg=typeof fg==='string'&&/^(#[0-9a-f]{3,8}|rgba?\([0-9.,%\s]+\)|hsla?\([0-9.,%\s]+\)|[a-z]+)$/i.test(fg.trim())?fg.trim():undefined; // dec30-next84: url(evil) rang
 return <label className="sv-market" style={{display:'flex',alignItems:'center',gap:6,color:safeFg,fontWeight:600,fontSize:14,margin:0}}>
  <style>{`.sv-market .sv-select-btn{min-height:52px;font-size:16px}`}</style>
  <span className="sr-only">{hint}</span>
  <CustomSelect aria-label={hint} title={hint} value={country}
   onChange={(e:any)=>{setCountry(e.target.value);
    const m=markets.find(x=>x.country===e.target.value);
    // dec29-next66: save fail par "ho gaya" jhoot tha — checkout/drawer
    // storage se purana mulk parhte thay (currency/COD/total alag).
    let saved=false;try{localStorage.setItem(marketKey(slug),e.target.value);
     saved=localStorage.getItem(marketKey(slug))===e.target.value}catch{}
    setNoteBad(!saved);
    setNote(!m?'':saved?`Mulk ${m.label} ho gaya hai — delivery, COD aur total checkout par is mulk ke hisaab se hoga.`
     :`Mulk ${m.label} is page par ho gaya hai, lekin mulk save nahi hua — page dobara khula to purana mulk aa sakta hai. Checkout par mulk phir check kar lein. Paisay nahi katay.`);
    window.dispatchEvent(new CustomEvent('storvia-market',{detail:{country:e.target.value}}))}}
   style={{minHeight:52,maxWidth:190}}>
   {markets.map(m=><option key={m.country} value={m.country} data-flag={m.country} data-short={currencySymbol(m.currency)}>{m.label} · {m.currency}</option>)}
  </CustomSelect>
  <span className={noteBad?undefined:"sr-only"} role="status" aria-live="polite"
   style={noteBad?{fontSize:13,fontWeight:600,maxWidth:260}:undefined}>{note}</span></label>;
}
