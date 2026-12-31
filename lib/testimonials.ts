// Testimonials section (agent 056). Storage is unchanged: the section's
// `text` field in Store.sections JSON, one review per line, so existing
// stores, the theme API and the editor keep working with no migration.
//
// Line formats (all accepted, newest first):
//   Name, City | 5 | Review text
//   (a legacy trailing "| verified" is stripped, never honoured — see
//   parseTestimonialLine: seller assertion is not order proof)
//   Name, City | 4.5 | Review text
//   Name, City — Review text            (legacy; NO rating was given, so
//                                        none is shown — never invent 5★)
//   ★★★★☆ Name, City — Review text      (legacy with explicit stars)
// Optional section settings (Record<string,string>, already persisted):
//   layout: 'grid' | 'carousel' | 'list'   (default grid)
//   showAverage: '0' to hide the average-rating badge
//   limit: max reviews shown (1-24, default 12)
export type Testimonial={name:string;city:string;rating:number|null;text:string;verified:boolean};
export type TestimonialSummary={count:number;average:number;distribution:Record<number,number>};

/* Corrupt ratings (99, 0, NaN) clamped/invented 5\u2605 or 1\u2605
   (next58 probe) \u2014 only a real 1-5 rating may show. */
const clampRating=(n:number)=>Math.min(5,Math.max(1,Math.round(n*2)/2));
const realRating=(n:number)=>Number.isFinite(n)&&n>=1&&n<=5?clampRating(n):null;
const clean=(s:string,max:number)=>s.replace(/\s+/g,' ').trim().slice(0,max);

export function parseTestimonialLine(line:string):Testimonial|null{
 let s=line.trim(); if(!s)return null;
 let rating:number|undefined;
 const stars=s.match(/^[★☆]{1,5}\s*/);
 if(stars){rating=[...stars[0]].filter(c=>c==='★').length||undefined;s=s.slice(stars[0].length);}
 // dec31-next145: a trailing "| verified" (editor checkbox / theme API /
 // hand-edited section text) used to mint the same check +
 // "Tasdeeq-shuda khareedar" (verified buyer) badge that real reviews
 // gate on a signed-in session + paid/delivered order (lib/reviews.ts).
 // Testimonials are seller-shared free text with no order behind them,
 // so the claim is stripped from the quote and never honoured:
 // verified is always false here. The only verified-buyer badge on the
 // platform is the system-set Review.verifiedBuyer flag.
 if(/\|\s*verified\s*$/i.test(s))s=s.replace(/\|\s*verified\s*$/i,'');
 let namePart='',text='';
 if(s.includes('|')){
  const parts=s.split('|').map(p=>p.trim());
  namePart=parts[0]||'';
  const r=parseFloat(parts[1]||'');
  if(Number.isFinite(r)&&parts.length>2){rating=r;text=parts.slice(2).join(' | ');} /* out-of-range rating segment dropped, rating null via realRating */
  else text=parts.slice(1).join(' | ');
 }else{
  const i=s.indexOf(' — '),j=s.indexOf(' - ');
  const cut=i>=0?i:j;
  if(cut>=0){namePart=s.slice(0,cut);text=s.slice(cut+3);}
  else{text=s;}
 }
 text=clean(text,600); if(!text)return null;
 const [rawName,...cityParts]=namePart.split(',');
 return{name:clean(rawName||'',60)||'Customer',
  city:clean(cityParts.join(','),60),rating:rating===undefined?null:realRating(rating),text,verified:false};
}
// Invented reviews that used to ship as the section's default text
// (lib/sections.ts). Stores that saved the section without editing it are
// showing these as real 5-star customer reviews; drop exact matches so
// only reviews a seller actually wrote can appear. A section left with
// nothing else renders nothing (TestimonialsSection returns null).
const SEEDED_PLACEHOLDERS=new Set([
 'ayesha|lahore|quality is amazing, delivered in 2 days!',
 'ali|karachi|best price i found anywhere.',
]);
const isSeededPlaceholder=(t:Testimonial)=>
 SEEDED_PLACEHOLDERS.has(`${t.name}|${t.city}|${t.text}`.toLowerCase());

export const parseTestimonials=(text:string|null|undefined,limit=12):Testimonial[]=>
 String(text||'').split('\n').map(parseTestimonialLine)
  .filter((t):t is Testimonial=>!!t&&!isSeededPlaceholder(t))
  .slice(0,Number.isFinite(limit)?Math.min(24,Math.max(1,limit)):12); /* limit NaN hid every review (next58) */

export function summarizeTestimonials(list:Testimonial[]):TestimonialSummary{
 const distribution:Record<number,number>={1:0,2:0,3:0,4:0,5:0};
 // Only reviews that actually carry a rating count toward the average;
 // unrated quotes must not silently become 5-star ratings.
 let sum=0,count=0;
 for(const t of Array.isArray(list)?list:[]){const r=t&&typeof t==='object'?realRating(t.rating as number):null;if(r===null)continue;sum+=r;count++;distribution[Math.round(r)]++;} /* null/corrupt rows crashed the summary (next58) */
 return{count,average:count?Math.round(sum/count*10)/10:0,distribution};
}
export const testimonialInitials=(name:string)=>
 name.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]!.toUpperCase()).join('')||'★';
/** Serialize back to the stored line format (used by the editor). */
/* '|' is the field separator: a name 'Ali | verified' or review text
   starting '5 | din mein...' round-tripped into a mangled name and an
   INVENTED 5\u2605 rating (next58 probe). Neutralise separators in
   seller words on save; a comma in the name split into a fake city. */
const field=(v:string,max:number)=>clean(String(v||'').replace(/\|/g,'\u00a6'),max);
export const serializeTestimonials=(list:Testimonial[]):string=>(Array.isArray(list)?list:[])
 .filter(t=>t&&typeof t.text==='string'&&t.text.trim())
 .map(t=>{const r=t.rating===null?null:realRating(t.rating);
  return `${field(t.name,60).replace(/,/g,' ')||'Customer'}${t.city?`, ${field(t.city,60)}`:''}${r===null?'':` | ${r}`} | ${field(t.text,600)}`;}) /* dec31-next145: never write a verified claim back */
 .join('\n');
export const testimonialLimit=(settings?:Record<string,string>)=>{
 const n=parseInt(settings?.limit||'',10);
 return Number.isFinite(n)?Math.min(24,Math.max(1,n)):12;};
export const testimonialLayout=(settings?:Record<string,string>):'grid'|'carousel'|'list'=>
 settings?.layout==='carousel'||settings?.layout==='list'?settings.layout:'grid';
