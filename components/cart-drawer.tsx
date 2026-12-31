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
import {shopperFetch,REVALIDATE_TIMEOUT_MS} from '@/lib/shopper-fetch'; // dec30-next90 latka request
import {currencyExponent,toMarketMinor,minorToMajor} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent; dec29-next57 conv bhi minor-unit
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {Drawer,useConfirm} from './modal-drawer';
import {toast} from './toast';
import {getCart,setCart,cartKey,getCartNote,setCartNote,cartNoteKey,type CartItem} from './storefront';
import {currencySymbol} from '@/lib/countries';
import {poolEffMax,poolCapFor,poolShared,cleanPoolUse} from '@/lib/cart-pool';
import {FreeShippingBar} from './free-shipping-bar';
import {isOffValue} from '@/lib/validation'; // dec30-next82
import {TrustBadges} from './trust-badges';
import {SafeImage} from './safe-image'; // dec30-next106 tooti drawer thumb broken icon thi
import styles from './cart-drawer.module.css';
import '@/app/next136-shopper.css'; // dec31-next136 cart note paste khamoshi se kat jata tha
import {overLongCartNote,CART_NOTE_MAX} from '@/lib/shopper-blank';
import {useStackRecede} from './shopper-micro'; // dec31-next142 stack recede

export function CartDrawer({slug,currency:rawCurrency='Rs',freeOver:rawFreeOver,accent:rawAccent,codEnabled,bankTransferEnabled,open:openPropRaw,onOpenChange,hideTrigger:rawHideTrigger,label:rawLabel='Cart',markets:rawMarkets,showCartNote:rawShowCartNote=true,minOrderAmount:rawMinOrder=0}:{
  slug:string;currency?:string;freeOver?:number;accent?:string;
  /** Selected-market currency sync + cart-note field (same note the cart
      page/checkout carry to the order). */
  markets?:{country:string;currency:string;exchangeRate?:number;isDefault?:boolean}[];
  showCartNote?:boolean;
  /** dec28-next37: store minimum (pre-discount subtotal, server basis) — drawer was the last surface promising checkout below it. */
  minOrderAmount?:number;
  /** Real store payment settings (r4-095): payment trust pills render only
      when the store enabled that method; omitted = no payment claim. */
  codEnabled?:boolean;bankTransferEnabled?:boolean;
  open?:boolean;onOpenChange?:(open:boolean)=>void;hideTrigger?:boolean;label?:string;
}){
  const {t}=useLocale();
  // dec30-next82: object label poora page gira deta tha; showCartNote/
  // hideTrigger 'false' string ulta chalta tha; slug href/fetch mein raw tha.
  const label=typeof rawLabel==='string'&&rawLabel?rawLabel:'Cart';
  const currency=typeof rawCurrency==='string'&&rawCurrency?rawCurrency:'Rs';
  const accent=typeof rawAccent==='string'?rawAccent:undefined;
  const slugEnc=encodeURIComponent(slug);
  const showCartNote=!isOffValue(rawShowCartNote);
  const hideTrigger=rawHideTrigger===true;
  const openProp=typeof openPropRaw==='boolean'?openPropRaw:undefined;
  const minOrderAmount=typeof rawMinOrder==='number'&&Number.isFinite(rawMinOrder)&&rawMinOrder>0?rawMinOrder:0;
  const freeOver=typeof rawFreeOver==='number'&&Number.isFinite(rawFreeOver)&&rawFreeOver>0?rawFreeOver:undefined;
  const markets=Array.isArray(rawMarkets)?rawMarkets.filter(m=>m&&typeof m.country==='string'&&typeof m.currency==='string')
   .map(m=>({...m,exchangeRate:typeof m.exchangeRate==='number'&&Number.isFinite(m.exchangeRate)&&m.exchangeRate>0?m.exchangeRate:undefined})):undefined;
  const [openState,setOpenState]=useState(false);
  useStackRecede(openProp!==undefined?openProp:openState); // dec31-next142 peeche page scale .92 + dim
  const open=openProp!==undefined?openProp:openState;
  const setOpen=useCallback((v:boolean)=>{setOpenState(v);onOpenChange?.(v);},[onOpenChange]);
  const [items,setItems]=useState<CartItem[]>([]);
  const [removedList,setRemovedList]=useState<{id:number;item:CartItem;index:number}[]>([]);const removedSeq=useRef(0);
  const [notice,setNotice]=useState('');
  const [cartNote,setCartNoteState]=useState('');const [noteErr,setNoteErr]=useState(''); // dec29-next66
  const cartNoteOver=overLongCartNote(cartNote); // dec31-next136
  const [marketCountry,setMarketCountry]=useState('');
  useEffect(()=>{
    const read=(e?:Event)=>{const d=(e as CustomEvent)?.detail?.country;if(d){setMarketCountry(d);return} // dec29-next66
     try{setMarketCountry(localStorage.getItem(`storvia-market-${slug}`)||'')}catch{}};
    read();setCartNoteState(getCartNote(slug));
    const g=(e:StorageEvent)=>{
      if(e.key===`storvia-market-${slug}`)read();
      if(e.key===cartNoteKey(slug))setCartNoteState(getCartNote(slug));};
    window.addEventListener('storvia-market',read);
    window.addEventListener('storage',g);
    return()=>{window.removeEventListener('storvia-market',read);window.removeEventListener('storage',g)};
  },[slug]);
  useEffect(()=>{if(open)setCartNoteState(getCartNote(slug))},[open,slug]);
  const market=markets?.find(m=>m.country===marketCountry)||markets?.find(m=>m.isDefault)||markets?.[0];
  const rate=market?.exchangeRate&&market.exchangeRate>0?market.exchangeRate:1;
  const displayCurrency=market?currencySymbol(market.currency):currency;
  const conv=(base:number)=>market?minorToMajor(toMarketMinor(base,{currency:market.currency,exchangeRate:rate} as any),market.currency):base; // dec29-next57: round2 KWD 1.235 ko 1.23 kar deta tha, checkout minor-unit leta hai
  const [bump,setBump]=useState(0);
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
    shopperFetch(`/api/s/${slugEnc}/cart`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cur.map(i=>({productId:i.productId,variantId:i.variantId,sellingPlanId:i.sellingPlanId,quantity:i.quantity}))})},REVALIDATE_TIMEOUT_MS)
      .then(r=>r.ok?r.json():null).then(d=>{
        if(!live)return;
        // dec29-next61: revalidate fail chup tha — purani qeemat kul tay jaisi
        if(d?.ok!==undefined&&d.ok!==true){setNotice('Taaza qeemat / stock check tay nahi hua — purani qeemat hai, kul rakam badal sakti hai. Checkout par dobara check hoga. Paisay abhi nahi katay.');return} // dec30-next82: ok:false par nayi qeemat lag jati thi
        if(Array.isArray(d?.lines)&&d.lines.some((l:any)=>typeof l?.available!=='boolean')){setNotice('Taaza qeemat / stock check tay nahi hua — purani qeemat hai, kul rakam badal sakti hai. Checkout par dobara check hoga. Paisay abhi nahi katay.');return} // dec30-next82: available:'false' khatam cheez buyable rakhta tha
        if(d?.lines&&!(Array.isArray(d.lines)&&d.lines.length===cur.length&&d.lines.every((l:any,idx:number)=>l&&l.productId===cur[idx].productId&&(l.variantId||'')===(cur[idx].variantId||'')&&(l.sellingPlanId||'')===(cur[idx].sellingPlanId||'')))){setNotice('Taaza qeemat / stock check tay nahi hua — purani qeemat hai, kul rakam badal sakti hai. Checkout par dobara check hoga. Paisay abhi nahi katay.');return} // dec29-next69 echo
        if(!d?.lines){setNotice('Taaza qeemat / stock check nahi hua — purani qeemat hai, kul rakam badal sakti hai. Checkout par dobara check hoga. Paisay abhi nahi katay.');return}
        if(JSON.stringify(getCart(slug))!==JSON.stringify(cur))return;
        const notes:string[]=[];const next:CartItem[]=[];
        // dec30-next78: corrupt line (object title, negative qeemat/qty)
        // cart zeher + kul NaN bana deti thi — sane line hi lage.
        const saneLine=(l:any)=>l&&typeof l.title==='string'&&l.title&&typeof l.price==='number'&&Number.isFinite(l.price)&&l.price>=0&&Number.isInteger(l.quantity)&&l.quantity>=1&&l.quantity<=99;
        if(d.lines.some((l:any)=>l?.available&&!saneLine(l))){setNotice('Taaza qeemat / stock check tay nahi hua — purani qeemat hai, kul rakam badal sakti hai. Checkout par dobara check hoga. Paisay abhi nahi katay.');return}
        d.lines.forEach((l:any,idx:number)=>{const old=cur[idx];if(!old)return;
          if(!l.available){notes.push(l.reason==='members_only'?'Members-only item cart se hata diya — member account se sign in karke khareedein.':`"${old.title||'Ek item'}" cart se hata diya (${l.reason==='out_of_stock'?'stock khatam ho gaya':'ab available nahi hai'}).`);return;}
          if(l.price!==old.price)notes.push(`"${l.title}" ki qeemat badal kar ${fmtRef.current(l.price)} ho gayi hai — kul rakam check kar lein.`);
          if(l.quantity<old.quantity)notes.push(`"${l.title}" ki quantity available stock ke mutabiq ${l.quantity} kar di hai.`);
          next.push({productId:l.productId,variantId:typeof l.variantId==='string'?l.variantId:undefined,sellingPlanId:typeof l.sellingPlanId==='string'?l.sellingPlanId:undefined,planLabel:typeof l.planLabel==='string'?l.planLabel:undefined,kind:typeof l.kind==='string'?l.kind:undefined,memberOnly:l.memberOnly===true,title:l.title,variant:typeof l.variant==='string'?l.variant:'',price:l.price,image:typeof l.image==='string'?l.image:'',quantity:l.quantity,weightKg:typeof l.weightKg==='number'&&Number.isFinite(l.weightKg)&&l.weightKg>=0?l.weightKg:0,requiresShipping:!['digital','membership'].includes(l.kind)&&!isOffValue(l.requiresShipping), // dec30-next82 digital delivery jhoot
          maxQuantity:Number.isInteger(l.maxQuantity)&&l.maxQuantity>=1?Math.min(99,l.maxQuantity):undefined,poolUse:cleanPoolUse(l.poolUse),preorderBalance:typeof l.preorderBalance==='number'&&l.preorderBalance>0?l.preorderBalance:undefined,preorderReleaseAt:typeof l.preorderReleaseAt==='string'?l.preorderReleaseAt:undefined});});
        if(JSON.stringify(next)!==JSON.stringify(cur)){if(setCart(slug,next))setItems(next);else notes.push('Taaza cart is browser mein save nahi ho saka — checkout par qeemat/stock dobara check hoga. Paisay nahi katay.')} // dec29-next65
        if(notes.length)setNotice(notes.join(' '));
      }).catch(()=>{if(live)setNotice('Taaza qeemat / stock check nahi hua — purani qeemat hai, kul rakam badal sakti hai. Checkout par dobara check hoga. Paisay abhi nahi katay.')});
    return()=>{live=false;};
  },[open,slug,currency]);

  const count=useMemo(()=>items.reduce((a,i)=>a+i.quantity,0),[items]);
  const total=useMemo(()=>items.reduce((a,i)=>a+i.price*i.quantity,0),[items]);
  const fmt=(n:number)=>/^(rs|pkr)$/i.test(String(displayCurrency||'').trim())?`Rs ${Math.round(conv(n)).toLocaleString('en-PK')}`:`${displayCurrency} ${conv(n).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(displayCurrency)})}`; // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
  const fmtRef=useRef(fmt);fmtRef.current=fmt;

  function update(next:CartItem[]):boolean{if(setCart(slug,next)){setItems(next);return true}setItems(getCart(slug));setNotice('Cart ki tabdeeli is browser mein save nahi ho saki — purani cart hi hai. Private/incognito setting band karke dobara try karein. Paisay nahi katay.');return false} // dec29-next65/68
  // dec28-next38: shared stock pool across plan lines (see CartView).
  const effMaxOf=(i:CartItem)=>poolEffMax(items,i); // dec28-next39 bundle/component pool
  function setQty(idx:number,qty:number){
    if(qty<1)return remove(idx);
    update(items.map((i,k)=>k===idx?{...i,quantity:Math.min(effMaxOf(i),qty)}:i));
  }
  // Undo slots stack (max 3): removing a second item must not erase the
  // first item's Undo. Restore merges into the live cart, so items added
  // since the removal are never lost.
  function remove(idx:number){
    const item=items[idx];if(!item)return;
    if(!update(items.filter((_,k)=>k!==idx)))return; // dec29-next68: save fail par "hata diya" undo jhoot tha
    const id=++removedSeq.current;
    setRemovedList(list=>[...list.slice(-2),{id,item,index:idx}]);
    window.setTimeout(()=>setRemovedList(list=>list.filter(r=>r.id!==id)),9000);
  }
  function undo(id:number){
    const entry=removedList.find(r=>r.id===id);if(!entry)return;
    const next=[...getCart(slug)];
    const k=next.findIndex(i=>i.productId===entry.item.productId&&(i.variantId||'')===(entry.item.variantId||'')&&(i.sellingPlanId||'')===(entry.item.sellingPlanId||''));
    if(k>=0){next[k]={...next[k],quantity:Math.max(next[k].quantity,Math.min(poolCapFor(next,next[k]),next[k].quantity+entry.item.quantity))};}
    else next.splice(Math.min(entry.index,next.length),0,{...entry.item,quantity:Math.max(1,Math.min(poolCapFor([...next,entry.item],entry.item)||1,entry.item.quantity))});
    if(update(next))setRemovedList(list=>list.filter(r=>r.id!==id)); // dec29-next72: save fail par Undo entry bhi gum ho jati thi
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
      const ok=await confirm({title:'Cart khaali kar dein?',danger:true,confirmLabel:'Cart khaali karein',cancelLabel:'Rehne dein',
        description:`Sab ${count} item (${fmt(total)}) hat jayenge. Us ke baad 8 second ke andar Undo se wapas la sakte hain.`});
      if(!ok)return;
      const snapshot=items;const noteSnapshot=cartNote;
      // keep earlier undo slots: they merge back independently
      if(!update([]))return; // dec29-next68: save fail par "khaali kar diya" toast jhoot tha
      // dec29-next72: note-clear comment ke andar chala gaya tha — purana
      // note naye cart ke order par chala jata tha.
      if(setCartNote(slug,'')){setCartNoteState('');setNoteErr('')}else setNotice('Cart khaali ho gaya, lekin purana note hat nahi saka — checkout par note check karke saaf kar dein, warna wahi store ko jayega.');
      toast.success('Cart khaali kar diya',{duration:8000,action:{label:'Undo',onClick:()=>{
        if(noteSnapshot){setCartNoteState(noteSnapshot);if(!setCartNote(slug,noteSnapshot))setNoteErr('Note save nahi ho raha — checkout par note dobara likh dein, warna store tak nahi jayega. Paisay nahi katay.');}
        const merged=[...getCart(slug)];
        for(const s of snapshot){
          const k=merged.findIndex(i=>i.productId===s.productId&&(i.variantId||'')===(s.variantId||'')&&(i.sellingPlanId||'')===(s.sellingPlanId||''));
          if(k>=0){merged[k]={...merged[k],quantity:Math.max(merged[k].quantity,Math.min(poolCapFor(merged,merged[k]),merged[k].quantity+s.quantity))};}
          else merged.push({...s,quantity:Math.max(1,Math.min(poolCapFor([...merged,s],s)||1,s.quantity))});
        }
        if(!update(merged))toast.error('Cart wapas save nahi ho saka — dobara try karein. Paisay nahi katay.',{duration:8000,action:{label:'Undo',onClick:()=>{const m2=[...getCart(slug)];for(const s2 of snapshot){if(!m2.some(x=>x.productId===s2.productId&&(x.variantId||'')===(s2.variantId||'')&&(x.sellingPlanId||'')===(s2.sellingPlanId||'')))m2.push(s2)}update(m2)}}}); // dec29-next72: save fail par Undo mauqa khatam ho jata tha
      }}});
    }finally{setClearing(false);}
  }

  return <>
    {!hideTrigger&&(
      <button type="button" className={styles.trigger} onClick={()=>setOpen(true)}
        aria-haspopup="dialog" aria-expanded={open}
        aria-label={count?`Cart kholein, ${count} cheezein hain`:'Cart kholein'}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
        <span>{label}</span>
        {count>0&&<span key={bump} className={styles.badge} aria-hidden="true">{count>99?'99+':count}</span>}
      </button>)}
    <Drawer open={open} onClose={()=>setOpen(false)} side="right" width="min(420px,94vw)"
      title={count?`Aapka cart (${count})`:'Aapka cart'}
      description={count?'Cheezein check kar lein, quantity theek karein, phir checkout karein.':undefined}
      footer={count>0?<div translate="no" className={`${styles.foot} notranslate`}>
        <div className={styles.totalRow}><span>{t('subtotal')}</span><b key={total} className={styles.total}>{fmt(total)}</b></div>
        {items.some(i=>i.preorderBalance)&&<p className={styles.note} role="status">Is kul mein pre-order ki aaj wali rakam shamil hai — baaki {fmt(items.reduce((a,i)=>a+(i.preorderBalance||0)*i.quantity,0))} release par alag dene honge.</p>}
        {items.some(i=>i.requiresShipping!==false)
          ?<p className={styles.note}>Delivery charges hon to checkout par add honge (pickup / muft par nahi) — tax / COD fee samait kul rakam wahan saaf dikhegi.</p>
          :<p className={styles.note}>Delivery charges nahi lagenge — checkout par tax / COD fee ho to wo add hoga, kul rakam wahan saaf dikhegi.</p>}
        {minOrderAmount>0&&total<minOrderAmount&&<p className={styles.note} role="alert" style={{color:'#b91c1c',fontWeight:700}}>Is store par kam se kam {fmt(minOrderAmount)} ka order hota hai — abhi {fmt(total)} hai, {fmt(minOrderAmount-total)} ki aur cheezein add karein, phir checkout hoga. (Discount se pehle wali rakam ginni jati hai.)</p>}
        <Link className={styles.checkout} href={minOrderAmount>0&&total<minOrderAmount?`/s/${slugEnc}/shop`:`/s/${slugEnc}/checkout`} onClick={()=>setOpen(false)}>{minOrderAmount>0&&total<minOrderAmount?`Aur cheezein add karein — ${fmt(minOrderAmount-total)} baaki hai`:`${t('checkout')} · ${fmt(total)}`}</Link>
        {/* Trust pills at the pay decision (r4-095, compact reuse of r3-095).
            No trackHref here: a link badge would navigate without closing
            the drawer; checkout page already carries the track badge. */}
        <TrustBadges compact codEnabled={codEnabled} bankTransferEnabled={bankTransferEnabled}/>
        <div className={styles.footRow}>
          <Link className={styles.viewCart} href={`/s/${slugEnc}/cart`} onClick={()=>setOpen(false)}>{t('viewFullCart')}</Link>
          {items.length>1&&<button type="button" className={styles.clear} disabled={clearing} onClick={clearCart}>{clearing?'Khaali ho raha…':'Cart khaali karein'}</button>}
        </div>
      </div>:undefined}>
     <div translate="no" className="notranslate">
      {freeOver!==undefined&&items.length>0&&(items.some(i=>i.requiresShipping!==false)
        ?<FreeShippingBar total={conv(total)} over={conv(freeOver)} currency={displayCurrency} accent={accent} preDiscount/>
        :<p role="status" style={{fontWeight:600,margin:'0 0 12px'}}>Is cart mein delivery wali cheez nahi hai — delivery charges nahi lagenge.</p>)}
      {notice&&<div className={styles.notice} role="status">
        <span>{notice}</span>
        <button type="button" aria-label="Cart ki khabar band karein" onClick={()=>setNotice('')}>×</button>
      </div>}
      {removedList.map(r=><div key={r.id} className={styles.undo} role="status">
        <span>“{r.item.title}” cart se hata diya. 9 second ke andar wapas la sakte hain.</span>
        <button type="button" onClick={()=>undo(r.id)}>{t('undo')} · Wapas lao</button>
      </div>)}
      {items.length===0?(
        <div className={styles.empty}>
          <div className={styles.emptyIcon} aria-hidden="true"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg></div>
          <b>{t('cartEmpty')}</b>
          <p>Cart abhi khaali hai — pasand ki cheez add karein, yahan dikhegi.</p>
          <Link className={styles.checkout} href={`/s/${slugEnc}/shop`} onClick={()=>setOpen(false)}>{t('shopNow')}</Link>
        </div>
      ):(
        <ul className={styles.list}>
          {items.map((i,idx)=>(
            <li key={i.productId+':'+(i.variantId||'')+':'+(i.sellingPlanId||'')} className={styles.item} style={{animationDelay:`${Math.min(idx,8)*45}ms`}}>
              {i.image&&(/^(https:\/\/|\/(?!\/))/i.test(i.image)||/^data:image\//i.test(i.image))
                ?<SafeImage className={styles.thumb} src={i.image} alt="" loading="lazy"/>
                :<div className={`${styles.thumb} ${styles.thumbFallback}`} aria-hidden="true">{(i.title||'?').slice(0,1).toUpperCase()}</div>}
              <div className={styles.meta}>
                <b className={styles.title}>{i.title}</b>
                {i.variant&&<span className={styles.variant}>{i.variant}</span>}
                {i.planLabel&&<span className={styles.variant}>{i.planLabel}</span>}
                {i.preorderBalance?<span role="status" style={{fontSize:13,color:'#b45309',fontWeight:600}}>{i.sellingPlanId?'Aaj subscription wali qeemat hai — pre-order ke baaki':i.price>0?'Pre-order advance — baaki':'Abhi advance nahi hai — kul'} {fmt(i.preorderBalance*i.quantity)} release par dene honge</span>:null}
                {effMaxOf(i)<99&&i.quantity>=effMaxOf(i)
                      ?<span role="status" style={{fontSize:13,color:'#b45309',fontWeight:600}}>{poolShared(items,i)?`Is cart mein sirf ${effMaxOf(i)} ho sakte hain — bundle bhi ek hi stock se aata hai`:`Sirf ${effMaxOf(i)} available hain — is se zyada nahi`}</span>
                      :<span className={styles.unit}>{fmt(i.price)} fi cheez</span>}
                <div className={styles.controls}>
                  <div className={styles.stepper} role="group" aria-label={`${i.title} ki quantity`}>
                    <button type="button" aria-label={i.quantity<=1?`${i.title} cart se hatayein`:`${i.title} ki quantity kam karein`} onClick={()=>setQty(idx,i.quantity-1)}>−</button>
                    <span aria-live="polite" aria-label={`${i.title} ki quantity: ${i.quantity}`}>{i.quantity}</span>
                    <button type="button" aria-label={`${i.title} ki quantity barhayein`} aria-disabled={i.quantity>=effMaxOf(i)} style={i.quantity>=effMaxOf(i)?{opacity:.55}:undefined} onClick={()=>{if(i.quantity>=effMaxOf(i)){setNotice(`"${i.title}" sirf ${effMaxOf(i)} mil sakte hain — is se zyada cart mein nahi dala gaya, quantity ${i.quantity} hi hai. Paisay nahi katay.`);return}setQty(idx,i.quantity+1)}}>+</button> {/* dec31-next121 cap par khamosh band tha */}
                  </div>
                  <button type="button" className={styles.remove} onClick={()=>remove(idx)}>{t('remove')}</button>
                </div>
              </div>
              <b key={i.quantity} className={styles.lineTotal}>{fmt(i.price*i.quantity)}</b>
            </li>))}
        </ul>)}
      {count>0&&showCartNote&&(
        <label className={styles.noteField}>Order note (optional — zaroori nahi) — {items.some(i=>i.requiresShipping!==false)?'delivery ke liye':'store ke liye'} kuch kehna hai?
          <textarea rows={2} className="sv136-note-input" placeholder={items.some(i=>i.requiresShipping!==false)?'Masalan: sham ko deliver karein, gate par call kar lein':items.some(i=>i.kind==='digital')&&!items.some(i=>i.kind==='membership')?'Masalan: download isi email par bhejein':'Masalan: is order ke baray mein kuch kehna hai'}
            value={cartNote} onChange={e=>{setCartNoteState(e.target.value);setNoteErr(setCartNote(slug,e.target.value)?'':e.target.value?'Note save nahi ho raha — checkout par note dobara likh dein, warna store tak nahi jayega. Paisay nahi katay.':'Purana note hat nahi saka — checkout par note check karke saaf kar dein, warna wahi store ko jayega.')}}/>
          {cartNoteOver&&<span role="alert" className="sv136-note-warn" style={{display:'block',marginTop:6,color:'#b45309',fontWeight:600,fontSize:14}}>Order note bohat lamba hai — {cartNoteOver.len} harf likhe hain, had {CART_NOTE_MAX} hai, {cartNoteOver.over} harf zyada. Itna lamba bheja to aakhir wala hissa kat jayega, is liye checkout par order ruk jayega. Note chhota karein — sirf wohi rakhein jo rider/store ko zaroor parhna hai. Paisay nahi katay.</span>}
          {noteErr&&<span role="alert" style={{display:'block',marginTop:8,color:'#b91c1c',fontWeight:600,fontSize:14}}>{noteErr}</span>}
        </label>)}
     </div>
    </Drawer>
  </>;
}
export default CartDrawer;
