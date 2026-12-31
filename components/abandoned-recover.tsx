'use client';
import { useEffect, useState } from 'react';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import {currencyExponent} from '@/lib/markets'; // dec29-next55 JPY/KWD exponent
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { getCart, setCart, type CartItem } from './storefront';
import { poolCapFor } from '@/lib/cart-pool';
import { whatsappChatLink } from '@/lib/whatsapp'; // dec30-next78
import {isOffValue} from '@/lib/validation'; // dec30-next82

/** Landing for the recovery-email link: restores the abandoned cart
 *  (live prices/stock from the server) into this browser, then checkout. */
export function AbandonedRecover({ slug, currency:rawCurrency='Rs', whatsappNumber:rawWhatsapp='' }: { slug: string; currency?: string; whatsappNumber?: string }) {
  const currency=typeof rawCurrency==='string'&&rawCurrency?rawCurrency:'Rs'; // dec30-next82
  const whatsappNumber=typeof rawWhatsapp==='string'?rawWhatsapp:'';
  const slugEnc=encodeURIComponent(slug);
  const fmt=(n:number)=>/^(rs|pkr)$/i.test(String(currency||'').trim())?`Rs ${Math.round(Number(n||0)).toLocaleString('en-PK')}`:`${currency} ${Number(n||0).toLocaleString('en-PK',{maximumFractionDigits:currencyExponent(currency)})}`; // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
  const list=(items:CartItem[],label:string)=>(<div style={{textAlign:'start',border:'1px solid #e7e9df',borderRadius:14,padding:'10px 14px',flex:'1 1 240px',minWidth:0}}>
    <b>{label}</b>
    {items.map((i,k)=><p key={k} className="row between" style={{gap:10,flexWrap:'wrap',margin:'8px 0 0'}}><span style={{minWidth:0,overflowWrap:'anywhere'}}>{i.title}{i.variant?` (${i.variant})`:''} × {i.quantity}{i.planLabel?` · ${i.planLabel}`:''}{i.preorderBalance?` · ${i.sellingPlanId?'aaj subscription wali qeemat hai, pre-order ke baaki':i.price>0?'ye advance hai, baaki':'abhi advance nahi hai, kul'} ${fmt(i.preorderBalance*i.quantity)} release par`:''}</span><b>{fmt(i.price*i.quantity)}</b></p>)}
    <p className="row between" style={{gap:10,borderTop:'1px solid #f0eef7',paddingTop:8,margin:'10px 0 0'}}><span>Cheezon ka kul (shipping / tax / COD fee baghair — checkout par saaf dikhega)</span><b>{fmt(items.reduce((a,i)=>a+i.price*i.quantity,0))}</b></p>
    {items.some(i=>i.preorderBalance)&&<p className="row between" style={{gap:10,margin:'4px 0 0',color:'#b45309',fontWeight:600}}><span>Pre-order ke baaki paisay (release par, kul mein shamil nahi)</span><b>{fmt(items.reduce((a,i)=>a+(i.preorderBalance||0)*i.quantity,0))}</b></p>}
    <p className="muted" style={{fontSize:13,margin:'4px 0 0'}}>{items.some(i=>i.requiresShipping!==false)?'Delivery charges hon to checkout par add honge — tax / COD fee bhi wahan saaf dikhega.':'Is cart mein delivery wali cheez nahi hai — delivery charges nahi lagenge; tax / COD fee ho to checkout par add hoga.'}</p></div>);
  const router = useRouter();
  const token = useSearchParams().get('t') || '';
  const [err, setErr] = useState('');
  const [errTitle, setErrTitle] = useState('Ye link expire ho gaya hai'); // dec29-next58: har nakami expire nahi hoti
  const [pending, setPending] = useState<CartItem[] | null>(null);
  const [existing, setExisting] = useState<CartItem[]>([]);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await shopperFetch(`/api/s/${slugEnc}/recover?t=${encodeURIComponent(token)}`);
        const d = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok || (d.ok!==undefined&&d.ok!==true) || !Array.isArray(d.items) || !d.items.length) { // dec30-next82: ok:'false' cart restore kar deta tha
          // dec29-next58: status ke hisaab se sach — 409 par order ho chuka
          // hai; "koi order nahi bana, dobara checkout karein" double order
          // karwa sakta tha. 410 = cheezein khatam, 429/5xx = link theek hai.
          if (r.status === 409) { setErrTitle('Is cart ka order ho chuka hai'); setErr('Ye cart pehle hi order ban chuki hai — dobara order ya dobara payment na karein. Apna order track karein; na mile to store se pooch lein.'); }
          else if (r.status === 410) { setErrTitle('Cheezein ab available nahi hain'); setErr('Is cart ki cheezein stock khatam honay ya band honay ki wajah se ab nahi milti — is se koi order ya payment nahi bana. Shopping karke doosri cheezein chunein.'); }
          else if (r.status === 429) { setErrTitle('Bohat zyada koshish ho gayi hai'); setErr('Kuch minute ruk kar yehi link dobara kholein — link expire nahi hua, aur koi order ya payment nahi bana.'); }
          else if (r.ok) { setErrTitle('Cart wapas laana tay nahi hua'); setErr('Recovery ki maloomat tay nahi hui — cart restore nahi hua aur paisay nahi katay. Yehi link dobara kholein ya shopping karein.'); }
          else if (r.status >= 500) { setErrTitle('Abhi cart wapas nahi aa saki'); setErr('Store ki taraf masla hai — kuch dair baad yehi link dobara kholein. Koi order ya payment nahi bana.'); }
          else setErr('Ye recovery link ghalat hai ya expire ho gaya hai. Ghabrayein nahi — aapka koi order ya payment nahi bana. Items dobara cart mein daal kar checkout kar lein, ya pehle wala order track kar lein.');
          return;
        }
        // dec29-next73: corrupt recovery echo (negative qeemat/quantity,
        // object title) cart zeher bana deta tha — sane lines hi rakhein.
        const cleanItems=(d.items as any[]).filter(i=>i&&typeof i.productId==='string'&&i.productId
          &&typeof i.title==='string'&&i.title&&typeof i.price==='number'&&Number.isFinite(i.price)&&i.price>=0
          &&Number.isInteger(i.quantity)&&i.quantity>=1&&i.quantity<=99)
          .map(i=>({...i,variant:typeof i.variant==='string'?i.variant:'',variantId:typeof i.variantId==='string'?i.variantId:undefined,sellingPlanId:typeof i.sellingPlanId==='string'?i.sellingPlanId:undefined,planLabel:typeof i.planLabel==='string'?i.planLabel:undefined,image:typeof i.image==='string'&&(/^(https:\/\/|\/(?!\/))/i.test(i.image)||/^data:image\//i.test(i.image))?i.image:'',kind:typeof i.kind==='string'?i.kind:undefined,requiresShipping:!['digital','membership'].includes(i.kind)&&!isOffValue(i.requiresShipping), // dec30-next82: digital par delivery charges ka jhootweightKg:typeof i.weightKg==='number'&&Number.isFinite(i.weightKg)&&i.weightKg>=0?i.weightKg:0,preorderReleaseAt:typeof i.preorderReleaseAt==='string'?i.preorderReleaseAt:undefined,poolUse:undefined, // dec30-next78 object fields crash/delivery jhoot
           preorderBalance:typeof i.preorderBalance==='number'&&i.preorderBalance>0?i.preorderBalance:undefined,
           maxQuantity:Number.isInteger(i.maxQuantity)&&i.maxQuantity>=1?Math.min(99,i.maxQuantity):undefined}));
        if(!cleanItems.length){setErrTitle('Cheezein ab available nahi hain');
          setErr('Is cart ki cheezein ab available nahi hain ya link ki maloomat theek nahi hai — is se koi order ya payment nahi bana. Shopping karke doosri cheezein chunein.');return;}
        d.items=cleanItems;
        // Never silently wipe a cart the shopper already built on this
        // phone: if one exists, let them merge / replace / keep it.
        const current = getCart(slug);
        if (current.length) { setExisting(current); setPending(d.items); return; }
        if(!setCart(slug, d.items)){setErrTitle('Cart save nahi ho saka');setErr('Recovery wali cart is browser mein save nahi ho rahi — private/incognito setting band karke yehi link dobara kholein. Koi order ya payment nahi bana, paisay nahi katay.');return} // dec29-next65: pehle internet jhoot tha
        router.replace(`/s/${slugEnc}/checkout`);
      } catch {
        if (live) { setErrTitle('Internet ka masla hai'); setErr('Cart wapas nahi aa saka. Dobara try karein; is se koi order ya payment nahi banta.'); }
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
              if(setCart(slug,merged))router.replace(`/s/${slugEnc}/cart`);else{setPending(null);setErrTitle('Cart save nahi ho saka');setErr('Cart is browser mein save nahi ho rahi — private/incognito setting band karke yehi link dobara kholein. Koi order ya payment nahi bana, paisay nahi katay.')}}}>Dono mila dein</button> // dec29-next65
            <button type="button" className="btn secondary" style={{minHeight:52}} onClick={()=>{if(setCart(slug,pending))router.replace(`/s/${slugEnc}/checkout`);else{setPending(null);setErrTitle('Cart save nahi ho saka');setErr('Cart is browser mein save nahi ho rahi — private/incognito setting band karke yehi link dobara kholein. Koi order ya payment nahi bana, paisay nahi katay.')}}}>Sirf recovery wali rakhein</button>
            <Link className="btn secondary" style={{minHeight:52,alignItems:'center'}} href={`/s/${slugEnc}/cart`}>Meri mojooda cart rakhein</Link>
          </div>
          <p className="muted" style={{fontSize:13}}>Prices aur stock checkout par dobara check hote hain — jo cheez khatam ho gayi hogi wo wahan saaf likhi aayegi.</p>
        </>
      ) : err ? (
        <>
          <h2>{errTitle}</h2>
          <p className="muted">{err}</p>
          <div className="row" style={{justifyContent:'center',flexWrap:'wrap',gap:10}}>
            <Link className="btn" style={{minHeight:52,alignItems:'center'}} href={`/s/${slugEnc}/shop`}>Shopping karein</Link>
            <Link className="btn secondary" style={{minHeight:52,alignItems:'center'}} href={`/s/${slugEnc}/track`}>Order track karein</Link>
            {whatsappChatLink(whatsappNumber,`Assalamualaikum, cart recovery par masla hai: ${errTitle}. Kya aap madad kar sakte hain?`)&&<a className="btn secondary" style={{minHeight:52,alignItems:'center',color:'#15803d',fontWeight:800}} target="_blank" rel="noreferrer" href={whatsappChatLink(whatsappNumber,`Assalamualaikum, cart recovery par masla hai: ${errTitle}. Kya aap madad kar sakte hain?`)!}>WhatsApp par store se madad lein</a>}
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
