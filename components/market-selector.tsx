'use client';
// Storefront country/currency selector (header). Choice is stored per store
// and read by checkout, which recomputes shipping/COD/methods/exact total
// for that market server-side. Rendered only when the seller sells to >1
// country, so single-market stores see no extra UI.
import {useEffect,useState} from 'react';
import CustomSelect from './custom-select';
import {currencySymbol} from '@/lib/countries';
export const marketKey=(slug:string)=>`storvia-market-${slug}`;
export function MarketSelector({slug,markets,fg}:{slug:string;markets:{country:string;currency:string;label:string;isDefault?:boolean}[];fg?:string}){
 const def=markets.find(m=>m.isDefault)?.country||markets[0]?.country||'';
 const [country,setCountry]=useState(def);
 useEffect(()=>{const read=()=>{try{const saved=localStorage.getItem(marketKey(slug));
   if(saved&&markets.some(m=>m.country===saved))setCountry(saved)}catch{}};
  read();
  const g=(e:StorageEvent)=>{if(e.key===marketKey(slug))read()};
  window.addEventListener('storvia-market',read);
  window.addEventListener('storage',g);
  return()=>{window.removeEventListener('storvia-market',read);window.removeEventListener('storage',g)}},[slug]); // eslint-disable-line
 if(markets.length<2)return null;
 return <label style={{display:'flex',alignItems:'center',gap:6,color:fg,fontWeight:600,fontSize:14,margin:0}}>
  <span className="sr-only">Country / currency</span>
  <CustomSelect aria-label="Country / currency" value={country}
   onChange={(e:any)=>{setCountry(e.target.value);
    try{localStorage.setItem(marketKey(slug),e.target.value)}catch{}
    window.dispatchEvent(new Event('storvia-market'))}}
   style={{minHeight:40,maxWidth:190}}>
   {markets.map(m=><option key={m.country} value={m.country} data-flag={m.country} data-short={currencySymbol(m.currency)}>{m.label} · {m.currency}</option>)}
  </CustomSelect></label>;
}
