import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { normalizeCode, isExpired, isScheduled } from '@/lib/discounts';
import { DiscountShare } from '@/components/discount-share';
import { parseCheckoutSettings } from '@/lib/checkout-settings';
import { parseJSON } from '@/lib/utils';
import { normalizeStoreSettings } from '@/lib/store-settings'; // dec29-next72: COD wada sirf jab store par COD ho

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Discount code', robots: { index: false, follow: false } };

// Shareable auto-apply link: /s/[slug]/discount/[code]
// Valid codes are remembered client-side and applied at checkout; anything
// unknown/paused/scheduled/expired gets a plain glass notice, no leak of
// other codes.
export default async function Page({ params }: { params: Promise<{ storeSlug: string; code: string }> }) {
  const { storeSlug, code: raw } = await params;
  const store = await prisma.store.findUnique({ where: { slug: storeSlug }, select: { id: true, name: true, settings: true } });
  if (!store) notFound();
  let decoded=raw; try{decoded=decodeURIComponent(raw)}catch{decoded=raw} // dec30-next84: malformed-% link poora page 500 kar deta tha
  const code = normalizeCode(decoded).slice(0,64);
  const encSlug=encodeURIComponent(storeSlug);
  const disc = code.length >= 2
    ? await prisma.discount.findFirst({ where: { storeId: store.id, code, method: 'code' } })
    : null;
  const codesOff = !parseCheckoutSettings((store as any).settings).allowDiscountCodes;
  const codEnabled = normalizeStoreSettings(parseJSON<any>((store as any).settings, {})).codEnabled; // dec29-next68: code theek, lekin store par discount band — checkout wada jhoot tha
  const valid = !!disc && disc.active===true && !isScheduled(disc) && !isExpired(disc)
    && !(Number(disc.usageLimit)>0 && Number(disc.usedCount) >= Number(disc.usageLimit)); // dec29-next50: limit poori = code ab nahi chalega
  if (!valid || codesOff) {
    return (
      <div className="card" style={{ maxWidth: 420, margin: 'clamp(16px,6vw,48px) auto', textAlign: 'center' }}>
        <p style={{ margin: 0, overflowWrap: 'anywhere' }}><b>{code || 'Discount code'}</b></p>
        <p className="muted">{valid&&codesOff?'Is store par discount code abhi nahi chalta — ye code checkout par nahi lagega.':'Ye code ab nahi chal raha — muddat khatam ho sakti hai ya code ghalat likha gaya hai.'} {codEnabled?'Baghair code ke bhi order ho jayega — aam COD cheezon par email lazmi nahi, download/membership/subscription ke liye email chahiye hoga.':'Baghair code ke bhi order ho jayega — is store par COD nahi hai, payment bank / online hogi aur email chahiye hoga.'}</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          <a className="btn" style={{ minHeight: 52, alignItems: 'center', justifyContent: 'center', flex: '1 1 150px' }} href={`/s/${encSlug}/shop`}>Shopping karein</a>
          <a className="btn secondary" style={{ minHeight: 52, alignItems: 'center', justifyContent: 'center', flex: '1 1 150px' }} href={`/s/${encSlug}/cart`}>Cart dekhein</a>
          <a className="btn secondary" style={{ minHeight: 52, alignItems: 'center', justifyContent: 'center', flex: '1 1 150px' }} href={`/s/${encSlug}/track`}>Order track karein</a>
        </div>
      </div>
    );
  }
  return <DiscountShare slug={storeSlug} code={code} codEnabled={codEnabled} />; // dec29-next76
}
