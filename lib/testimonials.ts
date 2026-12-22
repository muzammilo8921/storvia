// Testimonials section (agent 056). Storage is unchanged: the section's
// `text` field in Store.sections JSON, one review per line, so existing
// stores, the theme API and the editor keep working with no migration.
//
// Line formats (all accepted, newest first):
//   Name, City | 5 | Review text | verified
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

const clampRating=(n:number)=>Number.isFinite(n)?Math.min(5,Math.max(1,Math.round(n*2)/2)):5;
const clean=(s:string,max:number)=>s.replace(/\s+/g,' ').trim().slice(0,max);

export function parseTestimonialLine(line:string):Testimonial|null{
 let s=line.trim(); if(!s)return null;
 let rating:number|undefined;
 const stars=s.match(/^[★☆]{1,5}\s*/);
 if(stars){rating=[...stars[0]].filter(c=>c==='★').length||undefined;s=s.slice(stars[0].length);}
 let verified=false;
 if(/\|\s*verified\s*$/i.test(s)){verified=true;s=s.replace(/\|\s*verified\s*$/i,'');}
 let namePart='',text='';
 if(s.includes('|')){
  const parts=s.split('|').map(p=>p.trim());
  namePart=parts[0]||'';
  const r=parseFloat(parts[1]||'');
  if(Number.isFinite(r)&&parts.length>2){rating=r;text=parts.slice(2).join(' | ');}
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
  city:clean(cityParts.join(','),60),rating:rating===undefined?null:clampRating(rating),text,verified};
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
  .slice(0,Math.min(24,Math.max(1,limit)));

export function summarizeTestimonials(list:Testimonial[]):TestimonialSummary{
 const distribution:Record<number,number>={1:0,2:0,3:0,4:0,5:0};
 // Only reviews that actually carry a rating count toward the average;
 // unrated quotes must not silently become 5-star ratings.
 let sum=0,count=0;
 for(const t of list){if(t.rating===null)continue;sum+=t.rating;count++;distribution[Math.round(t.rating)]++;}
 return{count,average:count?Math.round(sum/count*10)/10:0,distribution};
}
export const testimonialInitials=(name:string)=>
 name.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0]!.toUpperCase()).join('')||'★';
/** Serialize back to the stored line format (used by the editor). */
export const serializeTestimonials=(list:Testimonial[]):string=>list
 .filter(t=>t.text.trim())
 .map(t=>`${clean(t.name,60)||'Customer'}${t.city?`, ${clean(t.city,60)}`:''}${t.rating===null?'':` | ${clampRating(t.rating)}`} | ${clean(t.text,600)}${t.verified?' | verified':''}`)
 .join('\n');
export const testimonialLimit=(settings?:Record<string,string>)=>{
 const n=parseInt(settings?.limit||'',10);
 return Number.isFinite(n)?Math.min(24,Math.max(1,n)):12;};
export const testimonialLayout=(settings?:Record<string,string>):'grid'|'carousel'|'list'=>
 settings?.layout==='carousel'||settings?.layout==='list'?settings.layout:'grid';
