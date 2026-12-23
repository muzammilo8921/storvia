'use client';
import {useEffect,useState} from 'react';
import {useLocale} from './language-toggle';
import Link from 'next/link';
import {getCart,setCart} from './storefront';
import {EmptyState} from './empty-state';
import {toast} from './toast';
import {useConfirm} from './modal-drawer';
export type WishItem={id:string;title:string;price:number;image:string};
export const wishKey=(slug:string)=>`storvia-wishlist-${slug}`;
export function getWishlist(slug:string):WishItem[]{try{const a=JSON.parse(localStorage.getItem(wishKey(slug))||'[]');return Array.isArray(a)?a.filter(i=>i&&typeof i.id==='string'&&Number.isFinite(i.price)):[]}catch{return[]}}
export function setWishlist(slug:string,items:WishItem[]){localStorage.setItem(wishKey(slug),JSON.stringify(items));window.dispatchEvent(new Event('storvia-wishlist'))}
export function toggleWishlist(slug:string,product:any):boolean{const l=getWishlist(slug);const on=l.some(i=>i.id===product.id);setWishlist(slug,on?l.filter(i=>i.id!==product.id):[...l,{id:product.id,title:product.title,price:product.price,image:product.image||''}]);return !on}
function useWishlist(slug:string){const [items,setItems]=useState<WishItem[]>([]);useEffect(()=>{const f=()=>setItems(getWishlist(slug));const g=(e:StorageEvent)=>{if(e.key===wishKey(slug))f()};f();window.addEventListener('storvia-wishlist',f);window.addEventListener('storage',g);return()=>{window.removeEventListener('storvia-wishlist',f);window.removeEventListener('storage',g)}},[slug]);return items}
export function WishlistCount({slug}:{slug:string}){const items=useWishlist(slug);const {t}=useLocale();return <span>{t('wishlist')}{items.length?` (${items.length})`:''}</span>}
export function WishlistHeart({slug,product}:{slug:string;product:any}){const items=useWishlist(slug);const on=items.some(i=>i.id===product.id);
 return <><style>{`.sv-wish-heart{transition:transform .18s ease,color .18s ease,background .18s ease}.sv-wish-heart:hover{transform:scale(1.12)}.sv-wish-heart:active{transform:scale(.92)}.sv-wish-heart:focus-visible{outline:2px solid #65a30d;outline-offset:2px}@keyframes sv-wish-pop{0%{transform:scale(.6)}55%{transform:scale(1.35)}100%{transform:scale(1)}}.sv-wish-pop{display:inline-block;animation:sv-wish-pop .32s ease}@media (prefers-reduced-motion:reduce){.sv-wish-heart,.sv-wish-pop{transition:none;animation:none}}`}</style>
 <button type="button" className="sv-wish-heart" aria-label={on?'Remove from wishlist':'Add to wishlist'} aria-pressed={on} title={on?'Saved':'Save for later'}
  onClick={e=>{e.preventDefault();e.stopPropagation();toggleWishlist(slug,product)}}
  style={{background:'rgba(255,255,255,.72)',backdropFilter:'blur(10px) saturate(1.4)',WebkitBackdropFilter:'blur(10px) saturate(1.4)',border:'1px solid rgba(255,255,255,.75)',boxShadow:'0 4px 14px rgba(0,0,0,.12)',borderRadius:999,width:36,height:36,padding:0,display:'grid',placeItems:'center',cursor:'pointer',color:on?'#e11d48':'#64748b'}}><span key={String(on)} className={on?'sv-wish-pop':undefined} style={{display:'grid',placeItems:'center'}}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill={on?'currentColor':'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.6l-1-1a5.5 5.5 0 00-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 000-7.8z"/></svg></span></button></>}
export type CatalogItem={id:string;title:string;price:number;image:string;stock:number};
export function WishlistViewFull({slug,currency,catalog}:{slug:string;currency:string;catalog?:CatalogItem[]}){
 const saved=useWishlist(slug);const [msg,setMsg]=useState('');const confirmDialog=useConfirm();
 // Reconcile saved (localStorage) items with live catalog: refresh
 // title/price/image, drop deleted/unpublished, keep stock for sold-out state.
 const live=catalog?new Map(catalog.map(c=>[c.id,c])):null;
 const items=saved.flatMap(i=>{if(!live)return[{...i,stock:1,savedPrice:i.price}];const c=live.get(i.id);
  return c?[{id:c.id,title:c.title,price:c.price,image:c.image,stock:c.stock,savedPrice:i.price}]:[]});
 useEffect(()=>{if(live&&items.length!==saved.length)
  setWishlist(slug,saved.filter(i=>live.has(i.id)))},[slug,saved.length,items.length]); // eslint-disable-line
 const move=(i:WishItem)=>{const cart=getCart(slug);const f=cart.find(c=>c.productId===i.id&&!c.variantId);if(f)f.quantity=Math.min(99,f.quantity+1);else cart.push({productId:i.id,title:i.title,variant:'',price:i.price,image:i.image,quantity:1});setCart(slug,cart);setWishlist(slug,items.filter(x=>x.id!==i.id).map(x=>({id:x.id,title:x.title,price:x.savedPrice,image:x.image})));setMsg(`${i.title} moved to cart.`);toast.success(`${i.title} moved to cart.`,{action:{label:'View cart',href:`/s/${slug}/cart`}})};
 if(!items.length)return <EmptyState kind="wishlist" action={{label:'Shop now',href:`/s/${slug}/shop`}}>{msg&&<div className="success" role="status" aria-live="polite">{msg} <Link href={`/s/${slug}/cart`}>View cart</Link></div>}</EmptyState>;
 const total=items.filter(i=>i.stock>0).reduce((a,i)=>a+i.price,0);
 const soldOut=items.some(i=>i.stock<=0);const drops=items.filter(i=>i.savedPrice>i.price).length;
 return <div>{msg&&<div className="success" role="status" aria-live="polite" style={{marginBottom:14}}>{msg} <Link href={`/s/${slug}/cart`}>View cart</Link></div>}
  <div className="row between" style={{marginBottom:14,flexWrap:'wrap',gap:10}}><span className="muted">{items.length} saved item{items.length>1?'s':''} · {soldOut?'in-stock total':'total'} {currency} {total.toLocaleString()}{drops?` · ♥ ${drops} price drop${drops>1?'s':''} since you saved`:''}</span>
  <span className="row" style={{gap:8}}><button className="btn small" disabled={!items.some(i=>i.stock>0)} onClick={()=>{const ready=items.filter(i=>i.stock>0);ready.forEach(i=>{const cart=getCart(slug);const f=cart.find(c=>c.productId===i.id&&!c.variantId);if(f)f.quantity=Math.min(99,f.quantity+1);else cart.push({productId:i.id,title:i.title,variant:'',price:i.price,image:i.image,quantity:1});setCart(slug,cart)});setWishlist(slug,items.filter(i=>i.stock<=0).map(x=>({id:x.id,title:x.title,price:x.savedPrice,image:x.image})));const m=ready.length===items.length?'All items moved to cart.':`${ready.length} in-stock item(s) moved to cart; sold-out items stay saved.`;setMsg(m);toast.success(m,{action:{label:'View cart',href:`/s/${slug}/cart`}})}}>Move all to cart</button>
  <button className="btn secondary small" onClick={async()=>{if(!(await confirmDialog({title:'Clear your wishlist?',danger:true,description:`All ${items.length} saved item${items.length>1?'s':''} will be removed. You can undo straight after.`,confirmLabel:'Clear wishlist',cancelLabel:'Keep them'})))return;const snapshot=items.map(x=>({id:x.id,title:x.title,price:x.savedPrice,image:x.image}));setWishlist(slug,[]);setMsg('Wishlist cleared.');toast.info('Wishlist cleared.',{action:{label:'Undo',onClick:()=>setWishlist(slug,snapshot)}})}}>Clear</button></span></div>
  <div className="grid grid4">{items.map(i=><div className="product-card" key={i.id}>
   {i.image?<img src={i.image} alt={i.title} loading="lazy"/>:<img src="/product-placeholder.webp" alt="" aria-hidden="true" width={800} height={600} loading="lazy" decoding="async"/>}
   <div className="product-body"><b>{i.title}</b>{i.stock<=0&&<span className="pill" style={{marginLeft:8}}>Sold out</span>}<div className="muted">{currency} {i.price.toLocaleString()}</div>{i.savedPrice>i.price?<div style={{marginTop:4}}><span className="pill" style={{background:'linear-gradient(135deg,#ecfccb,#d9f99d)',border:'1px solid rgba(132,204,22,.45)',color:'#3f6212',fontWeight:700}}>Price dropped · was {currency} {i.savedPrice.toLocaleString()}</span></div>:i.savedPrice<i.price?<div className="muted" style={{marginTop:4,fontSize:13}}>Price up from {currency} {i.savedPrice.toLocaleString()} since you saved it</div>:null}
   <div className="row" style={{marginTop:10,flexWrap:'wrap',gap:8}}><Link className="btn small" href={`/s/${slug}/product/${i.id}`}>View</Link>
   <button className="btn small" disabled={i.stock<=0} onClick={()=>move(i)}>Move to cart</button>
   <button className="btn danger small" onClick={()=>{setWishlist(slug,items.filter(x=>x.id!==i.id).map(x=>({id:x.id,title:x.title,price:x.savedPrice,image:x.image})));toast.info(`${i.title} removed from wishlist.`,{action:{label:'Undo',onClick:()=>{const cur=getWishlist(slug);if(!cur.some(x=>x.id===i.id))setWishlist(slug,[...cur,{id:i.id,title:i.title,price:i.savedPrice,image:i.image}])}}})}}>Remove</button></div>
   </div></div>)}</div></div>}
