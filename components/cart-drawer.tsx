'use client';
/**
 * Cart drawer (improve100 r1-036) — light white-glass slide-in cart.
 *
 * Self-contained: renders its own trigger button (live count badge) and a
 * right-side <Drawer> (components/modal-drawer) over the existing cart
 * storage (getCart/setCart in components/storefront), so it stays in sync
 * with the cart page, header count and other tabs via the `storvia-cart`
 * event + cross-tab `storage` events. No new state/store, no API calls:
 * quantities/removals write straight back through setCart.
 *
 * Usage (see improve100/r1-036.md for the exact store-chrome patch):
 *   <CartDrawer slug={slug} currency={currency} freeOver={freeOver} accent={accent}/>
 * Controlled use is also possible: pass open + onOpenChange and hideTrigger.
 */
import {useLocale} from './language-toggle';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {Drawer,useConfirm} from './modal-drawer';
import {toast} from './toast';
import {getCart,setCart,cartKey,type CartItem} from './storefront';
import {FreeShippingBar} from './free-shipping-bar';
import {TrustBadges} from './trust-badges';
import styles from './cart-drawer.module.css';

export function CartDrawer({slug,currency='Rs',freeOver,accent,codEnabled,bankTransferEnabled,open:openProp,onOpenChange,hideTrigger,label='Cart'}:{
  slug:string;currency?:string;freeOver?:number;accent?:string;
  /** Real store payment settings (r4-095): payment trust pills render only
      when the store enabled that method; omitted = no payment claim. */
  codEnabled?:boolean;bankTransferEnabled?:boolean;
  open?:boolean;onOpenChange?:(open:boolean)=>void;hideTrigger?:boolean;label?:string;
}){
  const {t}=useLocale();
  const [openState,setOpenState]=useState(false);
  const open=openProp!==undefined?openProp:openState;
  const setOpen=useCallback((v:boolean)=>{setOpenState(v);onOpenChange?.(v);},[onOpenChange]);
  const [items,setItems]=useState<CartItem[]>([]);
  const [removed,setRemoved]=useState<{item:CartItem;index:number}|null>(null);
  const [notice,setNotice]=useState('');
  const [bump,setBump]=useState(0);
  const undoTimer=useRef<number|undefined>(undefined);
  const firstSync=useRef(true);

  const prevCount=useRef(0);
  const sync=useCallback(()=>{
    const next=getCart(slug);
    const nextCount=next.reduce((a,i)=>a+i.quantity,0);
    if(!firstSync.current&&nextCount>prevCount.current)setBump(b=>b+1); // badge pop on add
    prevCount.current=nextCount;firstSync.current=false;
    setItems(next);
  },[slug]);

  useEffect(()=>{
    sync();
    const g=(e:StorageEvent)=>{if(e.key===cartKey(slug))sync();};
    window.addEventListener('storvia-cart',sync);
    window.addEventListener('storage',g);
    return()=>{window.removeEventListener('storvia-cart',sync);window.removeEventListener('storage',g);};
  },[sync]);

  useEffect(()=>()=>window.clearTimeout(undoTimer.current),[]);

  // Revalidate on open (r4-036): the cart page already refreshes stored lines
  // against the server (price/title/image, stock clamp, drop unavailable), but
  // the drawer showed raw localStorage, so its subtotal could disagree with
  // what checkout charges. Same endpoint + wording as the cart page. A user
  // edit made while the request is in flight wins: if the cart no longer
  // matches the snapshot we sent, the result is discarded (next open retries).
  // Network failure is silent — local lines stay, checkout re-checks anyway.
  const wasOpen=useRef(false);
  useEffect(()=>{
    if(!open){wasOpen.current=false;setNotice('');return;}
    if(wasOpen.current)return;wasOpen.current=true;
    const cur=getCart(slug);if(!cur.length)return;
    let live=true;
    fetch(`/api/s/${slug}/cart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cur.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))})})
      .then(r=>r.ok?r.json():null).then(d=>{
        if(!live||!d?.lines)return;
        if(JSON.stringify(getCart(slug))!==JSON.stringify(cur))return;
        const notes:string[]=[];const next:CartItem[]=[];
        d.lines.forEach((l:any,idx:number)=>{const old=cur[idx];if(!old)return;
          if(!l.available){notes.push(`"${old.title||'An item'}" was removed (${l.reason==='out_of_stock'?'out of stock':'no longer available'}).`);return;}
          if(l.price!==old.price)notes.push(`Price of "${l.title}" updated to ${currency} ${l.price.toLocaleString()}.`);
          if(l.quantity<old.quantity)notes.push(`Only ${l.stock} of "${l.title}" in stock, quantity adjusted.`);
          next.push({productId:l.productId,variantId:l.variantId||undefined,sellingPlanId:l.sellingPlanId||undefined,planLabel:l.planLabel||undefined,kind:l.kind,title:l.title,variant:l.variant,price:l.price,image:l.image,quantity:l.quantity,weightKg:l.weightKg||0,requiresShipping:l.requiresShipping!==false});});
        if(JSON.stringify(next)!==JSON.stringify(cur)){setItems(next);setCart(slug,next);}
        if(notes.length)setNotice(notes.join(' '));
      }).catch(()=>{});
    return()=>{live=false;};
  },[open,slug,currency]);

  const count=useMemo(()=>items.reduce((a,i)=>a+i.quantity,0),[items]);
  const total=useMemo(()=>items.reduce((a,i)=>a+i.price*i.quantity,0),[items]);
  const fmt=(n:number)=>`${currency} ${n.toLocaleString(undefined,{maximumFractionDigits:2})}`;

  function update(next:CartItem[]){setItems(next);setCart(slug,next);}
  function setQty(idx:number,qty:number){
    if(qty<1)return remove(idx);
    update(items.map((i,k)=>k===idx?{...i,quantity:Math.min(99,qty)}:i));
  }
  function remove(idx:number){
    const item=items[idx];if(!item)return;
    update(items.filter((_,k)=>k!==idx));
    setRemoved({item,index:idx});
    window.clearTimeout(undoTimer.current);
    undoTimer.current=window.setTimeout(()=>setRemoved(null),6000);
  }
  function undo(){
    if(!removed)return;
    const next=[...items];next.splice(Math.min(removed.index,next.length),0,removed.item);
    update(next);setRemoved(null);window.clearTimeout(undoTimer.current);
  }
  // Clear-all (r3-036): first real useConfirm + toast call sites. Confirm
  // stacks over the drawer (modal-drawer overlay stack); the toast's Undo
  // merges the snapshot back into whatever the cart holds by then, so items
  // added after clearing are never lost.
  const confirm=useConfirm();
  const [clearing,setClearing]=useState(false);
  async function clearCart(){
    if(clearing||items.length<2)return;
    setClearing(true);
    try{
      const ok=await confirm({title:'Clear your cart?',danger:true,confirmLabel:'Clear cart',
        description:`All ${count} item${count===1?'':'s'} (${fmt(total)}) will be removed. You can undo right after.`});
      if(!ok)return;
      const snapshot=items;
      setRemoved(null);window.clearTimeout(undoTimer.current);
      update([]);
      toast.success('Cart cleared',{duration:8000,action:{label:'Undo',onClick:()=>{
        const merged=[...getCart(slug)];
        for(const s of snapshot){
          const k=merged.findIndex(i=>i.productId===s.productId&&(i.variantId||'')===(s.variantId||'')&&(i.sellingPlanId||'')===(s.sellingPlanId||''));
          if(k>=0)merged[k]={...merged[k],quantity:Math.min(99,merged[k].quantity+s.quantity)};
          else merged.push(s);
        }
        update(merged);
      }}});
    }finally{setClearing(false);}
  }

  return <>
    {!hideTrigger&&(
      <button type="button" className={styles.trigger} onClick={()=>setOpen(true)}
        aria-haspopup="dialog" aria-expanded={open}
        aria-label={count?`Open cart, ${count} item${count===1?'':'s'}`:'Open cart'}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
        <span>{label}</span>
        {count>0&&<span key={bump} className={styles.badge} aria-hidden="true">{count>99?'99+':count}</span>}
      </button>)}
    <Drawer open={open} onClose={()=>setOpen(false)} side="right" width="min(420px,94vw)"
      title={count?`Your cart (${count})`:'Your cart'}
      description={count?'Review items, adjust quantities, then check out.':undefined}
      footer={count>0?<div className={styles.foot}>
        <div className={styles.totalRow}><span>{t('subtotal')}</span><b key={total} className={styles.total}>{fmt(total)}</b></div>
        <p className={styles.note}>Shipping, discounts and gift cards at checkout.</p>
        <Link className={styles.checkout} href={`/s/${slug}/checkout`} onClick={()=>setOpen(false)}>{t('checkout')}</Link>
        {/* Trust pills at the pay decision (r4-095, compact reuse of r3-095).
            No trackHref here: a link badge would navigate without closing
            the drawer; checkout page already carries the track badge. */}
        <TrustBadges compact codEnabled={codEnabled} bankTransferEnabled={bankTransferEnabled}/>
        <div className={styles.footRow}>
          <Link className={styles.viewCart} href={`/s/${slug}/cart`} onClick={()=>setOpen(false)}>{t('viewFullCart')}</Link>
          {items.length>1&&<button type="button" className={styles.clear} disabled={clearing} onClick={clearCart}>{clearing?'Clearing…':'Clear cart'}</button>}
        </div>
      </div>:undefined}>
      {freeOver!==undefined&&<FreeShippingBar total={total} over={freeOver} currency={currency} accent={accent}/>}
      {notice&&<div className={styles.notice} role="status">
        <span>{notice}</span>
        <button type="button" aria-label="Dismiss cart update notice" onClick={()=>setNotice('')}>×</button>
      </div>}
      {removed&&<div className={styles.undo} role="status">
        <span>Removed “{removed.item.title}”.</span>
        <button type="button" onClick={undo}>{t('undo')}</button>
      </div>}
      {items.length===0?(
        <div className={styles.empty}>
          <div className={styles.emptyIcon} aria-hidden="true"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg></div>
          <b>{t('cartEmpty')}</b>
          <p>Add something you love and it will show up here.</p>
          <Link className={styles.checkout} href={`/s/${slug}/shop`} onClick={()=>setOpen(false)}>{t('shopNow')}</Link>
        </div>
      ):(
        <ul className={styles.list}>
          {items.map((i,idx)=>(
            <li key={i.productId+':'+(i.variantId||'')+':'+(i.sellingPlanId||'')} className={styles.item} style={{animationDelay:`${Math.min(idx,8)*45}ms`}}>
              {i.image
                ?<img className={styles.thumb} src={i.image} alt="" loading="lazy"/>
                :<div className={`${styles.thumb} ${styles.thumbFallback}`} aria-hidden="true">{(i.title||'?').slice(0,1).toUpperCase()}</div>}
              <div className={styles.meta}>
                <b className={styles.title}>{i.title}</b>
                {i.variant&&<span className={styles.variant}>{i.variant}</span>}
                {i.planLabel&&<span className={styles.variant}>{i.planLabel}</span>}
                <span className={styles.unit}>{fmt(i.price)} each</span>
                <div className={styles.controls}>
                  <div className={styles.stepper} role="group" aria-label={`Quantity for ${i.title}`}>
                    <button type="button" aria-label={i.quantity<=1?`Remove ${i.title}`:`Decrease quantity of ${i.title}`} onClick={()=>setQty(idx,i.quantity-1)}>−</button>
                    <span aria-live="polite" aria-label={`Quantity of ${i.title}: ${i.quantity}`}>{i.quantity}</span>
                    <button type="button" aria-label={`Increase quantity of ${i.title}`} disabled={i.quantity>=99} onClick={()=>setQty(idx,i.quantity+1)}>+</button>
                  </div>
                  <button type="button" className={styles.remove} onClick={()=>remove(idx)}>{t('remove')}</button>
                </div>
              </div>
              <b key={i.quantity} className={styles.lineTotal}>{fmt(i.price*i.quantity)}</b>
            </li>))}
        </ul>)}
    </Drawer>
  </>;
}
export default CartDrawer;
