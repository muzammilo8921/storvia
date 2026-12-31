'use client';
// Share-link landing: remember the code, then send the shopper to checkout
// (cart has items) or the shop — DiscountApply auto-applies it at checkout.
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { discountStorageKey } from './discount-apply';

export function DiscountShare({ slug: rawSlug, code: rawCode, codEnabled: rawCod }: { slug: string; code: string; codEnabled?: boolean }) { // dec29-next76: COD band store par bhi "COD par bhi chalega" wada tha
  const router = useRouter();
  // dec30-next80: codEnabled:'false' par "COD par bhi chalega" jhoot;
  // slug unencoded redirect/href tootta tha.
  const slug = typeof rawSlug === 'string' ? rawSlug : '';
  const code = typeof rawCode === 'string' ? rawCode.trim().slice(0, 64) : ''; // dec30-next75b khaali code 'yaad kar liya' jhoot tha
  const codEnabled = (rawCod as unknown) === false || (rawCod as unknown) === 'false' || (rawCod as unknown) === 'off' || (rawCod as unknown) === 0 ? false : rawCod === true ? true : undefined;
  const [saved, setSaved] = useState<boolean | null>(null); // dec29-next64: storage band ho to "yaad kar liya" jhoot tha
  useEffect(() => {
    if (!code) { setSaved(false); return; } // dec30-next75b: khaali code save/redirect nahi
    let ok = false;
    try { localStorage.setItem(discountStorageKey(slug), code); ok = localStorage.getItem(discountStorageKey(slug)) === code; } catch {}
    setSaved(ok);
    // dec29-next68: save fail par khud redirect ho jata tha — warning
    // kabhi dikhti hi nahi thi aur shop par code URL se bhi gum ho
    // jata tha. Ab yahin ruk kar code note karwayein, button shopper dabaye.
    if (!ok) return;
    let hasCart = false;
    // dec30-next75b: corrupt cart string 'abc' ki length par checkout
    // bhej deta tha jabke cart khaali tha — sane line hi cart hai.
    try { const a = JSON.parse(localStorage.getItem(`storvia-cart-${slug}`) || '[]');
      hasCart = Array.isArray(a) && a.some((i: any) => i && typeof i.productId === 'string' && i.productId
        && typeof i.price === 'number' && Number.isFinite(i.price) && i.price >= 0); } catch {}
    router.replace(`/s/${encodeURIComponent(slug)}/${hasCart ? 'checkout' : 'shop'}?discount=${encodeURIComponent(code)}`);
  }, [slug, code, router]);
  return (
    <div className="card" style={{ maxWidth: 420, margin: 'clamp(16px,6vw,48px) auto', textAlign: 'center' }} aria-busy="true">
      <p style={{ margin: 0, overflowWrap: 'anywhere' }}>🎟️ <b>{code}</b></p>
      {!code
        ? <><p className="muted">Is link mein discount code nahi hai — link adhoora hai. Shopping karke checkout par code khud likh dein, paisay nahi katay.</p>
          <p style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', margin: '14px 0 0' }}>
            <a className="btn" style={{ minHeight: 52, alignItems: 'center' }} href={`/s/${encodeURIComponent(slug)}/shop`}>Shopping karein</a>
          </p></>
        : <><p className="muted">{saved === false
        ? <>Is browser mein code yaad nahi ho saka — <b>ye code note kar lein</b>, checkout par discount wale box mein khud likhna hoga. </>
        : <>Code yaad kar liya hai — </>}checkout par cart is code ke qabil hua to discount lag jayega, warna wahan wajah saaf likhi aayegi. {codEnabled===false?'Is store par COD nahi hai — payment bank / online hogi aur email chahiye hoga.':'COD par bhi chalega — aam cheezon par email lazmi nahi, download/membership/subscription ke liye email chahiye hoga.'}</p>
      <p style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', margin: '14px 0 0' }}>
        <a className="btn" style={{ minHeight: 52, alignItems: 'center' }} href={`/s/${encodeURIComponent(slug)}/checkout?discount=${encodeURIComponent(code)}`}>Checkout par jayein</a>
        <a className="btn secondary" style={{ minHeight: 52, alignItems: 'center' }} href={`/s/${encodeURIComponent(slug)}/shop?discount=${encodeURIComponent(code)}`}>Shopping karein</a>
      </p>
      <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>Page khud na badlay to upar wala button dabayein{saved === false ? ' — code note kar lena, checkout par khud likhna hoga' : ' — code yaad rakha gaya hai'}.</p></>}
    </div>
  );
}
export default DiscountShare;
