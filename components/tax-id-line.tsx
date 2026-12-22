// Round 4 (agent 81) — tax settings: display the merchant's Tax ID / NTN.
//
// The settings form collects taxId with the promise "Shown on invoices"
// (components/store-settings-form.tsx), and the owner store page shows it,
// but customers/sellers never saw it on the order confirmation or the
// dashboard order detail — the two invoice-like surfaces. This component
// closes that gap: pass the store settings (object or raw JSON string from
// Store.settings) and it renders nothing unless a taxId is actually set,
// so stores without one are unchanged. Pure display, server-safe (no
// hooks), uses the same normalizeTaxSettings sanitising as checkout.
import {normalizeTaxSettings} from '@/lib/tax-settings';

function settingsObject(settings:any):Record<string,any>{
 if(typeof settings==='string'){
  try{const parsed=JSON.parse(settings);return parsed&&typeof parsed==='object'?parsed:{}}catch{return{}}
 }
 return settings&&typeof settings==='object'?settings:{};
}

/**
 * variant "row": a label/value row matching the confirmation totals list.
 * variant "note": a muted line for under the dashboard totals table.
 */
export function TaxIdLine({settings,variant='row'}:{settings:any;variant?:'row'|'note'}){
 const tax=normalizeTaxSettings(settingsObject(settings));
 if(!tax.taxId)return null;
 const label=`${tax.taxLabel} ID / NTN`;
 if(variant==='note')
  return <p className="muted">{label}: {tax.taxId}</p>;
 return <div className="row" style={{justifyContent:'space-between'}}>
  <span className="muted">{label}</span><span>{tax.taxId}</span>
 </div>;
}
