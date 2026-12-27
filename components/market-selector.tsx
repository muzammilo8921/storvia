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
 const [country,setCountry]=useState(def);const [note,setNote]=useState('');
 useEffect(()=>{const read=()=>{try{const saved=localStorage.getItem(marketKey(slug));
   if(saved&&markets.some(m=>m.country===saved))setCountry(saved)}catch{}};
  read();
  const g=(e:StorageEvent)=>{if(e.key===marketKey(slug))read()};
  window.addEventListener('storvia-market',read);
  window.addEventListener('storage',g);
  return()=>{window.removeEventListener('storvia-market',read);window.removeEventListener('storage',g)}},[slug]); // eslint-disable-line
 if(markets.length<2)return null;
 const hint='Mulk / currency chunein — delivery, COD aur total checkout par is mulk ke hisaab se hoga';
 return <label className="sv-market" style={{display:'flex',alignItems:'center',gap:6,color:fg,fontWeight:600,fontSize:14,margin:0}}>
  <style>{`.sv-market .sv-select-btn{min-height:48px;font-size:16px}`}</style>
  <span className="sr-only">{hint}</span>
  <CustomSelect aria-label={hint} title={hint} value={country}
   onChange={(e:any)=>{setCountry(e.target.value);
    const m=markets.find(x=>x.country===e.target.value);
    setNote(m?`Mulk ${m.label} ho gaya hai — delivery, COD aur total checkout par is mulk ke hisaab se hoga.`:'');
    try{localStorage.setItem(marketKey(slug),e.target.value)}catch{}
    window.dispatchEvent(new Event('storvia-market'))}}
   style={{minHeight:48,maxWidth:190}}>
   {markets.map(m=><option key={m.country} value={m.country} data-flag={m.country} data-short={currencySymbol(m.currency)}>{m.label} · {m.currency}</option>)}
  </CustomSelect>
  <span className="sr-only" role="status" aria-live="polite">{note}</span></label>;
}
