import {parsePriceFilter,priceFilterNotice} from '@/lib/search';
/** Kam se kam / zyada se zyada qeemat khaanay — /shop, collection aur
 * /search teeno yahi istemaal karte hain taake drift na ho (dec31-next125:
 * search par type=number tha, "Rs 500"/Urdu digits paste chup chaap khaali
 * ho jata tha; shop par ghalat text bina wajah ghayab ho jata tha).
 * Jo bound na chale, shopper ka likha hua text khaane mein rehta hai aur
 * wajah Roman mein neeche aati hai; ulta min/max bhi naam le kar bataya
 * jata hai. Chhant ki asal qeemat parsePriceFilter hi tay karta hai. */
export function PriceFilterFields({currency,sp}:{currency:string;sp:any}){
 const price=parsePriceFilter(sp);
 const notice=priceFilterNotice(sp,currency);
 const raw=(v:any)=>String((Array.isArray(v)?v[0]:v)??'').trim().slice(0,40);
 // Applied bounds show the applied value (swapped pair corrected, notice
 // explains); a bound that did not apply keeps the typed text to fix.
 const minVal=price.min!==undefined?price.min:raw(sp?.min);
 const maxVal=price.max!==undefined?price.max:raw(sp?.max);
 const style:React.CSSProperties={flex:'1 1 130px',minWidth:'min(130px,100%)',fontSize:16,minHeight:52};
 return <>
  <input className="input" type="text" name="min" inputMode="decimal" autoComplete="off" enterKeyHint="search"
   aria-label={`Kam se kam qeemat (${currency})`} placeholder={`Kam se kam ${currency}`}
   defaultValue={minVal} style={style}/>
  <input className="input" type="text" name="max" inputMode="decimal" autoComplete="off" enterKeyHint="search"
   aria-label={`Zyada se zyada qeemat (${currency})`} placeholder={`Zyada se zyada ${currency}`}
   defaultValue={maxVal} style={style}/>
  {notice&&<p data-price-notice role="status" style={{flex:'1 1 100%',margin:0,padding:'10px 14px',
   borderRadius:14,fontSize:14,lineHeight:1.5,background:'#fffbeb',color:'#92400e',
   border:'1px solid rgba(146,64,14,.25)',overflowWrap:'anywhere'}}>{notice}</p>}
 </>;
}
