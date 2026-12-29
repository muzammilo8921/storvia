'use client';
import { useEffect, useState } from 'react';
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { getCart, setCart, type CartItem } from './storefront';
import { poolCapFor } from '@/lib/cart-pool';

/** Landing for the recovery-email link: restores the abandoned cart
 *  (live prices/stock from the server) into this browser, then checkout. */
export function AbandonedRecover({ slug, currency='Rs', whatsappNumber='' }: { slug: string; currency?: string; whatsappNumber?: string }) {
  const fmt=(n:number)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString()}`:`${currency} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:currencyExponent(currency)})}`;
  const list=(items:CartItem[],label:string)=>(<div style={{textAlign:'start',border:'1px solid #e7e9df',borderRadius:14,padding:'10px 14px',flex:'1 1 240px',minWidth:0}}>
    <b>{label}</b>
    {items.map((i,k)=><p key={k} className="row between" style={{gap:10,flexWrap:'wrap',margin:'8px 0 0'}}><span style={{minWidth:0,overflowWrap:'anywhere'}}>{i.title}{i.variant?` (${i.variant})`:''} × {i.quantity}{i.planLabel?` · ${i.planLabel}`:''}{i.preorderBalance?` · ${i.sellingPlanId?'aaj subscription wali qeemat hai, pre-order ke baaki':i.price>0?'ye advance hai, baaki':'abhi advance nahi hai, kul'} ${fmt(i.preorderBalance*i.quantity)} release par`:''}</span><b>{fmt(i.price*i.quantity)}</b></p>)}
    <p className="row between" style={{gap:10,borderTop:'1px solid #f0eef7',paddingTop:8,margin:'10px 0 0'}}><span>Cheezon ka kul (shipping / tax / COD fee baghair — checkout par saaf dikhega)</span><b>{fmt(items.reduce((a,i)=>a+i.price*i.quantity,0))}</b></p>
    {items.some(i=>i.preorderBalance)&&<p className="row between" style={{gap:10,margin:'4px 0 0',color:'#b45309',fontWeight:600}}><span>Pre-order ke baaki paisay (release par, kul mein shamil nahi)</span><b>{fmt(items.reduce((a,i)=>a+(i.preorderBalance||0)*i.quantity,0))}</b></p>}
    <p className="muted" style={{fontSize:13,margin:'4px 0 0'}}>{items.some(i=>i.requiresShipping!==false)?'Delivery charges hon to checkout par add honge — tax / COD fee bhi wahan saaf dikhega.':'Is cart mein delivery wali cheez nahi hai — delivery charges nahi lagenge; tax / COD fee ho to checkout par add hoga.'}</p></div>);
  const router = useRouter();
  const token = useSearchParams().get('t') || '';
  const [err, setErr] = useState('');
  const [pending, setPending] = useState<CartItem[] | null>(null);
  const [existing, setExisting] = useState<CartItem[]>([]);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await fetch(`/api/s/${slug}/recover?t=${encodeURIComponent(token)}`);
        const d = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok || !Array.isArray(d.items) || !d.items.length) {
          setErr('Ye recovery link ghalat hai ya expire ho gaya hai.'); // server error English hota hai — shopper ko raw nahi dikhana
          return;
        }
        // Never silently wipe a cart the shopper already built on this
        // phone: if one exists, let them merge / replace / keep it.
        const current = getCart(slug);
        if (current.length) { setExisting(current); setPending(d.items); return; }
        setCart(slug, d.items);
        router.replace(`/s/${slug}/checkout`);
      } catch {
        if (live) setErr('Internet ka masla hai — cart wapas nahi aa saka. Dobara try karein; is se koi order ya payment nahi banta.');
      }
    })();
    return () => { live = false; };
  }, [slug, token, router]);
  return (
    <div className="card" style={{ textAlign: 'center', padding: 'clamp(20px,5vw,50px) clamp(14px,4vw,50px)' }}>
      {pending ? (
        <>
          <h2>Cart mein pehle se cheezein hain</h2>
          <p className="muted">Kuch bhi khud delete nahi hoga — dono carts dekh kar aap chunein:</p>
          <div className="row" style={{alignItems:'stretch',flexWrap:'wrap',gap:12,margin:'14px 0',textAlign:'start'}}>
            {list(existing,'Is phone ki mojooda cart')}
            {list(pending,'Recovery link wali cart')}
          </div>
          <div className="row" style={{justifyContent:'center',flexWrap:'wrap',gap:10}}>
            <button type="button" className="btn" style={{minHeight:52}} onClick={()=>{
              const merged=[...existing];
              for(const it of pending){const f=merged.find(i=>i.productId===it.productId&&(i.variantId||'')===(it.variantId||'')&&(i.sellingPlanId||'')===(it.sellingPlanId||''));
                // dec28-next31: merge respects bucketed stock cap + refreshes price/balance truth
                if(f){const cap=Math.min(f.maxQuantity||99,it.maxQuantity||99);f.maxQuantity=cap===99?undefined:cap;f.poolUse=it.poolUse||f.poolUse;f.quantity=Math.max(f.quantity,Math.min(poolCapFor(merged,f),f.quantity+it.quantity));f.price=it.price;f.preorderBalance=it.preorderBalance;f.preorderReleaseAt=it.preorderReleaseAt;f.kind=it.kind;f.requiresShipping=it.requiresShipping;f.weightKg=it.weightKg;}else merged.push({...it,quantity:Math.max(1,Math.min(poolCapFor([...merged,it],it)||1,it.quantity))});}
              setCart(slug,merged);router.replace(`/s/${slug}/cart`);}}>Dono mila dein</button>
            <button type="button" className="btn secondary" style={{minHeight:52}} onClick={()=>{setCart(slug,pending);router.replace(`/s/${slug}/checkout`);}}>Sirf recovery wali rakhein</button>
            <Link className="btn secondary" style={{minHeight:52,alignItems:'center'}} href={`/s/${slug}/cart`}>Meri mojooda cart rakhein</Link>
          </div>
          <p className="muted" style={{fontSize:13}}>Prices aur stock checkout par dobara check hote hain — jo cheez khatam ho gayi hogi wo wahan saaf likhi aayegi.</p>
        </>
      ) : err ? (
        <>
          <h2>Ye link expire ho gaya hai</h2>
          <p className="muted">{err} Ghabrayein nahi — aapka koi order ya payment nahi bana. Items dobara cart mein daal kar checkout kar lein, ya pehle wala order track kar lein.</p>
          <div className="row" style={{justifyContent:'center',flexWrap:'wrap',gap:10}}>
            <Link className="btn" style={{minHeight:52,alignItems:'center'}} href={`/s/${slug}/shop`}>Shopping karein</Link>
            <Link className="btn secondary" style={{minHeight:52,alignItems:'center'}} href={`/s/${slug}/track`}>Order track karein</Link>
            {whatsappNumber&&<a className="btn secondary" style={{minHeight:52,alignItems:'center',color:'#15803d',fontWeight:800}} target="_blank" rel="noreferrer" href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent('Assalamualaikum, mera cart recovery link expire ho gaya hai. Kya aap meri cheezein dobara bhej sakte hain?')}`}>WhatsApp par store se madad lein</a>}
            <button type="button" className="btn secondary" style={{minHeight:52}} onClick={()=>window.location.reload()}>Dobara try karein</button>
          </div>
        </>
      ) : (
        <>
          <h2>Cart wapas la rahe hain…</h2>
          <p className="muted">Ek minute — aapki cheezein cart mein wapas daal rahe hain. Page band na karein.</p>
        </>
      )}
    </div>
  );
}
