// Agent 80 — Tax settings: full tax engine over the Store.settings JSON blob.
// Backward compatible: legacy stores only have taxPercent (exclusive, added at
// checkout) and keep behaving exactly as before. New fields: taxEnabled,
// taxLabel (e.g. GST/VAT), taxInclusive (prices already include tax — amount is
// extracted for reporting, not added), taxOnShipping, taxId (NTN/VAT no. shown
// on invoices), taxRegionRates [{region,rate}] overriding the base rate when
// the customer's city or country matches (case-insensitive).
import {canonicalCountryCode} from './countries';
import {parseStrictNumber,badNumericValue,isOnValue} from './validation';
import {canonicalPlaceKey} from './place-identity'; // dec30-next90
export type TaxRegionRate={region:string;rate:number};
export type TaxSettings={
 taxPercent:number;taxEnabled:boolean;taxLabel:string;taxInclusive:boolean;
 taxOnShipping:boolean;taxId:string;taxRegionRates:TaxRegionRate[];
};
// Strict (next51): taxPercent:[16] manufactured a rate, region rate:[]
// passed the drop-filter as a 0% tax-free override.
const clampRate=(v:any)=>{const n=parseStrictNumber(v);return n!==null?Math.min(100,Math.max(0,n)):0};
export function normalizeTaxSettings(o:Record<string,any>):TaxSettings{
 const rate=clampRate(o?.taxPercent);
 const rates=Array.isArray(o?.taxRegionRates)?o.taxRegionRates:[];
 return{
  taxPercent:rate,
  // Legacy blobs have no taxEnabled: a non-zero rate meant tax was on.
  // Wrong-type boolean: "false" is OFF (was: non-boolean -> rate>0 -> on);
  // absent keeps the legacy rate>0 rule; unknown present value = off.
  taxEnabled:typeof o?.taxEnabled==='boolean'?o.taxEnabled
   :o?.taxEnabled===undefined?rate>0
   :isOnValue(o.taxEnabled),
  taxLabel:(typeof o?.taxLabel==='string'&&o.taxLabel.trim()?o.taxLabel.trim():'Tax').slice(0,30),
  taxInclusive:isOnValue(o?.taxInclusive),
  taxOnShipping:isOnValue(o?.taxOnShipping),
  taxId:typeof o?.taxId==='string'?o.taxId.slice(0,50).trim():'',
  // A region with a present-but-invalid rate read as 0% = tax-free
  // override for that region; drop it so the base rate applies.
  taxRegionRates:rates.slice(0,50).filter((r:any)=>r&&typeof r==='object'
   &&!badNumericValue(r.rate))
  .map((r:any)=>({
   region:String(r?.region??'').slice(0,80).trim(),rate:clampRate(r?.rate),
  })).filter(r=>r.region),
 };
}
export function validateTaxSettings(t:TaxSettings):string|null{
 if(t.taxEnabled&&t.taxPercent<=0&&!t.taxRegionRates.some(r=>r.rate>0))
  return 'Tax is on but the rate is 0%. Set a tax rate or turn tax off.';
 const seen=new Set<string>();
 // "Pakistan" and "PK" are the same region — canonical key catches both.
 // dec30-next90: "Lahore" and "Lahore." are one region too; a second
 // spelling at 0% made the applied rate spelling-dependent.
 for(const r of t.taxRegionRates){const k=canonicalCountryCode(r.region)||canonicalPlaceKey(r.region)||r.region.toLowerCase();
  if(seen.has(k))return `Duplicate tax region "${r.region}".`;seen.add(k);}
 return null;
}
/** Parse "Lahore: 5" / "Punjab = 16" lines from the settings textarea. */
export function parseRegionRatesText(text:string):TaxRegionRate[]{
 return String(text||'').split('\n').map(line=>{
  const m=line.match(/^\s*(.+?)\s*[:=]\s*([\d.]+)\s*%?\s*$/);
  return m?{region:m[1].slice(0,80),rate:clampRate(m[2])}:null;
 }).filter(Boolean) as TaxRegionRate[];
}
export function regionRatesToText(rates:TaxRegionRate[]|undefined):string{
 return (rates||[]).map(r=>`${r.region}: ${r.rate}`).join('\n');
}
export type TaxQuote={tax:number;rate:number;label:string;inclusive:boolean;
 /** Amount to ADD to the order total (0 when prices already include tax). */
 addedToTotal:number;region:string|null};
/** Tax for a discounted subtotal. Region rate (city, then country) wins. */
export function computeTax(raw:Record<string,any>,
 opts:{taxable:number;shipping?:number;city?:string;province?:string;country?:string}):TaxQuote{
 const t=normalizeTaxSettings(raw||{});
 const base=Math.max(0,Number(opts.taxable)||0)+(t.taxOnShipping?Math.max(0,Number(opts.shipping)||0):0);
 let rate=t.taxPercent,region:string|null=null;
 // City/province match as text; country matches canonical ISO, so a region
 // saved as "Pakistan"/"UAE"/"UK" hits checkout's market country PK/AE/GB.
 // Unknown destination country matches no country region (base rate).
 // Country is matched only against the country field — a province named
 // like a country (Georgia) never triggers that country's rate.
 for(const place of[opts.city,opts.province]){
  // dec30-next90: canonical place identity — "Lahore." / zero-width /
  // "Lahore, Punjab" spellings paid the base rate instead of the
  // seller's Lahore region rate. Empty canonical key matches nothing.
  const key=canonicalPlaceKey(place||'');
  const hit=key?t.taxRegionRates.find(r=>canonicalPlaceKey(r.region)===key):undefined;
  if(hit){rate=hit.rate;region=hit.region;break;}
 }
 if(!region){
  const dest=canonicalCountryCode(opts.country||'');
  const hit=dest?t.taxRegionRates.find(r=>canonicalCountryCode(r.region)===dest):undefined;
  if(hit){rate=hit.rate;region=hit.region;}
 }
 if(!t.taxEnabled||rate<=0||base<=0)
  return{tax:0,rate:t.taxEnabled?rate:0,label:t.taxLabel,inclusive:t.taxInclusive,addedToTotal:0,region};
 const round=(n:number)=>Math.round(n*100)/100;
 // Inclusive: extract the tax already inside the price. Exclusive: add on top.
 const tax=round(t.taxInclusive?base-base/(1+rate/100):base*rate/100);
 return{tax,rate,label:t.taxLabel,inclusive:t.taxInclusive,
  addedToTotal:t.taxInclusive?0:tax,region};
}

/** Per-market tax override (parity 09 C2): a market may set its own rate
 *  and/or inclusive-vs-exclusive display (EU prices include VAT, US adds
 *  sales tax) independently of the store setting. null = inherit store.
 *  Market rate override clears region rates (market country is the region);
 *  inclusive-only override keeps store rate + region rates. */
export function taxSettingsForMarket(settings:Record<string,any>,
 market:{taxPercent?:number|null;taxInclusive?:boolean|null}|null|undefined):Record<string,any>{
 if(!market||(market.taxPercent==null&&market.taxInclusive==null))return settings;
 const out={...settings};
 if(market.taxPercent!=null){out.taxEnabled=market.taxPercent>0;out.taxPercent=market.taxPercent;out.taxRegionRates=[];}
 if(market.taxInclusive!=null)out.taxInclusive=market.taxInclusive;
 return out;
}
