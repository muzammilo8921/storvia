'use client';
// dec31-next150 adaa: Discounts scoped a discount by pasting product/
// collection IDs, but the ID list silently stopped at an unordered
// first 200 of each — product 201+ had no ID anywhere in the panel
// (Products never shows one), so it could never be scoped, and the
// wall of "Title: id · Title: id" looked complete. Now: every
// product/collection (id+title only, A–Z from the page), searchable,
// counts named, shown matches capped honestly at 50.
import {useState} from 'react';

type Row={id:string;title:string};
const clean=(rows:unknown):Row[]=>{
  const seen=new Set<string>();const out:Row[]=[];
  for(const r of Array.isArray(rows)?rows:[]){
    if(!r||typeof r!=='object')continue;
    const id=typeof (r as any).id==='string'?(r as any).id.trim():'';
    if(!id||seen.has(id))continue;seen.add(id);
    const title=typeof (r as any).title==='string'&&(r as any).title.trim()
      ?(r as any).title.trim().slice(0,120):'Untitled';
    out.push({id,title});
  }
  return out;
};
const SHOW=50;

export function DiscountIdList({products:productsRaw,collections:collectionsRaw}:
  {products:Row[];collections:Row[]}){
  const products=clean(productsRaw);
  const collections=clean(collectionsRaw);
  const [q,setQ]=useState('');
  const [copied,setCopied]=useState('');
  const [copyErr,setCopyErr]=useState('');
  if(!products.length&&!collections.length)return null;
  const needle=q.trim().toLowerCase();
  const match=(r:Row)=>!needle
    ||r.title.toLowerCase().includes(needle)
    ||r.id.toLowerCase().includes(needle);
  const pHits=products.filter(match);
  const cHits=collections.filter(match);
  const shown=pHits.slice(0,SHOW).length+cHits.slice(0,SHOW).length;
  const totalHits=pHits.length+cHits.length;
  const group=(label:string,hits:Row[])=>hits.length>0&&(
    <div style={{marginTop:10}}>
      <b style={{fontSize:13}}>{label} ({hits.length})</b>
      {hits.slice(0,SHOW).map(r=>(
        <div key={r.id} className="disc-id-row150"
          style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',
            padding:'6px 0',borderTop:'1px solid var(--border,#e5e7eb)'}}>
          <span style={{flex:'1 1 160px',minWidth:0,overflowWrap:'anywhere'}}>{r.title}</span>
          <code style={{overflowWrap:'anywhere'}}>{r.id}</code>
          <button type="button" className="btn secondary small" style={{minHeight:44}}
            aria-label={`Copy ID of ${r.title}`}
            onClick={async()=>{try{await navigator.clipboard.writeText(r.id);
              setCopyErr('');setCopied(r.id);}
              catch{setCopied('');setCopyErr('Copy did not work — select the ID and copy it yourself.');}}}>
            {copied===r.id?'Copied':'Copy ID'}</button>
        </div>))}
    </div>);
  return <details className="card" style={{marginBottom:16}}>
    <summary style={{minHeight:44,cursor:'pointer'}}>
      Product / collection IDs ({products.length} product{products.length===1?'':'s'}
      {' · '}{collections.length} collection{collections.length===1?'':'s'})
    </summary>
    <input className="input" type="search" enterKeyHint="search"
      aria-label="Search product or collection IDs" placeholder="Search by name…"
      value={q} onChange={e=>{setQ(e.target.value);setCopied('');setCopyErr('');}}
      style={{marginTop:10,maxWidth:360,width:'100%'}}/>
    {copyErr&&<p role="alert" style={{color:'#b91c1c',fontWeight:650,fontSize:13.5}}>{copyErr}</p>}
    {totalHits===0
      ?<p className="muted" role="status">No product or collection matches “{q.trim().slice(0,60)}”.</p>
      :<>{group('Products',pHits)}{group('Collections',cHits)}
        {shown<totalHits&&<p className="muted" role="status" style={{fontSize:13}}>
          Showing first {shown} of {totalHits} matches — search by name to narrow it down.</p>}</>}
  </details>;
}
