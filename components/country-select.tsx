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
   return <option key={c.code} value={v} data-flag={c.code} data-search={`${c.name} ${c.code} +${c.dial} ${c.dial}`} disabled={disabledValues?.includes(v)}>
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

// Shared dial codes: the country a bare +<dial> number most likely belongs
// to. Without this, first-in-list wins and a restored +1 number shows the
// Canada flag, +44 shows Guernsey, +47 shows Bouvet Island, +358 Aland…
const SHARED_DIAL_MAIN:Record<string,string>={'1':'US','44':'GB','47':'NO','61':'AU','64':'NZ','212':'MA','262':'RE','358':'FI','377':'MC','500':'FK','590':'GP','672':'NF','39':'IT'};
// Extra NANP area codes for countries whose second area code is not their
// listed dial (Dominican Republic +1 829/849, Puerto Rico +1 939, Jamaica +1 658).
const NANP_EXTRA:Record<string,string>={'1829':'DO','1849':'DO','1939':'PR','1658':'JM'};
// Shared-dial disambiguation by area code where the dial alone cannot say:
// Canadian NANP area codes (+1 otherwise defaults to US), Crown
// dependencies (+44 otherwise GB), Aland (+358 18, otherwise Finland).
const CA_AREA=new Set('204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 387 403 416 418 428 431 437 438 450 468 474 506 514 519 548 579 581 584 587 604 613 639 647 672 683 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905 942'.split(' '));
const SHARED_AREA:Record<string,string>={'441481':'GG','441534':'JE','441624':'IM','35818':'AX'};
// Italy (and Vatican/San Marino on Italian-style numbering) keeps the
// leading 0 after the country code: +39 06..., never +39 6....
const KEEP_ZERO=new Set(['IT','VA','SM']);
function splitPhone(value:string,defaultCode:string):{code:string;number:string;dial:string}{
 const raw=String(value||'').trim();
 let digits=raw.replace(/[^0-9]/g,'');
 // "00" is the international call prefix, same as "+": 0092... = +92...
 // Without this it fell through to the default country and the dial was
 // prepended a second time (+92 92300...).
 const intl=raw.startsWith('+')||digits.startsWith('00');
 if(digits.startsWith('00'))digits=digits.slice(2);
 if(intl||digits.length>10){
  const sharedArea=Object.keys(SHARED_AREA).find(d=>digits.startsWith(d)&&digits.length>d.length+4);
  if(sharedArea){const c=countryByCode(SHARED_AREA[sharedArea])!;
   return{code:c.code,number:digits.slice(c.dial.length),dial:c.dial};}
  if(digits.startsWith('1')&&CA_AREA.has(digits.slice(1,4))&&digits.length>10)
   return{code:'CA',number:digits.slice(1),dial:'1'};
  const extra=Object.keys(NANP_EXTRA).find(d=>digits.startsWith(d)&&digits.length>d.length+4);
  if(extra)return{code:NANP_EXTRA[extra],number:digits.slice(1),dial:'1'}; // keep the real area code in the number
  // Longest dial-code match wins (e.g. +1 268 Antigua before +1 US);
  // equal-length shared dials resolve to their main country (above), and
  // +7 splits Russia/Kazakhstan by the next digit (KZ numbers start 6/7).
  const matches=ALL_COUNTRIES.filter(c=>c.dial&&digits.startsWith(c.dial)&&digits.length>c.dial.length+4)
   .sort((a,b)=>b.dial.length-a.dial.length);
  const top=matches.filter(c=>c.dial.length===matches[0]?.dial.length);
  const match=top.length>1
   ?(top.find(c=>c.code===(top[0].dial==='7'?(/[67]/.test(digits[1]||'')?'KZ':'RU'):SHARED_DIAL_MAIN[top[0].dial]))||top[0])
   :top[0];
  if(match)return{code:match.code,number:digits.slice(match.dial.length),dial:match.dial};
 }
 const dflt=countryByCode(defaultCode)||countryByCode('PK')!;
 return{code:dflt.code,number:KEEP_ZERO.has(dflt.code)?digits:digits.replace(/^0+/,''),dial:dflt.dial};
}

/** Phone input with flag + dial-code dropdown for every country.
 *  Emits "+92 3001234567" (or digits-only with format='digits', WhatsApp). */
export function PhoneInput({value,onChange,onCountryChange,defaultCountry='PK',format='intl',className='input',id,placeholder,required,ariaLabel,strictMobile}:{
 value:string;onChange:(v:string)=>void;onCountryChange?:(c:Country)=>void;defaultCountry?:string;format?:'intl'|'digits';
 className?:string;id?:string;placeholder?:string;required?:boolean;ariaLabel?:string;strictMobile?:boolean;
}){
 const parsed=useMemo(()=>splitPhone(value,defaultCountry),[value,defaultCountry]);
 const [code,setCode]=useState<string|null>(null);
 const active=countryByCode(code||parsed.code)||countryByCode('PK')!;
 const countries=useMemo(sortedCountries,[]);
 const emit=(c:Country,number:string,dial=c.dial)=>{
  let digits=number.replace(/[^0-9]/g,'');
  // Typed/pasted full international form in the national field
  // (0092 300... / +92 300...): drop prefix + dial instead of doubling it.
  if(digits.startsWith('00'))digits=digits.slice(2);
  if(dial&&digits.startsWith(dial)&&digits.length>dial.length+6)digits=digits.slice(dial.length);
  const n=KEEP_ZERO.has(c.code)?digits:digits.replace(/^0+/,'');
  if(!n){onChange('');return;}
  onChange(format==='digits'?`${dial}${n}`:`+${dial} ${n}`);
 };
 const activeDial=code?active.dial:parsed.dial;
 return <div className="sv-phone">
  <CustomSelect className={className} value={active.code} searchable menuWidth={300}
   searchPlaceholder="Search country or code…" aria-label="Country code"
   onChange={(e:any)=>{const c=countryByCode(e.target.value);if(!c)return;onCountryChange?.(c);
     if(c.code===parsed.code){setCode(null);return;} // re-pick: keep number + its real dial untouched
     setCode(c.code);emit(c,parsed.number);}}>
   {countries.map(c=><option key={c.code} value={c.code} data-flag={c.code} data-short={`+${c.dial}`}>+{c.dial} {c.name}</option>)}
  </CustomSelect>
  <input id={id} className={className} type="tel" inputMode="tel" autoComplete="tel-national"
   required={required} aria-label={ariaLabel} placeholder={placeholder||'300 1234567'}
   {...(strictMobile?{pattern:active.code==='PK'?'3[0-9]{9}':'[0-9]{6,14}',
     title:active.code==='PK'?'Mobile number 03 se shuru, kul 11 digits (masalan 0300 1234567)':'Enter a valid mobile number'}:{})}
   value={parsed.number} maxLength={15}
   onChange={e=>emit(active,e.target.value,activeDial)}/>
 </div>;
}
