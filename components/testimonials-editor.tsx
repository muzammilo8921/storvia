'use client';
import CustomSelect from './custom-select';
// Merchant editor for a testimonials section (agent 056). Structured rows
// (name/city/rating/review/verified) that serialize into the section's
// existing `text` field — no schema or API change. Controlled: the
// parent (theme editor) owns saving/guarding, so no second guard here.
import {useEffect,useRef,useState} from 'react';
import {parseTestimonials,serializeTestimonials,type Testimonial} from '@/lib/testimonials';
import {useConfirm} from './modal-drawer';

// No pre-selected 5★: a rating is published only if the seller picks one.
const blank=():Testimonial=>({name:'',city:'',rating:null,text:'',verified:false});
const rowsFrom=(value:string)=>{const p=parseTestimonials(value,24);return p.length?p:[blank()];};
export function TestimonialsEditor({value,onChange}:{value:string;onChange:(text:string)=>void}){
 const confirm=useConfirm();
 const [rows,setRows]=useState<Testimonial[]>(()=>rowsFrom(value));
 // If the parent swaps in another section's text, follow it — rows
 // initialised once kept showing (then overwriting with) the old
 // section's reviews. Track our own writes so typing doesn't reset.
 const own=useRef(value);
 const update=(next:Testimonial[])=>{setRows(next);const text=serializeTestimonials(next);own.current=text;onChange(text);};
 useEffect(()=>{if(value!==own.current){own.current=value;setRows(rowsFrom(value));}},[value]);
 const set=(i:number,patch:Partial<Testimonial>)=>
  update(rows.map((r,j)=>j===i?{...r,...patch}:r));
 const remove=async(i:number)=>{
  const r=rows[i];
  // One tap used to delete a typed review with no way back.
  if((r.name.trim()||r.text.trim())&&!(await confirm({
   title:'Remove this review?',danger:true,confirmLabel:'Remove review',cancelLabel:'Keep it',
   description:'The name and words typed here will be deleted.'})))return;
  const next=rows.filter((_,j)=>j!==i);update(next.length?next:[blank()]);
 };
 return <div style={{display:'grid',gap:14}}>
  {rows.map((r,i)=><div key={i} className="card" style={{padding:16,display:'grid',gap:10}}>
   <div className="row" style={{gap:10,flexWrap:'wrap'}}>
    <input className="input" style={{flex:'1 1 160px',minHeight:44}} placeholder="Customer name"
     aria-label={`Review ${i+1} customer name`}
     value={r.name} maxLength={60} onChange={e=>set(i,{name:e.target.value})}/>
    <input className="input" style={{flex:'1 1 120px',minHeight:44}} placeholder="City"
     aria-label={`Review ${i+1} city`}
     value={r.city} maxLength={60} onChange={e=>set(i,{city:e.target.value})}/>
    <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13.5,minHeight:44}}>Rating
     <CustomSelect className="input" style={{width:'auto',minHeight:44}} value={r.rating??''}
      aria-label={`Review ${i+1} rating`}
      onChange={e=>set(i,{rating:e.target.value===''?null:parseFloat(e.target.value)})}>
      <option value="">No rating</option>
      {[5,4.5,4,3.5,3,2.5,2,1.5,1].map(n=><option key={n} value={n}>{n} ★</option>)}
     </CustomSelect></label>
    <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13.5,minHeight:44,cursor:'pointer'}}>
     <input type="checkbox" style={{width:20,height:20}} checked={r.verified}
      onChange={e=>set(i,{verified:e.target.checked})}/>Verified buyer</label>
    <button type="button" className="btn secondary small" style={{minHeight:44}} onClick={()=>remove(i)}>Remove</button>
   </div>
   <textarea className="input" rows={2} maxLength={600} placeholder="What did they say?"
    aria-label={`Review ${i+1} text`}
    value={r.text} onChange={e=>set(i,{text:e.target.value})}/>
   {r.text.trim()&&!r.name.trim()&&<p role="status" style={{fontSize:13,margin:0}}>
    No name typed — this will show as “Customer”. Add the real name if you have it.</p>}
   {!r.text.trim()&&(r.name.trim()||r.city.trim()||r.rating!==null)&&<p role="status" style={{fontSize:13,margin:0}}>
    No review words yet — this row will not show on your store until you add what they said.</p>}
  </div>)}
  <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={rows.length>=24}
   onClick={()=>update([...rows,blank()])}>+ Add review</button>
  <p className="muted" style={{fontSize:12.5,margin:0}}>
   Add only reviews real customers actually gave you — never invent names,
   ratings or quotes. Only tick “Verified buyer” for real orders; it shows
   a ✓ badge on your store. Leave this empty and the section stays hidden.</p>
 </div>;
}
