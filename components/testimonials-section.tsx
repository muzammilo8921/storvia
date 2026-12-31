// Testimonials storefront section (agent 056). Server component, no client
// JS: layouts are wrapped grids (no side scroll). Uses the theme's .card/.stars classes so
// every preset (minimal/bold/elegant/fresh/luxe/rose…) restyles it, plus a
// glass average badge tinted with the store accent. All text is rendered as
// React text nodes (escaped) — never dangerouslySetInnerHTML.
import type {Section} from '@/lib/utils';
import {isOffValue} from '@/lib/validation'; // dec29-next72
import {parseTestimonials,summarizeTestimonials,testimonialInitials,
 testimonialLayout,testimonialLimit,type Testimonial} from '@/lib/testimonials';

function Stars({rating}:{rating:number}){
 const full=Math.floor(rating),half=rating-full>=0.5;
 return <span className="stars" role="img" aria-label={`5 mein se ${rating} stars`}
  style={{fontSize:20,letterSpacing:2}}>
  {'★'.repeat(full)}{half?'⯨':''}<span style={{opacity:.28}}>{'★'.repeat(5-full-(half?1:0))}</span>
 </span>;
}
function Card({t,accent,list}:{t:Testimonial;accent:string;list?:boolean}){
 return <figure className="card" style={{margin:0,display:'flex',flexDirection:'column',gap:16,
   textAlign:list?'left':'center',alignItems:list?'flex-start':'center',
   }}>
  {t.rating!==null&&<Stars rating={t.rating}/>}
  <blockquote style={{margin:0,lineHeight:1.6,fontSize:16}}>“{t.text}”</blockquote>
  <figcaption style={{display:'flex',alignItems:'center',gap:8,marginTop:'auto'}}>
   <span aria-hidden style={{width:40,height:40,borderRadius:'50%',flex:'0 0 auto',
     display:'grid',placeItems:'center',fontWeight:800,color:'#fff',fontSize:16,
     background:`linear-gradient(135deg,${accent},${accent}99)`,
     boxShadow:`0 6px 18px ${accent}55`}}>{testimonialInitials(t.name)}</span>
   <span style={{textAlign:'left',lineHeight:1.35,minWidth:0,overflowWrap:'anywhere'}}>
    {/* dec31-next145: no verified-buyer badge here — testimonials are
        seller-shared quotes; that badge belongs only to system-verified
        reviews (paid/delivered order, lib/reviews.ts). */}
    <b style={{display:'block',fontSize:16}}>{t.name}</b>
    {t.city&&<span className="muted" style={{fontSize:13}}>{t.city}</span>}
   </span>
  </figcaption>
 </figure>;
}

export function TestimonialsSection({section:rawSection,accent='#6d28d9'}:
 {section:Section;accent?:string}){
 // dec30-next83: object title poora storefront ERROR 500 gira deta tha,
 // object text [object Object] naam ki invented raye ban jata tha.
 const section=(rawSection&&typeof rawSection==='object'&&!Array.isArray(rawSection))?rawSection:{} as Section;
 const settings=(section.settings&&typeof section.settings==='object'&&!Array.isArray(section.settings))?section.settings:undefined;
 const title=typeof section.title==='string'&&section.title.trim()?section.title.trim().slice(0,120):'Khareedaron ki raye';
 const list=parseTestimonials(typeof section.text==='string'?section.text:'',testimonialLimit(settings));
 if(!list.length)return null;
 const layout=testimonialLayout(settings);
 const sum=summarizeTestimonials(list);
 const showAverage=!isOffValue(settings?.showAverage)&&sum.count>1; // dec29-next72: 'false'/'off' par bhi average dikhta tha jo seller ne band kiya tha
 const safeAccent=typeof accent==='string'&&/^#[0-9a-fA-F]{3,8}$/.test(accent)?accent:'#6d28d9';
 return <section style={{marginBottom:48}} aria-label={title}>
  <h2 style={{textAlign:'center',marginBottom:showAverage?8:24,overflowWrap:'anywhere'}}>{title}</h2>
  {showAverage&&<div style={{display:'flex',justifyContent:'center',marginBottom:24}}>
   <div style={{display:'flex',alignItems:'center',justifyContent:'center',flexWrap:'wrap',textAlign:'center',gap:'8px 16px',padding:'8px 16px',borderRadius:24,maxWidth:'100%',
     background:'rgba(255,255,255,.55)',backdropFilter:'blur(14px)',WebkitBackdropFilter:'blur(14px)',
     border:`1px solid ${safeAccent}33`,boxShadow:`0 10px 30px ${safeAccent}22`}}>
    <b style={{fontSize:28}}>{sum.average.toFixed(1)}</b><Stars rating={sum.average}/>
    <span className="muted" style={{fontSize:13}}>rating wali {sum.count} raye ka average</span>
   </div></div>}
  {layout==='carousel'
   ?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(280px,100%),1fr))',
      gap:20,padding:'4px 4px 16px'}}>
     {list.map((t,i)=><Card key={i} t={t} accent={safeAccent}/>)}
    </div>
   :layout==='list'
   ?<div style={{display:'grid',gap:16,maxWidth:760,margin:'0 auto'}}>
     {list.map((t,i)=><Card key={i} t={t} accent={safeAccent} list/>)}
    </div>
   :<div className="grid grid3">{list.map((t,i)=><Card key={i} t={t} accent={safeAccent}/>)}</div>}
 </section>;
}
