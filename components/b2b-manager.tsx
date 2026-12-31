'use client';
import {useEffect,useRef,useState} from 'react';import {useRouter} from 'next/navigation';
import {money} from '@/lib/utils';
import {PhoneInput} from './country-select';
import CustomSelect from './custom-select';
import {useConfirm} from './modal-drawer';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {useUnsavedGuard} from './use-unsaved-guard';
import {SaveStatus} from './save-status';

type Company={id:string;name:string;email:string;phone:string;taxId:string;paymentTermsDays:number;
 priceListId?:string|null;priceList?:{id:string;name:string}|null;_count?:{orders:number;customers:number}};
type PriceList={id:string;name:string;percentOff:number;
 items:{id:string;productId:string;price:number;product?:{title:string;price:number}}[]};
type Product={id:string;title:string;price:number;status:string};
type OpenNet={id:string;number:string;total:number;createdAt:string;companyId?:string|null};

const bStr=(v:any)=>typeof v==='string'?v:'';
const bNum=(v:any)=>typeof v==='number'&&Number.isFinite(v)?v:0;
const bRows=(v:any)=>{const seen=new Set<string>();return (Array.isArray(v)?v:[]).filter((r:any)=>{
 if(!r||typeof r!=='object'||typeof r.id!=='string'||!r.id||seen.has(r.id))return false;seen.add(r.id);return true;});};
