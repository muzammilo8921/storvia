/** dec31-next126: link ki chhant (collection/sort/rating/tag/brand/
 * qisam/sale/stock/per) na lagi ho to wajah amber mein, chup chaap
 * sab cheezein nahi. Wording lib/catalog catalogFilterNotice se. */
export function CatalogFilterNotice({notice}:{notice:string|null}){
 if(!notice)return null;
 return <p role="status" data-filter-notice style={{margin:'0 0 16px',
  padding:'12px 14px',borderRadius:14,background:'#fffbeb',color:'#92400e',
  border:'1px solid #fde68a',fontSize:14.5,lineHeight:1.55,
  overflowWrap:'anywhere'}}>{notice}</p>;
}
