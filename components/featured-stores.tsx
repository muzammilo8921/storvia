import Link from 'next/link';
import {prisma} from '@/lib/prisma';
import {parseJSON} from '@/lib/utils';
import styles from './featured-stores.module.css';

/**
 * Featured stores (r2-101, r3-094) — homepage section showing REAL active
 * stores that have at least one ACTIVE product (the only kind a storefront
 * shows), ranked by active product count. Draft/archived products never
 * qualify a store or inflate its count. No invented
 * stores, names or numbers: when the platform has no such store yet (or
 * the DB read fails) the section renders nothing, so the homepage never
 * shows fake proof. Cards link to the live storefront at /s/[slug] and
 * reuse the homepage reveal system (data-reveal + --d stagger).
 */
const HEX=/^#[0-9a-fA-F]{3,8}$/;
const safeImg=(v:unknown)=>typeof v==='string'&&(v.startsWith('/')||v.startsWith('https://'))?v:null;
const safeAccent=(v:unknown)=>typeof v==='string'&&HEX.test(v)?v:'#65a30d';
// Onboarding seeds every store's heroImage with its theme preset artwork
// (/themes/*.webp, lib/themes.ts) or the defaultTheme stock photo
// (lib/utils.ts), so "has a heroImage" does not mean the seller chose one.
// A stock hero must not outrank the store's own product photo, or every
// same-theme store shows identical card art on the homepage.
const isStockHero=(v:string|null)=>!!v&&(v.startsWith('/themes/')
 ||v.startsWith('https://images.unsplash.com/photo-1441986300917-64674bd600d8'));

export async function FeaturedStores(){
 let stores:{name:string;slug:string;category:string;description:string;
  img:string|null;accent:string;products:number}[]=[];
 try{
  // Prisma cannot order by a *filtered* relation count, so pull a wider
  // candidate set (still only stores with >=1 active product) and rank by
  // the filtered count in JS, oldest store first on ties.
  const rows=await prisma.store.findMany({
   where:{status:'active',products:{some:{status:'active'}}},
   orderBy:[{products:{_count:'desc'}},{createdAt:'asc'}],
   take:24,
   select:{name:true,slug:true,category:true,description:true,theme:true,
    createdAt:true,
    // Real fallback artwork: newest featured/active product photo when the
    // store has no hero image, instead of a plain initial tile.
    products:{where:{status:'active',image:{not:''}},
     orderBy:[{featured:'desc'},{createdAt:'desc'}],take:1,
     select:{image:true}},
    _count:{select:{products:{where:{status:'active'}}}}},
  });
  stores=rows
   // Never showcase a test/demo/sample store as a real seller (same rule
   // as app/sitemap.ts and the homepage no-showcase note).
   .filter(r=>!/(^|-)(test|demo|sample)(-|$)/.test(r.slug))
   .filter(r=>r._count.products>=3&&(r.description||'').trim().length>=20)
   .sort((a,b)=>b._count.products-a._count.products
     ||a.createdAt.getTime()-b.createdAt.getTime())
   .slice(0,6)
   .map(r=>{
    const theme=parseJSON<Record<string,unknown>>(r.theme,{});
    const hero=safeImg(theme.heroImage),photo=safeImg(r.products[0]?.image);
    return {name:r.name,slug:r.slug,category:r.category||'General',
     description:(r.description||'').trim(),
     // Seller-chosen hero first; stock preset hero only when the store has
     // no product photo of its own.
     img:isStockHero(hero)?(photo||hero):(hero||photo),
     accent:safeAccent(theme.accent),
     products:r._count.products};
   });
 }catch{return null}
 if(stores.length<3)return null; // never showcase 1-2 (test) stores as proof

 return <section id="stores" aria-labelledby="sv-stores-title"><div className="sv-wrap">
  <div className="sv-center" data-reveal>
   <span className="sv-eyebrow"><i aria-hidden="true"/>Stores</span>
   <h2 id="sv-stores-title">Selling on <em>Storvia</em></h2>
   <p className="sv-sub">Stores selling on Storvia. Tap one to see a live storefront.</p>
  </div>
  <ul className={styles.grid}>
   {stores.map((s,i)=><li key={s.slug} data-reveal
     style={{'--d':`${(i%3)*110}ms`} as React.CSSProperties}>
    <Link className={styles.card} href={`/s/${encodeURIComponent(s.slug)}`}
      aria-label={`Visit ${s.name}, ${s.category} store with ${s.products} product${s.products===1?'':'s'}`}>
     <span className={styles.media} style={{'--accent':s.accent} as React.CSSProperties}>
      {s.img
       ? <img src={s.img} alt="" loading="lazy" decoding="async"/>
       : <span className={styles.initial} aria-hidden="true">{s.name.trim().charAt(0).toUpperCase()||'S'}</span>}
      <span className={styles.chip}>{s.category}</span>
     </span>
     <span className={styles.body}>
      <span className={styles.name}>{s.name}</span>
      {s.description&&<span className={styles.desc}>{s.description}</span>}
      <span className={styles.meta}>
       <span>{s.products} product{s.products===1?'':'s'}</span>
       <span className={styles.visit}>Visit store <span aria-hidden="true">→</span></span>
      </span>
     </span>
    </Link>
   </li>)}
  </ul>
 </div></section>;
}