export function B2bManager({slug,currency,companies:rawCompanies,priceLists:rawLists,products:rawProducts,openNetOrders:rawOpen}:
 {slug:string;currency:string;companies:Company[];priceLists:PriceList[];products:Product[];openNetOrders:OpenNet[]}){
 // Corrupt/legacy rows (null, object name, string money, dup ids) crashed
 // the whole panel or printed invented totals — normalise once.
 const companies:Company[]=bRows(rawCompanies).map((c:any)=>({id:c.id,name:bStr(c.name)||'Company',
  email:bStr(c.email),phone:bStr(c.phone),taxId:bStr(c.taxId),
  paymentTermsDays:Math.min(365,Math.max(0,Math.trunc(bNum(c.paymentTermsDays)))),
  priceListId:bStr(c.priceListId)||null,
  priceList:c.priceList&&typeof c.priceList==='object'?{id:bStr(c.priceList.id),name:bStr(c.priceList.name)||'Price list'}:null,
  _count:{orders:Math.max(0,Math.trunc(bNum(c._count?.orders))),customers:Math.max(0,Math.trunc(bNum(c._count?.customers)))}}));
 const priceLists:PriceList[]=bRows(rawLists).map((l:any)=>({id:l.id,name:bStr(l.name)||'Price list',
  percentOff:Math.min(100,Math.max(0,bNum(l.percentOff))),
  items:bRows(l.items).map((i:any)=>({id:i.id,productId:bStr(i.productId),price:Math.max(0,bNum(i.price)),
   product:i.product&&typeof i.product==='object'?{title:bStr(i.product.title)||'Product',price:Math.max(0,bNum(i.product.price))}:undefined}))}));
 const products:Product[]=bRows(rawProducts).map((p:any)=>({id:p.id,title:bStr(p.title)||'Product',
  price:Math.max(0,bNum(p.price)),status:bStr(p.status)}));
 const openNetOrders:OpenNet[]=bRows(rawOpen).map((o:any)=>{const d=new Date(o.createdAt);
  return {id:o.id,number:bStr(o.number)||'Order',total:Math.max(0,bNum(o.total)),
  createdAt:isNaN(d.getTime())||d.getFullYear()>2100?'':d.toISOString().slice(0,10),
  companyId:bStr(o.companyId)||null};});
 const router=useRouter();const confirmDialog=useConfirm();const [busy,setBusy]=useState('');
 // First-tap lock incl. confirms: busy state was stale same-tick, so a
 // double-tap queued a second confirm / sent twice.
 const acting=useRef(false);
 const withLock=async(fn:()=>Promise<void>)=>{if(acting.current)return;acting.current=true;
  try{await fn()}finally{acting.current=false}};
 const [res,setRes]=useState<Record<string,{msg?:string;err?:string}>>({});
 // Company form
 const [cId,setCId]=useState('');const [cName,setCName]=useState('');const [cEmail,setCEmail]=useState('');
 const [cPhone,setCPhone]=useState('');const [cTax,setCTax]=useState('');const [cTerms,setCTerms]=useState(0);const [cTermsText,setCTermsText]=useState<string|null>(null);
 const [cList,setCList]=useState('');
 // Price-list form: fixed prices entered as "Product title = price" via picker rows
 const [lId,setLId]=useState('');const [lName,setLName]=useState('');const [lPct,setLPct]=useState(0);
 const [lItems,setLItems]=useState<{productId:string;price:string}[]>([]);

 // Results render in the section tapped (company/list form save row, or
 // above its table for deletes) — not one line at the very top, far from
 // both Save buttons below the tables.
 async function send(body:any,label:string,slot:string,okMsg='Saved.'){
  setBusy(label);setRes(r=>({...r,[slot]:{}}));
  try{
   const r=await fetch(`/api/dashboard/${slug}/b2b`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const j=await r.json().catch(()=>({}));
   // Only ok:true may claim Saved; creates must echo the new row id
   // (update/delete return ok-only in the real API). A no-echo 200 used
   // to clear the typed form as if it had saved.
   const needsEcho=String(body?.action||'').startsWith('create');
   /* Create echo must name what was typed: "Ghost Co"/"Ghost List"
      read Saved and cleared the form (next76). Server lowercases
      company email and dedupes fixed-price items by product. */
   const dedupItems=[...new Map((body?.items||[]).map((i:any)=>[i.productId,i.price])).entries()];
   const echoOk=!needsEcho||(typeof j?.data?.id==='string'&&!!j.data.id&&(body.action==='createCompany'
     ?j.data.name===body.name&&j.data.email===String(body.email||'').toLowerCase()
       &&j.data.paymentTermsDays===body.paymentTermsDays
       &&(j.data.priceListId||null)===(body.priceListId||null)
     :j.data.name===body.name&&j.data.percentOff===body.percentOff
       &&Array.isArray(j.data.items)&&j.data.items.length===dedupItems.length
       &&dedupItems.every(([pid,price])=>j.data.items.some((i:any)=>i&&i.productId===pid&&i.price===price))));
   if(!r.ok||j?.ok!==true||!echoOk){
    const st=r.status;setRes(prev=>({...prev,[slot]:{err:r.ok&&j?.ok===true
     ?'Saved could not be confirmed — check the list before adding again. Your typing is kept.'
     :humanError({status:st,server:typeof j?.error==='string'?j.error:undefined,dataSafe:'Nothing was changed.'})}}));return false;}
   setRes(r=>({...r,[slot]:{msg:okMsg}}));router.refresh();return true;
  }catch{setRes(r=>({...r,[slot]:{err:NETWORK_ERROR()}}));return false;}
  finally{setBusy('');}
 }
 const slotRes=(slot:string)=><>{res[slot]?.err&&<p role="alert" style={{color:'#991b1b',fontWeight:700}}>{res[slot].err}</p>}{res[slot]?.msg&&<p role="status" style={{color:'#166534',fontWeight:700}}>{res[slot].msg}</p>}</>;
 // True dirty vs the loaded snapshot: opening Edit untouched is not
 // "unsaved", and sidebar/bottom-nav leave now asks like in-page Edit did.
 const [cSnap,setCSnap]=useState(()=>JSON.stringify(['','','','','',0,'']));
 const [lSnap,setLSnap]=useState(()=>JSON.stringify(['','',0,[]]));
 const dirtyCompany=JSON.stringify([cId,cName,cEmail,cPhone,cTax,cTerms,cList])!==cSnap;
 const dirtyList=JSON.stringify([lId,lName,lPct,lItems])!==lSnap;
 const cRef=useRef('');cRef.current=JSON.stringify([cId,cName,cEmail,cPhone,cTax,cTerms,cList]);
 const lRef=useRef('');lRef.current=JSON.stringify([lId,lName,lPct,lItems]);
 useUnsavedGuard(dirtyCompany||dirtyList,'B2B changes');
 // A stale error/"Saved." sat by the form while the seller typed the fix
 // (or a whole new company) — clear it on the next edit of that form.
 useEffect(()=>{setRes(r=>r.company?{...r,company:dirtyCompany?{}:{err:undefined,msg:r.company.msg}}:r)},
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [cName,cEmail,cPhone,cTax,cTerms,cList]);
 useEffect(()=>{setRes(r=>r.list?{...r,list:dirtyList?{}:{err:undefined,msg:r.list.msg}}:r)},
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [lName,lPct,lItems]);
 const editCompany=(c:Company)=>{setCId(c.id);setCName(c.name);setCEmail(c.email||'');setCPhone(c.phone||'');
  setCTax(c.taxId||'');setCTerms(c.paymentTermsDays||0);setCList(c.priceListId||'');
  setCSnap(JSON.stringify([c.id,c.name,c.email||'',c.phone||'',c.taxId||'',c.paymentTermsDays||0,c.priceListId||'']));
  setRes(r=>({...r,company:{}}));
  // Edit form is below the table: tap looked like nothing happened.
  setTimeout(()=>{const el=document.getElementById('b2b-company-name');el?.scrollIntoView({block:'center'});el?.focus();},60);};
 const clearCompany=()=>{setCId('');setCName('');setCEmail('');setCPhone('');setCTax('');setCTerms(0);setCList('');
  setCSnap(JSON.stringify(['','','','','',0,'']));};
 const guardCompany=async()=>!dirtyCompany||await confirmDialog({title:'Discard the company form?',description:'What you typed below is not saved yet.',confirmLabel:'Discard',cancelLabel:'Keep typing',danger:true});
 const guardList=async()=>!dirtyList||await confirmDialog({title:'Discard the price-list form?',description:'What you typed below is not saved yet.',confirmLabel:'Discard',cancelLabel:'Keep typing',danger:true});
 const incompleteRows=lItems.filter(r=>!(r.productId&&r.price!=='')).length;
 const dupRows=lItems.filter(r=>r.productId).length!==new Set(lItems.filter(r=>r.productId).map(r=>r.productId)).size;
 const badPrice=lItems.some(r=>r.price!==''&&!(Number(r.price)>0));
 const listProblem=incompleteRows?'A fixed-price row is half filled — pick the product and its price, or Remove that row. Nothing is saved until it is complete.':dupRows?'The same product is in two fixed-price rows — keep one row per product.':badPrice?'A fixed price of 0 would give that product away free — type a real price or Remove the row.':'';
 const editList=(l:PriceList)=>{setLId(l.id);setLName(l.name);setLPct(l.percentOff||0);
  const items=l.items.map(i=>({productId:i.productId,price:String(i.price)}));setLItems(items);
  setLSnap(JSON.stringify([l.id,l.name,l.percentOff||0,items]));
  setRes(r=>({...r,list:{}}));
  setTimeout(()=>{const el=document.getElementById('b2b-list-name');el?.scrollIntoView({block:'center'});el?.focus();},60);};
 const clearList=()=>{setLId('');setLName('');setLPct(0);setLItems([]);
  setLSnap(JSON.stringify(['','',0,[]]));};
 const companyName=(id?:string|null)=>companies.find(c=>c.id===id)?.name||'Company';
 // Cross-field contradictions saved silently (next95): a "wholesale"
 // fixed price above the normal price, two companies on one email
 // (orders/customers link by email), two lists with one name.
 const dupEmail=(()=>{const seen=new Map<string,string>();for(const c of companies){const e=c.email.trim().toLowerCase();
   if(!e)continue;if(seen.has(e))return e;seen.set(e,c.id);}return '';})();
 const formDupEmail=!!cEmail.trim()&&companies.some(c=>c.id!==cId&&c.email.trim().toLowerCase()===cEmail.trim().toLowerCase());
 const formDupList=!!lName.trim()&&priceLists.some(l=>l.id!==lId&&l.name.trim().toLowerCase()===lName.trim().toLowerCase());
 const overNormal=(pid:string,price:string)=>{const p=products.find(x=>x.id===pid);
   return p&&Number(price)>p.price?p:null;};
 const openTotal=openNetOrders.reduce((s,o)=>s+o.total,0);

 return <div style={{display:'grid',gap:16}}>
  <style>{`@media(max-width:640px){.b2b-table th:nth-child(4),.b2b-table td:nth-child(4){display:none}.b2b-table th{font-size:11px;letter-spacing:0}
   /* Actions column was 18% — Edit/Delete clipped to "elet" at 390px. */
   .b2b-table{table-layout:auto!important}
   .b2b-table td:last-child{width:1%;white-space:nowrap}
   .b2b-table td:last-child .btn{padding:6px 10px;white-space:nowrap}}`}</style>
  {openNetOrders.length>0&&<section className="card" style={{padding:16}} aria-label="Unpaid net-terms invoices">
   <h2 style={{marginTop:0}}>Unpaid net-terms invoices · {money(openTotal,currency)}</h2>
   <ul style={{margin:0,paddingLeft:18}}>{openNetOrders.map(o=>
    <li key={o.id}>{o.number} · {companyName(o.companyId)} · {money(o.total,currency)} · {o.createdAt||'date unknown'}</li>)}</ul>
   <p className="muted">Mark paid from Orders when payment arrives.</p>
  </section>}

  <section className="card" style={{padding:16}} aria-label="Companies">
   <h2 style={{marginTop:0}}>Companies</h2>{slotRes('companies')}
   {dupEmail&&<p role="alert" style={{color:'#b45309',fontWeight:700}}>⚠ Two companies share the same email ({dupEmail}) — orders and customers link by email, so check which company it belongs to.</p>}
   {companies.length?<div style={{overflowX:'visible'}}><table className="b2b-table" style={{width:'100%',borderCollapse:'collapse',tableLayout:'fixed'}}><colgroup><col style={{width:'32%'}}/><col style={{width:'17%'}}/><col style={{width:'13%'}}/><col style={{width:'10%'}}/><col style={{width:'28%'}}/></colgroup><thead><tr>
     <th style={{textAlign:'left'}}>Company</th><th style={{textAlign:'left'}}>Price list</th>
     <th style={{textAlign:'left'}}>Terms</th><th style={{textAlign:'left'}}>Orders</th><th/></tr></thead><tbody>
     {companies.map(c=><tr key={c.id}>
      <td style={{padding:'8px 4px'}}><strong>{c.name}</strong>
       <span className="muted" style={{display:'block',fontSize:13}}>{[c.email,c.phone,c.taxId&&`Tax ID ${c.taxId}`].filter(Boolean).join(' · ')}</span></td>
      <td>{c.priceList?.name||'—'}</td><td>{c.paymentTermsDays?`Net ${c.paymentTermsDays}`:'Pay now'}</td>
      <td>{c._count?.orders??0}</td>
      <td style={{overflowWrap:'anywhere'}}><span className="row" style={{gap:6,flexWrap:'wrap'}}><button type="button" className="btn secondary small" style={{minHeight:44}} onClick={()=>withLock(async()=>{if(await guardCompany())editCompany(c);})}>Edit</button>{' '}
       <button type="button" className="btn danger small" style={{minHeight:44}} disabled={busy==='del-company'}
        onClick={()=>withLock(async()=>{const openHere=cId===c.id;const atTap=cRef.current;
         if(await confirmDialog({title:`Delete company ${c.name}?`,danger:true,description:'Past orders stay. The company loses its price list and payment terms.'+(openHere?(dirtyCompany?' Your unsaved edits to it below will be discarded and the edit form will close.':' The edit form open below will close.'):''),confirmLabel:'Delete company',cancelLabel:'Keep company'}))
          {if(await send({action:'deleteCompany',id:c.id},'del-company','companies','Company deleted.')&&openHere){
           // Typing during the delete is a new unsaved company, not eaten.
           if(cRef.current!==atTap){setCId('');setCSnap(JSON.stringify(['','','','','',0,'']));
            setRes(r=>({...r,company:{msg:'Company deleted — what you typed is kept below as a new unsaved company.'}}));}
           else clearCompany();}}})}>Delete</button></span></td>
     </tr>)}</tbody></table></div>
    :<p className="muted">No companies yet. Add your first wholesale buyer below.</p>}
   <h3>{cId?'Edit company':'Add company'}</h3>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(180px,100%),1fr))',gap:10}}>
    <label>Company name<input id="b2b-company-name" className="input" autoComplete="off" value={cName} onChange={e=>setCName(e.target.value)}
     aria-invalid={!cName.trim()&&dirtyCompany} aria-describedby={!cName.trim()&&dirtyCompany?'b2b-company-name-err':undefined}/>
    {!cName.trim()&&dirtyCompany&&<span id="b2b-company-name-err" role="alert" style={{color:'#b91c1c',fontWeight:650}}>Give the company a name first — Save stays off until then.</span>}</label>
    <label>Email<input className="input" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} style={{minHeight:48,fontSize:16}} value={cEmail} onChange={e=>setCEmail(e.target.value)} aria-invalid={!!cEmail&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cEmail.trim())}/>{!!cEmail&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cEmail.trim())&&<span role="alert" style={{color:'#b91c1c',fontWeight:650}}>That email looks incomplete.</span>}</label>
    <div><label htmlFor="b2b-phone">Phone</label><PhoneInput autoComplete="off" id="b2b-phone" ariaLabel="Company phone" value={cPhone} onChange={setCPhone}/></div>
    <label>Tax ID (optional)<input className="input" autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={cTax} onChange={e=>setCTax(e.target.value)}/></label>
    <label>Payment terms (days, 0 = pay now)<input className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="numeric" step={1} min={0} max={365}
     value={cTermsText??(cTerms||'')} style={{minHeight:48,fontSize:16}} aria-invalid={cTermsText!==null&&cTermsText!==''&&!/^\d+$/.test(cTermsText.trim())}
     onChange={e=>{setCTermsText(e.target.value);const n=Number(e.target.value);if(Number.isInteger(n))setCTerms(Math.min(365,Math.max(0,n)));}}
     onBlur={()=>setCTermsText(null)}/>{cTermsText!==null&&cTermsText!==''&&!/^\d+$/.test(cTermsText.trim())
      ?<span role="alert" style={{color:'#b91c1c',fontWeight:650}}>Whole days only — e.g. 30.</span>
      :cTerms>=365&&<span className="muted">365 days is the longest terms.</span>}</label>
    <label>Price list<CustomSelect className="input" style={{width:'100%'}} aria-label="Price list" value={cList} onChange={e=>setCList(e.target.value)}>
     <option value="">Normal prices</option>
     {priceLists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</CustomSelect></label>
   </div>
   {slotRes('company')}
   <div className="row" style={{gap:10,marginTop:12,alignItems:'center',flexWrap:'wrap'}}>
    {(cId||dirtyCompany)&&<SaveStatus dirty={dirtyCompany} busy={busy==='company'}/>}
    <button type="button" className="btn" style={{minHeight:48}} disabled={!cName.trim()||busy==='company'||(cTermsText!==null&&cTermsText!==''&&!/^\d+$/.test(cTermsText.trim()))||(!!cEmail&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cEmail.trim()))}
     onClick={()=>withLock(async()=>{const sent=cRef.current;
      if(await send({action:cId?'updateCompany':'createCompany',id:cId||undefined,
      name:cName,email:cEmail,phone:cPhone,taxId:cTax,paymentTermsDays:cTerms,priceListId:cList||null},'company','company')){
       if(cRef.current!==sent){setCSnap(sent);
        setRes(r=>({...r,company:{msg:'Saved — your newer edits are not saved yet.'}}));}
       else clearCompany();}})}>
     {cId?'Save company':'Add company'}</button>
    {formDupEmail&&<span role="alert" style={{color:'#b45309',fontWeight:700}}>Another company already uses this email — orders link by email, so this may mix the two companies up.</span>}
    {cId&&<button type="button" className="btn secondary" style={{minHeight:48}} onClick={()=>withLock(async()=>{if(await guardCompany())clearCompany();})}>Cancel</button>}
   </div>
  </section>

  <section className="card" style={{padding:16}} aria-label="Price lists">
   <h2 style={{marginTop:0}}>Price lists</h2>{slotRes('lists')}
   {priceLists.length?priceLists.map(l=><div key={l.id} style={{padding:'10px 0',borderTop:'1px solid #eee'}}>
     <strong>{l.name}</strong> <span className="muted">{l.percentOff?`${l.percentOff}% off everything`:''}
      {l.items.length?` · ${l.items.length} fixed price${l.items.length>1?'s':''}`:''}</span>
     {l.items.length>0&&<ul style={{margin:'6px 0',paddingLeft:18}}>{l.items.map(i=>
      <li key={i.id}>{i.product?.title||'Product'}: {money(i.price,currency)}
       {i.product&&<span className="muted"> (normal {money(i.product.price,currency)})</span>}
       {i.product&&i.price>i.product.price&&<span role="alert" style={{color:'#b45309',fontWeight:700}}> ⚠ more than the normal price — companies on this list pay extra for it</span>}</li>)}</ul>}
     <div className="row" style={{gap:10}}>
      <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={()=>withLock(async()=>{if(await guardList())editList(l);})}>Edit</button>
      <button type="button" className="btn danger small" style={{minHeight:44}} disabled={busy==='del-list'}
       onClick={()=>withLock(async()=>{const openHere=lId===l.id;const atTap=lRef.current;
        if(await confirmDialog({title:`Delete price list ${l.name}?`,danger:true,description:'Companies using it return to normal prices.'+(openHere?(dirtyList?' Your unsaved edits to it below will be discarded and the edit form will close.':' The edit form open below will close.'):''),confirmLabel:'Delete price list',cancelLabel:'Keep price list'}))
         {if(await send({action:'deletePriceList',id:l.id},'del-list','lists','Price list deleted.')&&openHere){
          if(lRef.current!==atTap){setLId('');setLSnap(JSON.stringify(['','',0,[]]));
           setRes(r=>({...r,list:{msg:'Price list deleted — what you typed is kept below as a new unsaved price list.'}}));}
          else clearList();}}})}>Delete</button>
     </div></div>)
    :<p className="muted">No price lists yet. Example: “Wholesale” with 20% off.</p>}
   <h3>{lId?'Edit price list':'Add price list'}</h3>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(180px,100%),1fr))',gap:10}}>
    <label>Name<input id="b2b-list-name" className="input" value={lName} onChange={e=>setLName(e.target.value)} placeholder="Wholesale"
     aria-invalid={!lName.trim()&&dirtyList} aria-describedby={!lName.trim()&&dirtyList?'b2b-list-name-err':undefined}/>
    {!lName.trim()&&dirtyList&&<span id="b2b-list-name-err" role="alert" style={{color:'#b91c1c',fontWeight:650}}>Give the price list a name first — Save stays off until then.</span>}</label>
    <label>Percent off everything<input className="input" type="number" onWheel={e=>e.currentTarget.blur()} inputMode="decimal" min={0} max={100}
     value={lPct||''} onChange={e=>setLPct(Math.min(100,Math.max(0,Number(e.target.value)||0)))}/></label>
   </div>
   <p className="muted" style={{marginBottom:6}}>Fixed prices (optional — these win over the percent off):</p>{listProblem&&<p role="alert" style={{color:'#b91c1c',fontWeight:650}}>{listProblem}</p>}{lPct>=100&&<p role="alert" style={{color:'#b91c1c',fontWeight:650}}>100% off — companies on this list pay nothing for products.</p>}
   {lItems.map((row,i)=><div key={i} className="row" style={{gap:10,marginBottom:8,flexWrap:'wrap',width:'100%'}}>
     <CustomSelect className="input" style={{flex:'2 1 200px',minWidth:0}} value={row.productId} aria-label="Product"
      onChange={e=>setLItems(rows=>rows.map((r,j)=>j===i?{...r,productId:e.target.value}:r))}>
      <option value="">Choose product…</option>
      {products.map(p=><option key={p.id} value={p.id}>{p.title} · {money(p.price,currency)}</option>)}
     </CustomSelect>
     <input className="input" data-b2b-price={i} style={{flex:'1 1 120px'}} type="number" onWheel={e=>e.currentTarget.blur()} inputMode="decimal" min={0} value={row.price} aria-label="Fixed price"
      placeholder="Fixed price" onChange={e=>setLItems(rows=>rows.map((r,j)=>j===i?{...r,price:e.target.value}:r))}/>
     {overNormal(row.productId,row.price)&&<span role="alert" style={{color:'#b45309',fontWeight:700,alignSelf:'center'}}>⚠ More than the normal price ({money(overNormal(row.productId,row.price)!.price,currency)}) — this company price is higher, not wholesale.</span>}
     <button type="button" className="btn secondary small" style={{minHeight:44}}
      onClick={()=>{setLItems(rows=>rows.filter((_,j)=>j!==i));setTimeout(()=>document.querySelector<HTMLButtonElement>('[data-b2b-add]')?.focus(),60)}}>Remove</button>
    </div>)}
   <button type="button" data-b2b-add className="btn secondary small" style={{minHeight:44}} onClick={()=>{const n=lItems.length;setLItems(rows=>[...rows,{productId:'',price:''}]);setTimeout(()=>document.querySelector<HTMLInputElement>(`input[data-b2b-price="${n}"]`)?.focus(),60)}}>
    + Fixed price</button>
   {slotRes('list')}
   <div className="row" style={{gap:10,marginTop:12,alignItems:'center',flexWrap:'wrap'}}>
    {(lId||dirtyList)&&<SaveStatus dirty={dirtyList} busy={busy==='list'}/>}
    <button type="button" className="btn" style={{minHeight:48}} disabled={!lName.trim()||busy==='list'||!!listProblem}
     onClick={()=>withLock(async()=>{if(lPct>=100&&!await confirmDialog({title:'100% off everything?',description:'Companies on this list pay nothing for products. Fixed prices below still apply.',confirmLabel:'Save 100% off',cancelLabel:'Go back',danger:true}))return;const items=lItems.filter(r=>r.productId&&r.price!=='')
       .map(r=>({productId:r.productId,price:Number(r.price)}));const sent=lRef.current;
      if(await send({action:lId?'updatePriceList':'createPriceList',id:lId||undefined,
       name:lName,percentOff:lPct,items},'list','list')){
       if(lRef.current!==sent){setLSnap(sent);
        setRes(r=>({...r,list:{msg:'Saved — your newer edits are not saved yet.'}}));}
       else clearList();}})}>
     {lId?'Save price list':'Add price list'}</button>
    {formDupList&&<span role="alert" style={{color:'#b45309',fontWeight:700}}>Another price list already has this name — companies will be hard to tell apart.</span>}
    {lId&&<button type="button" className="btn secondary" style={{minHeight:48}} onClick={()=>withLock(async()=>{if(await guardList())clearList();})}>Cancel</button>}
   </div>
  </section>
 </div>;
}
