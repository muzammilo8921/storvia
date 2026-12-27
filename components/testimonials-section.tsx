// Testimonials storefront section (agent 056). Server component, no client
// JS: layouts are wrapped grids (no side scroll). Uses the theme's .card/.stars classes so
// every preset (minimal/bold/elegant/fresh/luxe/rose…) restyles it, plus a
// glass average badge tinted with the store accent. All text is rendered as
// React text nodes (escaped) — never dangerouslySetInnerHTML.
import type {Section} from '@/lib/utils';
import {parseTestimonials,summarizeTestimonials,testimonialInitials,
 testimonialLayout,testimonialLimit,type Testimonial} from '@/lib/testimonials';

function Stars({rating}:{rating:number}){
 const full=Math.floor(rating),half=rating-full>=0.5;
 return <span className="stars" role="img" aria-label={`5 mein se ${rating} stars`}
  style={{fontSize:17,letterSpacing:2}}>
  {'★'.repeat(full)}{half?'⯨':''}<span style={{opacity:.28}}>{'★'.repeat(5-full-(half?1:0))}</span>
 </span>;
}
function Card({t,accent,list}:{t:Testimonial;accent:string;list?:boolean}){
 return <figure className="card" style={{margin:0,display:'flex',flexDirection:'column',gap:12,
   textAlign:list?'left':'center',alignItems:list?'flex-start':'center',
   }}>
  {t.rating!==null&&<Stars rating={t.rating}/>}
  <blockquote style={{margin:0,lineHeight:1.7,fontSize:15.5}}>“{t.text}”</blockquote>
  <figcaption style={{display:'flex',alignItems:'center',gap:10,marginTop:'auto'}}>
   <span aria-hidden style={{width:40,height:40,borderRadius:'50%',flex:'0 0 auto',
     display:'grid',placeItems:'center',fontWeight:800,color:'#fff',fontSize:14,
     background:`linear-gradient(135deg,${accent},${accent}99)`,
     boxShadow:`0 6px 18px ${accent}55`}}>{testimonialInitials(t.name)}</span>
   <span style={{textAlign:'left',lineHeight:1.35,minWidth:0,overflowWrap:'anywhere'}}>
    <b style={{display:'block',fontSize:14.5}}>{t.name}
     {t.verified&&<span title="Tasdeeq-shuda khareedar" style={{color:accent,marginLeft:5}}>✓</span>}</b>
    {t.city&&<span className="muted" style={{fontSize:13}}>{t.city}{t.verified?' · Tasdeeq-shuda khareedar':''}</span>}
   </span>
  </figcaption>
 </figure>;
}

export function TestimonialsSection({section,accent='#6d28d9'}:
 {section:Section;accent?:string}){
 const list=parseTestimonials(section.text,testimonialLimit(section.settings));
 if(!list.length)return null;
 const layout=testimonialLayout(section.settings);
 const sum=summarizeTestimonials(list);
 const showAverage=section.settings?.showAverage!=='0'&&sum.count>1;
 const safeAccent=/^#[0-9a-fA-F]{3,8}$/.test(accent)?accent:'#6d28d9';
 return <section style={{marginBottom:44}} aria-label={section.title||'Khareedaron ki raye'}>
  <h2 style={{textAlign:'center',marginBottom:showAverage?10:24}}>{section.title||'Khareedaron ki raye'}</h2>
  {showAverage&&<div style={{display:'flex',justifyContent:'center',marginBottom:26}}>
   <div style={{display:'flex',alignItems:'center',justifyContent:'center',flexWrap:'wrap',textAlign:'center',gap:'6px 12px',padding:'10px 20px',borderRadius:24,maxWidth:'100%',
     background:'rgba(255,255,255,.55)',backdropFilter:'blur(14px)',WebkitBackdropFilter:'blur(14px)',
     border:`1px solid ${safeAccent}33`,boxShadow:`0 10px 30px ${safeAccent}22`}}>
    <b style={{fontSize:22}}>{sum.average.toFixed(1)}</b><Stars rating={sum.average}/>
    <span className="muted" style={{fontSize:13.5}}>yahan dikhai gayi {sum.count} raye ka average</span>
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
