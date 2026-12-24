'use client';
import React,{useMemo,useState} from 'react';
import CustomSelect from './custom-select';
import {ALL_COUNTRIES,allCurrencies,countryByCode,countryByName,currencyCodeOf,type Country} from '@/lib/countries';

// Pakistan + common seller/shopper countries first, then A-Z (all 250).
const PINNED=['PK','AE','SA','GB','US','CA','AU','IN','BD','QA','KW','OM','BH','MY','SG','DE','FR','NL','JP','CN','TR'];
export const sortedCountries=():Country[]=>[...ALL_COUNTRIES].sort((a,b)=>{
 const pa=PINNED.indexOf(a.code),pb=PINNED.indexOf(b.code);
 if(pa>=0||pb>=0)return (pa<0?99:pa)-(pb<0?99:pb);
 return a.name.localeCompare(b.name);
});

/** All-countries dropdown: flag + name (+ dial code). valueMode 'name'
 *  keeps legacy fields that store the country name (store settings). */
export function CountrySelect({value,onChange,valueMode='code',showDial=false,className='input',id,ariaLabel,disabledValues}:{
 value:string;onChange:(v:string)=>void;valueMode?:'code'|'name';showDial?:boolean;
 className?:string;id?:string;ariaLabel?:string;disabledValues?:string[];
}){
 const countries=useMemo(sortedCountries,[]);
 const current=valueMode==='name'?(countryByName(value)?.name||value):(countryByCode(value)?.code||value);
 return <CustomSelect id={id} className={className} value={current} searchable menuWidth={300}
  searchPlaceholder="Search country…" aria-label={ariaLabel||'Country'}
  onChange={(e:any)=>onChange(e.target.value)}>
  {countries.map(c=>{const v=valueMode==='name'?c.name:c.code;
   return <option key={c.code} value={v} data-flag={c.code} disabled={disabledValues?.includes(v)}>
    {c.name}{showDial?` +${c.dial}`:''}</option>;})}
 </CustomSelect>;
}

/** All-currencies dropdown: symbol + ISO code + name, searchable.
 *  Stored value is the ISO code; legacy 'Rs'/'$' values map to PKR/USD. */
export function CurrencySelect({value,onChange,className='input',id,ariaLabel}:{
 value:string;onChange:(v:string)=>void;className?:string;id?:string;ariaLabel?:string;
}){
 const currencies=useMemo(allCurrencies,[]);
 return <CustomSelect id={id} className={className} value={currencyCodeOf(value)||'PKR'}
  searchable menuWidth={320} searchPlaceholder="Search currency…"
  aria-label={ariaLabel||'Currency'} onChange={(e:any)=>onChange(e.target.value)}>
  {currencies.map(c=><option key={c.code} value={c.code} data-short={`${c.symbol} ${c.code}`}>{c.symbol} {c.code} — {c.name}</option>)}
 </CustomSelect>;
}

function splitPhone(value:string,defaultCode:string):{code:string;number:string}{
 const raw=String(value||'').trim();
 const digits=raw.replace(/[^0-9]/g,'');
 if(raw.startsWith('+')||digits.length>10){
  // Longest dial-code match wins (e.g. +1 268 Antigua before +1 US).
  const match=[...ALL_COUNTRIES].sort((a,b)=>b.dial.length-a.dial.length)
   .find(c=>c.dial&&digits.startsWith(c.dial)&&digits.length>c.dial.length+4);
  if(match)return{code:match.code,number:digits.slice(match.dial.length)};
 }
 return{code:countryByCode(defaultCode)?.code||'PK',number:digits.replace(/^0+/,'')};
}

/** Phone input with flag + dial-code dropdown for every country.
 *  Emits "+92 3001234567" (or digits-only with format='digits', WhatsApp). */
export function PhoneInput({value,onChange,defaultCountry='PK',format='intl',className='input',id,placeholder,required,ariaLabel}:{
 value:string;onChange:(v:string)=>void;defaultCountry?:string;format?:'intl'|'digits';
 className?:string;id?:string;placeholder?:string;required?:boolean;ariaLabel?:string;
}){
 const parsed=useMemo(()=>splitPhone(value,defaultCountry),[value,defaultCountry]);
 const [code,setCode]=useState<string|null>(null);
 const active=countryByCode(code||parsed.code)||countryByCode('PK')!;
 const countries=useMemo(sortedCountries,[]);
 const emit=(c:Country,number:string)=>{
  const n=number.replace(/[^0-9]/g,'').replace(/^0+/,'');
  if(!n){onChange('');return;}
  onChange(format==='digits'?`${c.dial}${n}`:`+${c.dial} ${n}`);
 };
 return <div className="sv-phone">
  <CustomSelect className={className} value={active.code} searchable menuWidth={300}
   searchPlaceholder="Search country or code…" aria-label="Country code"
   onChange={(e:any)=>{setCode(e.target.value);const c=countryByCode(e.target.value);if(c)emit(c,parsed.number);}}>
   {countries.map(c=><option key={c.code} value={c.code} data-flag={c.code} data-short={`+${c.dial}`}>+{c.dial} {c.name}</option>)}
  </CustomSelect>
  <input id={id} className={className} type="tel" inputMode="tel" autoComplete="tel-national"
   required={required} aria-label={ariaLabel} placeholder={placeholder||'300 1234567'}
   value={parsed.number} maxLength={15}
   onChange={e=>emit(active,e.target.value)}/>
 </div>;
}
