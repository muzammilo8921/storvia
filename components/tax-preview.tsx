'use client';
// Round 3 (agent 81) — tax settings: live preview + inline warnings for the
// store settings tax section. Before this, region-rate lines that did not
// parse were silently dropped on save, duplicates / >100% rates only failed
// (or clamped) server-side, and sellers had no way to see what a customer
// would actually be charged. Pure display: uses the same computeTax engine
// as checkout, changes nothing on save.
import {computeTax,parseRegionRatesText} from '@/lib/tax-settings';

/** Problems in the region-rates textarea that save would hide or reject. */
export function taxRegionTextIssues(text:string):string[]{
 const issues:string[]=[];const seen=new Map<string,string>();
 for(const raw of String(text||'').split('\n')){
  const line=raw.trim();if(!line)continue;
  const m=line.match(/^\s*(.+?)\s*[:=]\s*([\d.]+)\s*%?\s*$/);
  if(!m){issues.push(`"${line}" will be ignored — use the format City: rate (e.g. Lahore: 5).`);continue;}
  const region=m[1].trim(),rate=Number(m[2]);
  if(!Number.isFinite(rate))issues.push(`"${line}" has an unreadable rate and will save as 0%.`);
  else if(rate>100)issues.push(`"${region}" rate ${rate}% is over 100% and will be capped at 100%.`);
  const key=region.toLowerCase();
  if(seen.has(key))issues.push(`Duplicate region "${region}" — saving will be rejected until one line is removed.`);
  seen.set(key,region);
 }
 /* Same bad line twice warned twice, identical (next92 probe). */
 return [...new Set(issues)];
}

const fmt=(n:number)=>n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});

/**
 * Props: the settings-form state object `s` (taxEnabled, taxPercent,
 * taxLabel, taxInclusive, taxOnShipping, taxRegionRatesText /
 * taxRegionRates, shippingFee, currency). Renders nothing when tax is off.
 */
export function TaxPreview({s}:{s:any}){
 if(s?.taxEnabled!==true)return null; // "FALSE" previewed tax as on
 const currency=typeof s.currency==='string'&&s.currency.trim()?s.currency.trim().slice(0,12):'Rs';
 const regionText=typeof s.taxRegionRatesText==='string'?s.taxRegionRatesText:'';
 const issues=taxRegionTextIssues(regionText);
 const typed=parseRegionRatesText(regionText);
 // Before the seller types, regionText is unset and saved rates live on s.
 const rawRates:{region:string;rate:number}[]=s.taxRegionRatesText==null?(Array.isArray(s.taxRegionRates)?s.taxRegionRates:[]):typed;
 // Corrupt rows (null / object region) crashed the preview.
 const seenR=new Set<string>();
 const rates=rawRates.filter(r=>r&&typeof r==='object'&&typeof r.region==='string'&&r.region.trim()
   &&Number.isFinite(Number(r.rate))&&!seenR.has(r.region.trim().toLowerCase())
   &&(seenR.add(r.region.trim().toLowerCase()),true))
   .map(r=>({region:r.region.trim(),rate:Math.min(100,Math.max(0,Number(r.rate)))}));
 const settings={...s,taxRegionRates:rates};
 const shipping=Math.max(0,Number(s.shippingFee)||0);
 const base=computeTax(settings,{taxable:1000,shipping});
 const zeroRate=!(Number(s.taxPercent)>0)&&!rates.some(r=>r.rate>0);
 const row=(label:string,value:string,bold=false)=>(
  <div style={{display:'flex',justifyContent:'space-between',gap:16,padding:'3px 0',fontWeight:bold?700:400}}>
   <span>{label}</span><span>{value}</span></div>);
 /* No aria-live: preview recomputes per keystroke, so a screen
    reader announced the whole preview on every digit typed. */
 return <div style={{
   marginTop:14,padding:'14px 16px',borderRadius:16,fontSize:13,lineHeight:1.5,
   background:'rgba(255,255,255,.55)',border:'1px solid rgba(132,204,22,.45)',
   boxShadow:'0 8px 24px rgba(101,163,13,.10)',backdropFilter:'blur(10px)'}}>
  <b>Tax preview</b> <span className="muted">— example order of {currency} 1,000
   {shipping>0?` + ${currency} ${fmt(shipping)} shipping`:''}</span>
  {zeroRate&&<p style={{margin:'8px 0 0',color:'#b45309'}}>
   Tax is on but every rate is 0% — saving will be rejected. Set a rate or turn tax off.</p>}
  {issues.map((t,i)=><p key={i} style={{margin:'8px 0 0',color:'#b45309'}}>{t}</p>)}
  <div style={{marginTop:10}}>
   {row('Subtotal',`${currency} ${fmt(1000)}`)}
   {shipping>0&&row(s.taxOnShipping?'Shipping (taxed)':'Shipping',`${currency} ${fmt(shipping)}`)}
   {row(`${base.label} (${base.rate}%)${base.inclusive?' — included in prices':''}`,
        `${currency} ${fmt(base.tax)}`)}
   {row(base.inclusive?'Customer pays (tax already inside)':'Customer pays',
        `${currency} ${fmt(1000+shipping+base.addedToTotal)}`,true)}
  </div>
  {rates.slice(0,3).map(r=>{
   const q=computeTax(settings,{taxable:1000,shipping,city:r.region});
   return <p key={r.region} className="muted" style={{margin:'6px 0 0'}}>
    In {r.region}: {q.label} {q.rate}% = {currency} {fmt(q.tax)}
    {q.inclusive?' (included)':' added'} on the same order.</p>;})}
  {rates.length>3&&<p className="muted" style={{margin:'6px 0 0'}}>
   …and {rates.length-3} more region{rates.length>4?'s':''}.</p>}
 </div>;
}
