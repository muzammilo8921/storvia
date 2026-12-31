'use client';
import CustomSelect from './custom-select';
// Merchant editor for a testimonials section (agent 056). Structured rows
// (name/city/rating/review) that serialize into the section's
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
  // Remove unmounted the tapped button: focus fell to <body> (next89).
  setTimeout(()=>document.querySelector<HTMLButtonElement>('[data-testi-add]')?.focus(),60);
 };
 return <div style={{display:'grid',gap:14}}>
  {rows.map((r,i)=><div key={i} className="card" style={{padding:16,display:'grid',gap:10}}>
   <div className="row" style={{gap:10,flexWrap:'wrap'}}>
    <input className="input" data-testi-name={i} style={{flex:'1 1 160px',minHeight:44}} placeholder="Customer name"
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
    {/* dec31-next145: no verified-buyer tick — these are seller-shared
        quotes with no order proof; that badge is system-set only on
        real reviews. Offering the tick was a false trust claim. */}
    {/* Two reviews by one customer gave identical Remove/Verified
        labels (next58 probe dup=[Remove]) — number every row. */}
    <button type="button" className="btn secondary small" style={{minHeight:44}}
     aria-label={`Remove review ${i+1}${r.name.trim()?` by ${r.name.trim()}`:''}`}
     onClick={()=>remove(i)}>Remove</button>
   </div>
   <textarea className="input" rows={2} maxLength={600} placeholder="What did they say?"
    aria-label={`Review ${i+1} text`}
    value={r.text} onChange={e=>set(i,{text:e.target.value})}/>
   {r.text.trim()&&!r.name.trim()&&<p role="status" style={{fontSize:13,margin:0}}>
    No name typed — this will show as “Customer”. Add the real name if you have it.</p>}
   {!r.text.trim()&&(r.name.trim()||r.city.trim()||r.rating!==null)&&<p role="status" style={{fontSize:13,margin:0}}>
    No review words yet — this row will not show on your store until you add what they said.</p>}
  </div>)}
  <button type="button" data-testi-add className="btn secondary small" style={{minHeight:44}} disabled={rows.length>=24}
   title={rows.length>=24?'Maximum 24 reviews':undefined}
   onClick={()=>{const n=rows.length;update([...rows,blank()]);
     setTimeout(()=>document.querySelector<HTMLInputElement>(`input[data-testi-name="${n}"]`)?.focus(),60)}}>+ Add review</button>
  {rows.length>=24&&<p role="status" style={{fontSize:12.5,margin:0}}>24/24 reviews — remove one to add another.</p>}
  <p className="muted" style={{fontSize:12.5,margin:0}}>
   Add only reviews real customers actually gave you — never invent names,
   ratings or quotes. These show as seller-shared quotes; the verified-buyer
   badge appears only on real product reviews from paid/delivered orders.
   Leave this empty and the section stays hidden.</p>
 </div>;
}
