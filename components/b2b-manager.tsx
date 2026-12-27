'use client';
import {useState} from 'react';import {useRouter} from 'next/navigation';
import {money} from '@/lib/utils';
import {PhoneInput} from './country-select';
import CustomSelect from './custom-select';
import {useConfirm} from './modal-drawer';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';

type Company={id:string;name:string;email:string;phone:string;taxId:string;paymentTermsDays:number;
 priceListId?:string|null;priceList?:{id:string;name:string}|null;_count?:{orders:number;customers:number}};
type PriceList={id:string;name:string;percentOff:number;
 items:{id:string;productId:string;price:number;product?:{title:string;price:number}}[]};
type Product={id:string;title:string;price:number;status:string};
type OpenNet={id:string;number:string;total:number;createdAt:string;companyId?:string|null};

export function B2bManager({slug,currency,companies,priceLists,products,openNetOrders}:
 {slug:string;currency:string;companies:Company[];priceLists:PriceList[];products:Product[];openNetOrders:OpenNet[]}){
 const router=useRouter();const confirmDialog=useConfirm();const [err,setErr]=useState('');const [msg,setMsg]=useState('');const [busy,setBusy]=useState('');
 // Company form
 const [cId,setCId]=useState('');const [cName,setCName]=useState('');const [cEmail,setCEmail]=useState('');
 const [cPhone,setCPhone]=useState('');const [cTax,setCTax]=useState('');const [cTerms,setCTerms]=useState(0);
 const [cList,setCList]=useState('');
 // Price-list form: fixed prices entered as "Product title = price" via picker rows
 const [lId,setLId]=useState('');const [lName,setLName]=useState('');const [lPct,setLPct]=useState(0);
 const [lItems,setLItems]=useState<{productId:string;price:string}[]>([]);

 async function send(body:any,label:string){
  setBusy(label);setErr('');setMsg('');
  try{
   const r=await fetch(`/api/dashboard/${slug}/b2b`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const j=await r.json().catch(()=>({}));
   if(!r.ok){setErr(humanError({status:r.status,server:j.error,dataSafe:'Nothing was changed.'}));return false;}
   setMsg('Saved.');router.refresh();return true;
  }catch{setErr(NETWORK_ERROR());return false;}
  finally{setBusy('');}
 }
 const editCompany=(c:Company)=>{setCId(c.id);setCName(c.name);setCEmail(c.email||'');setCPhone(c.phone||'');
  setCTax(c.taxId||'');setCTerms(c.paymentTermsDays||0);setCList(c.priceListId||'');};
 const clearCompany=()=>{setCId('');setCName('');setCEmail('');setCPhone('');setCTax('');setCTerms(0);setCList('');};
 const editList=(l:PriceList)=>{setLId(l.id);setLName(l.name);setLPct(l.percentOff||0);
  setLItems(l.items.map(i=>({productId:i.productId,price:String(i.price)})));};
 const clearList=()=>{setLId('');setLName('');setLPct(0);setLItems([]);};
 const companyName=(id?:string|null)=>companies.find(c=>c.id===id)?.name||'Company';
 const openTotal=openNetOrders.reduce((s,o)=>s+o.total,0);

 return <div style={{display:'grid',gap:16}}>
  {err&&<p role="alert" style={{color:'#991b1b',fontWeight:700}}>{err}</p>}{msg&&<p role="status" style={{color:'#166534',fontWeight:700}}>{msg}</p>}
  {openNetOrders.length>0&&<section className="card" style={{padding:16}} aria-label="Unpaid net-terms invoices">
   <h2 style={{marginTop:0}}>Unpaid net-terms invoices · {money(openTotal,currency)}</h2>
   <ul style={{margin:0,paddingLeft:18}}>{openNetOrders.map(o=>
    <li key={o.id}>{o.number} · {companyName(o.companyId)} · {money(o.total,currency)} · {String(o.createdAt).slice(0,10)}</li>)}</ul>
   <p className="muted">Mark paid from Orders when payment arrives.</p>
  </section>}

  <section className="card" style={{padding:16}} aria-label="Companies">
   <h2 style={{marginTop:0}}>Companies</h2>
   {companies.length?<div style={{overflowX:'visible'}}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr>
     <th style={{textAlign:'left'}}>Company</th><th style={{textAlign:'left'}}>Price list</th>
     <th style={{textAlign:'left'}}>Terms</th><th style={{textAlign:'left'}}>Orders</th><th/></tr></thead><tbody>
     {companies.map(c=><tr key={c.id}>
      <td style={{padding:'8px 4px'}}><strong>{c.name}</strong>
       <span className="muted" style={{display:'block',fontSize:12}}>{[c.email,c.phone,c.taxId&&`Tax ID ${c.taxId}`].filter(Boolean).join(' · ')}</span></td>
      <td>{c.priceList?.name||'—'}</td><td>{c.paymentTermsDays?`Net ${c.paymentTermsDays}`:'Pay now'}</td>
      <td>{c._count?.orders??0}</td>
      <td style={{whiteSpace:'nowrap'}}><button type="button" className="btn secondary small" style={{minHeight:44}} onClick={()=>editCompany(c)}>Edit</button>{' '}
       <button type="button" className="btn danger small" style={{minHeight:44}} disabled={busy==='del-company'}
        onClick={async()=>{if(await confirmDialog({title:`Delete company ${c.name}?`,danger:true,description:'Past orders stay. The company loses its price list and payment terms.',confirmLabel:'Delete company',cancelLabel:'Keep company'}))send({action:'deleteCompany',id:c.id},'del-company');}}>Delete</button></td>
     </tr>)}</tbody></table></div>
    :<p className="muted">No companies yet. Add your first wholesale buyer below.</p>}
   <h3>{cId?'Edit company':'Add company'}</h3>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(180px,100%),1fr))',gap:10}}>
    <label>Company name<input className="input" value={cName} onChange={e=>setCName(e.target.value)}/></label>
    <label>Email<input className="input" type="email" value={cEmail} onChange={e=>setCEmail(e.target.value)}/></label>
    <div><label htmlFor="b2b-phone">Phone</label><PhoneInput id="b2b-phone" ariaLabel="Company phone" value={cPhone} onChange={setCPhone}/></div>
    <label>Tax ID (optional)<input className="input" value={cTax} onChange={e=>setCTax(e.target.value)}/></label>
    <label>Payment terms (days, 0 = pay now)<input className="input" type="number" min={0} max={365}
     value={cTerms||''} onChange={e=>setCTerms(Math.max(0,Number(e.target.value)||0))}/></label>
    <label>Price list<CustomSelect className="input" style={{width:'100%'}} aria-label="Price list" value={cList} onChange={e=>setCList(e.target.value)}>
     <option value="">Normal prices</option>
     {priceLists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</CustomSelect></label>
   </div>
   <div className="row" style={{gap:10,marginTop:12}}>
    <button type="button" className="btn" disabled={!cName.trim()||busy==='company'}
     onClick={async()=>{if(await send({action:cId?'updateCompany':'createCompany',id:cId||undefined,
      name:cName,email:cEmail,phone:cPhone,taxId:cTax,paymentTermsDays:cTerms,priceListId:cList||null},'company'))clearCompany();}}>
     {cId?'Save company':'Add company'}</button>
    {cId&&<button type="button" className="btn secondary" onClick={clearCompany}>Cancel</button>}
   </div>
  </section>

  <section className="card" style={{padding:16}} aria-label="Price lists">
   <h2 style={{marginTop:0}}>Price lists</h2>
   {priceLists.length?priceLists.map(l=><div key={l.id} style={{padding:'10px 0',borderTop:'1px solid #eee'}}>
     <strong>{l.name}</strong> <span className="muted">{l.percentOff?`${l.percentOff}% off everything`:''}
      {l.items.length?` · ${l.items.length} fixed price${l.items.length>1?'s':''}`:''}</span>
     {l.items.length>0&&<ul style={{margin:'6px 0',paddingLeft:18}}>{l.items.map(i=>
      <li key={i.id}>{i.product?.title||'Product'}: {money(i.price,currency)}
       {i.product&&<span className="muted"> (normal {money(i.product.price,currency)})</span>}</li>)}</ul>}
     <div className="row" style={{gap:10}}>
      <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={()=>editList(l)}>Edit</button>
      <button type="button" className="btn danger small" style={{minHeight:44}} disabled={busy==='del-list'}
       onClick={async()=>{if(await confirmDialog({title:`Delete price list ${l.name}?`,danger:true,description:'Companies using it return to normal prices.',confirmLabel:'Delete price list',cancelLabel:'Keep price list'}))
        send({action:'deletePriceList',id:l.id},'del-list');}}>Delete</button>
     </div></div>)
    :<p className="muted">No price lists yet. Example: “Wholesale” with 20% off.</p>}
   <h3>{lId?'Edit price list':'Add price list'}</h3>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(180px,100%),1fr))',gap:10}}>
    <label>Name<input className="input" value={lName} onChange={e=>setLName(e.target.value)} placeholder="Wholesale"/></label>
    <label>Percent off everything<input className="input" type="number" min={0} max={100}
     value={lPct||''} onChange={e=>setLPct(Math.min(100,Math.max(0,Number(e.target.value)||0)))}/></label>
   </div>
   <p className="muted" style={{marginBottom:6}}>Fixed prices (optional — these win over the percent off):</p>
   {lItems.map((row,i)=><div key={i} className="row" style={{gap:10,marginBottom:8,flexWrap:'wrap',width:'100%'}}>
     <CustomSelect className="input" style={{flex:'2 1 200px',minWidth:0}} value={row.productId} aria-label="Product"
      onChange={e=>setLItems(rows=>rows.map((r,j)=>j===i?{...r,productId:e.target.value}:r))}>
      <option value="">Choose product…</option>
      {products.map(p=><option key={p.id} value={p.id}>{p.title} · {money(p.price,currency)}</option>)}
     </CustomSelect>
     <input className="input" style={{flex:'1 1 120px'}} type="number" min={0} value={row.price} aria-label="Fixed price"
      placeholder="Fixed price" onChange={e=>setLItems(rows=>rows.map((r,j)=>j===i?{...r,price:e.target.value}:r))}/>
     <button type="button" className="btn secondary small" style={{minHeight:44}}
      onClick={()=>setLItems(rows=>rows.filter((_,j)=>j!==i))}>Remove</button>
    </div>)}
   <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={()=>setLItems(rows=>[...rows,{productId:'',price:''}])}>
    + Fixed price</button>
   <div className="row" style={{gap:10,marginTop:12}}>
    <button type="button" className="btn" disabled={!lName.trim()||busy==='list'}
     onClick={async()=>{const items=lItems.filter(r=>r.productId&&r.price!=='')
       .map(r=>({productId:r.productId,price:Number(r.price)}));
      if(await send({action:lId?'updatePriceList':'createPriceList',id:lId||undefined,
       name:lName,percentOff:lPct,items},'list'))clearList();}}>
     {lId?'Save price list':'Add price list'}</button>
    {lId&&<button type="button" className="btn secondary" onClick={clearList}>Cancel</button>}
   </div>
  </section>
 </div>;
}
