'use client';
import CustomSelect from './custom-select';
// Merchant editor for a testimonials section (agent 056). Structured rows
// (name/city/rating/review/verified) that serialize into the section's
// existing `text` field — no schema or API change. Drop into theme-editor
// where section.type==='testimonials' (see complete100/056.md).
import {useState} from 'react';
import {parseTestimonials,serializeTestimonials,type Testimonial} from '@/lib/testimonials';

// No pre-selected 5★: a rating is published only if the seller picks one.
const blank=():Testimonial=>({name:'',city:'',rating:null,text:'',verified:false});
export function TestimonialsEditor({value,onChange}:{value:string;onChange:(text:string)=>void}){
 const [rows,setRows]=useState<Testimonial[]>(()=>{
  const p=parseTestimonials(value,24);return p.length?p:[blank()];});
 const update=(next:Testimonial[])=>{setRows(next);onChange(serializeTestimonials(next));};
 const set=(i:number,patch:Partial<Testimonial>)=>
  update(rows.map((r,j)=>j===i?{...r,...patch}:r));
 return <div style={{display:'grid',gap:14}}>
  {rows.map((r,i)=><div key={i} className="card" style={{padding:16,display:'grid',gap:10}}>
   <div className="row" style={{gap:10,flexWrap:'wrap'}}>
    <input className="input" style={{flex:'1 1 160px'}} placeholder="Customer name"
     value={r.name} maxLength={60} onChange={e=>set(i,{name:e.target.value})}/>
    <input className="input" style={{flex:'1 1 120px'}} placeholder="City"
     value={r.city} maxLength={60} onChange={e=>set(i,{city:e.target.value})}/>
    <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13.5}}>Rating
     <CustomSelect className="input" style={{width:'auto'}} value={r.rating??''}
      onChange={e=>set(i,{rating:e.target.value===''?null:parseFloat(e.target.value)})}>
      <option value="">No rating</option>
      {[5,4.5,4,3.5,3,2.5,2,1.5,1].map(n=><option key={n} value={n}>{n} ★</option>)}
     </CustomSelect></label>
    <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13.5}}>
     <input type="checkbox" checked={r.verified}
      onChange={e=>set(i,{verified:e.target.checked})}/>Verified buyer</label>
    <button type="button" className="btn secondary small" disabled={rows.length===1}
     onClick={()=>update(rows.filter((_,j)=>j!==i))}>Remove</button>
   </div>
   <textarea className="input" rows={2} maxLength={600} placeholder="What did they say?"
    value={r.text} onChange={e=>set(i,{text:e.target.value})}/>
  </div>)}
  <button type="button" className="btn secondary small" disabled={rows.length>=24}
   onClick={()=>update([...rows,blank()])}>+ Add review</button>
  <p className="muted" style={{fontSize:12.5,margin:0}}>
   Add only reviews real customers actually gave you — never invent names,
   ratings or quotes. Only tick “Verified buyer” for real orders; it shows
   a ✓ badge on your store. Leave this empty and the section stays hidden.</p>
 </div>;
}
