'use client';
// Order tracking (agent 88): glass card, status timeline, itemised totals.
// Reuses /api/s/[slug]/track (order number + mobile number ya email).
import { useEffect, useRef, useState } from 'react';
import {shopperFetch} from '@/lib/shopper-fetch'; // dec30-next90 latka request = hamesha busy
import Link from 'next/link';
import type { TrackedOrder } from '@/lib/order-tracking';
import { CustomerReturn } from './customer-return';
import { emailTypoFix, phoneReadback } from './storefront';
import { whatsappChatLink } from '@/lib/whatsapp';
import { shopperError } from '@/lib/shopper-error';
import { latinDigits } from '@/lib/shopper-digits'; // dec30-next87 Urdu digits
import { isBlankText } from '@/lib/shopper-blank';
import { shopperEmailOk, focusShopperField } from '@/lib/shopper-form'; // dec31-next111 native English bubble ki jagah Roman ghalti
import { useShopperBfcache } from '@/lib/shopper-bfcache'; // dec30-next98
import { shopperOffline } from '@/lib/shopper-offline'; // dec30-next99
import { cleanEmailPaste, cleanOrderNumberPaste, overLongOrderNumber, overLongOrderNumberMsg, overLongEmail, overLongEmailMsg } from '@/lib/shopper-paste'; // dec31-next147 // dec31-next145 lamba order number generic ilzaam khata tha // dec30-next92 "Order #SV-999." paste // dec30-next89 invisible-only contact par "order nahi mila" jhoot tha
import { minorToMajor, currencyExponent } from '@/lib/markets'; // dec29-next53: refund minor units — JPY/KWD par /100 jhoot tha

const glass: React.CSSProperties = {
  background: 'rgba(255,255,255,.72)', backdropFilter: 'blur(18px) saturate(1.4)',
  WebkitBackdropFilter: 'blur(18px) saturate(1.4)', border: '1px solid rgba(255,255,255,.65)',
  borderRadius: 24, boxShadow: '0 24px 60px rgba(30,27,75,.14)', padding: 'clamp(18px,5vw,28px)',
};
const fmt = (c: string, n: number) => {const cur=typeof c==='string'&&c.trim()?c.trim():'Rs';return /^(rs|pkr)$/i.test(cur) ? `Rs ${Math.round(Math.max(0,Number(n)||0)).toLocaleString('en-PK')}` : `${cur} ${Math.max(0,Number(n)||0).toLocaleString('en-PK', { maximumFractionDigits: currencyExponent(cur) })}`}; // dec30-next78 object currency // dec30-next104: phone language qeemat/tareekh ke digits badal deti thi (Rs 120.000 / Arabic digits), receipt se mismatch + hydration
const STATUS_ROMAN:Record<string,string>={pending:'Order mil gaya — store confirm karega',confirmed:'Confirm ho gaya',processing:'Pack ho raha hai',shipped:'Parcel nikal gaya hai',delivered:'Mil gaya',cancelled:'Cancel ho gaya',refunded:'Paisay wapas ho gaye',partially_refunded:'Kuch paisay wapas hue',returned:'Wapas ho gaya',awaiting_payment:'Payment ka intezar hai',failed:'Payment nahi hui',draft:'Order confirm nahi hua',ready_for_pickup:'Pickup ke liye tayyar hai'};
const STEP_ROMAN:Record<string,string>={pending:'Order mila',confirmed:'Confirm',processing:'Packing',ready_for_pickup:'Pickup tayyar',shipped:'Nikal gaya',delivered:'Mil gaya',cancelled:'Cancel'};
const HINT_ROMAN:Record<string,string>={pending:'Order mil gaya hai — store confirm karega, phone paas rakhein.',confirmed:'Store ne confirm kar diya hai — parcel tayyar ho raha hai.',processing:'Parcel pack ho raha hai.',ready_for_pickup:'Parcel tayyar hai — pickup wali jagah se le lein.',shipped:'Parcel nikal gaya hai — raste mein hai.',delivered:'Parcel mil gaya hai — order mukammal hai.',cancelled:'Order cancel ho gaya hai — parcel nahi aayega.',refunded:'Paisay wapas ho gaye hain.',partially_refunded:'Kuch paisay wapas hue hain — baaki order waisa hi hai.',returned:'Cheez store ko wapas ho gayi hai.',awaiting_payment:'Payment confirm hone par order pakka hoga — paisay kat chuke hon to dobara pay na karein.',failed:'Payment nahi hui — parcel nahi aayega, paisay katay hon to store se rabta karein.',draft:'Order abhi confirm nahi hua hai.'};
const PAY_ROMAN:Record<string,string>={cod:'Cash on Delivery — parcel/pickup par cash',card:'Card (online payment)',bank:'Bank transfer',bank_transfer:'Bank transfer',wallet:'Wallet (online payment)'};
// dec29-next46: API status is raw — pending+awaiting_payment/failed read
// "Order mil gaya" (unpaid shown placed). Derive like account/confirmation.
const effStatus=(o:any)=>{const ps=String(o?.paymentStatus||'pending');
 return o?.status==='cancelled'||ps==='cancelled'?'cancelled':o?.status==='failed'||ps==='failed'?'failed'
 :ps==='awaiting_payment'||o?.status==='awaiting_payment'?'awaiting_payment':o?.status==='draft'?'draft'
 :o?.status==='refunded'||ps==='refunded'?'refunded':ps==='partially_refunded'&&o?.status!=='delivered'?'partially_refunded':o?.status};
// dec29-next49: download/membership-only order par parcel/rider wording
// jhoot thi (next47/48 residual) — server ab noShip bhejta hai.
const statusRoman=(o:any)=>o?.noShip&&effStatus(o)==='shipped'?'Bhej diya gaya hai':o?.noShip&&effStatus(o)==='processing'?'Tayyar ho raha hai':o?.noShip&&effStatus(o)==='ready_for_pickup'?'Tayyar hai — email check karein':o?.shippingMethod==='pickup'&&effStatus(o)==='shipped'?'Pickup ke liye tayyar hai':o?.shippingMethod==='pickup'&&effStatus(o)==='cancelled'?'Cancel ho gaya':STATUS_ROMAN[effStatus(o)]||o?.statusLabel; // dec29-next57 download; dec29-next59: pickup shipped par parcel-raste jhoot tha
const hintRoman=(o:any)=>{const e=effStatus(o);const cs=String(o?.courier?.status||'');if(cs==='returned'&&e==='shipped')return 'Courier ke mutabiq parcel store ko wapas ja raha hai — raste mein nahi hai, rider ko cash na dein.';if(cs==='cancelled'&&e==='shipped')return 'Courier booking cancel ho gayi hai — parcel raste mein nahi hai, rider ko cash na dein.';if(cs==='delivered'&&e==='shipped')return 'Courier ke mutabiq parcel mil gaya hai — store halat update karega, cash dobara na dein.'; // dec29-next63 courier halat; dec29-next73: pickup hint comment mein phansa tha
 if(o?.shippingMethod==='pickup'&&!o?.noShip)return e==='shipped'||e==='ready_for_pickup'?'Pickup ke liye tayyar hai — pickup wali jagah se le lein, parcel raste mein nahi hai.':e==='cancelled'?'Order cancel ho gaya hai — pickup nahi hoga.':e==='failed'?'Payment nahi hui — pickup nahi hoga, paisay katay hon to store se rabta karein.':e==='confirmed'?'Store ne confirm kar diya hai — pickup ke liye tayyar ho raha hai.':e==='processing'?'Pickup ke liye pack ho raha hai.':e==='delivered'?'Mil gaya hai — order mukammal hai.':HINT_ROMAN[e];if(!o?.noShip)return HINT_ROMAN[e]; // dec29-next59 pickup hint
 return e==='confirmed'?'Store ne confirm kar diya hai — download / membership email par milegi.'
 :e==='processing'?'Download / membership tayyar ho rahi hai — email check karte rahein.'
 :e==='ready_for_pickup'?'Tayyar hai — download / membership email (inbox + spam) check karein, na mile to store se rabta karein.'
 :e==='shipped'?'Bhej diya gaya hai — email (inbox + spam) check karein, na mile to store se rabta karein.'
 :e==='delivered'?'Mil gaya hai — order mukammal hai.'
 :e==='cancelled'?'Order cancel ho gaya hai — download / membership nahi milegi.'
 :e==='failed'?'Payment nahi hui — download / membership nahi milegi, paisay katay hon to store se rabta karein.'
 :HINT_ROMAN[e]};
const COURIER_ROMAN:Record<string,string>={booked:'Courier book ho gaya hai',picked_up:'Courier ne parcel utha liya hai',in_transit:'Parcel raste mein hai',out_for_delivery:'Rider aaj delivery ke liye nikla hai',delivered:'Courier ke mutabiq mil gaya hai',returned:'Parcel store ko wapas ja raha hai',cancelled:'Courier booking cancel ho gayi hai — parcel raste mein nahi hai'}; // dec29-next63: cancelled courier par 'courier ke paas hai' jhoot tha
const when = (iso: string) => { const d=typeof iso==='string'?new Date(iso):null; return d&&Number.isFinite(+d)?d.toLocaleString('en-PK',{dateStyle:'medium',timeStyle:'short'}):'tareekh store se pooch lein'; }; // dec30-next78 Invalid Date
const fmtDay=(v:any)=>{const d=typeof v==='string'?new Date(v):null;return d&&Number.isFinite(+d)?d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'tareekh store se pooch lein'};

export default function OrderTracking({ slug, storeName, initialNumber = '', whatsappNumber = '' }: { slug: string; storeName?: string; initialNumber?: string; whatsappNumber?: string }) {
  const [form, setForm] = useState({ number: initialNumber, contact: '' });
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [statusFlash, setStatusFlash] = useState('');
  const [stale, setStale] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [retryIn, setRetryIn] = useState(0); // 429 countdown (manual lookup)
  // After a 429 the 90s auto-refresh must back off, not keep hammering the
  // 20-lookups/15-min limit (two open tabs alone can exhaust it).
  const backoffUntil = useRef(0);
  const [copied, setCopied] = useState(false);
  const [copiedAwb, setCopiedAwb] = useState(false);
  const [copyFail, setCopyFail] = useState('');
  const [remember, setRemember] = useState(false);const [rememberNote,setRememberNote]=useState(''); // dec29-next66
  // Shared phones are common: saving the email is opt-in only.
  useEffect(() => { try {
    const d = JSON.parse(localStorage.getItem(`storvia-track-${slug}`) || 'null');
    const savedContact=typeof d?.contact==='string'?d.contact:typeof d?.email==='string'?d.email:'';
    if (savedContact) { setRemember(true);
      setForm(f => ({ number: f.number || (typeof d.number==='string'?d.number:''), contact: savedContact })); } // dec30-next78 object storage form zeher tha
  } catch { /* ignore */ } }, [slug]);
  const prevStatus = useRef('');
  const lastFetch = useRef(0);
  // Only the newest lookup may touch state: a slow auto-refresh started
  // before a manual lookup must not overwrite the newer result (or clear
  // its busy state), and a silent tick never supersedes a manual lookup.
  const reqSeq = useRef(0);
  const busyRef = useRef(false);
  useShopperBfcache(()=>{reqSeq.current++;busyRef.current=false;setBusy(false)}); // dec30-next98 late jawab purana order na dikhaye
  // Credentials that actually matched an order. Auto-refresh / Refresh must
  // reuse these, not whatever the user has since typed into the form —
  // otherwise editing a field silently swaps (or loses) the tracked order.
  const creds = useRef<{ number: string; contact: string } | null>(null);

  async function lookup(e?: React.FormEvent, silent = false, useSaved = false) {
    e?.preventDefault();
    if (silent && busyRef.current) return; // manual lookup in flight wins
    // dec30-next89: NBSP/zero-width paste required pass karke khaali contact
    // bhejta tha, jawab "order nahi mila" — shopper samajhta order gayab.
    if (!silent && !useSaved && isBlankText(form.number)) { setErr('Order number khaali hai — confirmation wala order number (SV-…) likhein, phir track karein. Paisay nahi katay.'); focusShopperField('sv-track-number'); return; }
    // dec31-next145: 64 se lamba number server par generic ilzaam khata tha
    const overNum=!silent&&!useSaved?overLongOrderNumber(form.number,64):null;
    if (overNum) { setErr(overLongOrderNumberMsg(form.number,overNum,64,'Order check nahi hua.')); focusShopperField('sv-track-number'); return; }
    if (!silent && !useSaved && isBlankText(form.contact)) { setErr('Mobile number ya email khaali hai — checkout wala mobile number likhein, email diya tha to wo bhi chalega. Paisay nahi katay.'); focusShopperField('sv-track-contact'); return; }
    const overTrackEmail=!silent&&!useSaved&&form.contact.includes('@')?overLongEmail(form.contact,254):null; // dec31-next147 contact had 254, lamba email generic "order nahi mila" khata tha
    if (overTrackEmail) { setErr(overLongEmailMsg(form.contact,overTrackEmail,254,'Order check nahi hua.','Wahi chhota email likhein jo checkout par diya tha, ya checkout wala mobile number likh dein.')); focusShopperField('sv-track-contact'); return; }
    if (!silent && !useSaved && form.contact.includes('@') && !shopperEmailOk(form.contact)) { setErr('Email theek nahi lag raha — maslan naam@gmail.com likhein, ya checkout wala mobile number likh dein. Paisay nahi katay.'); focusShopperField('sv-track-contact'); return; }
    // dec30-next99: band internet par check hua hi nahi — order-nahi-
    // mila wala shak jhoot tha. Silent auto-refresh purana rasta leta hai.
    if (!silent && shopperOffline()) { setErr('Internet band hai — order check nahi hua, is ka matlab order nahi hai ye nahi hai. Internet on karke dobara track karein, dobara order ya dobara payment na karein.'); return; }
    const seq = ++reqSeq.current;
    // Refresh/auto-refresh failures keep the last known status on screen
    // (flagged stale) instead of wiping the tracked order on a network
    // blip or a 429; only a fresh form submit clears it.
    const keepOnFail = silent || useSaved;
    if (!silent) { busyRef.current = true; setBusy(true); setErr(''); if (!useSaved) setStatusFlash(''); }
    lastFetch.current = Date.now();
    try {
      const r = await shopperFetch(`/api/s/${slug}/track`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(useSaved || silent ? (creds.current ?? { number: latinDigits(form.number).trim().toUpperCase(), contact: latinDigits(form.contact).trim() }) : { number: latinDigits(form.number).trim().toUpperCase(), contact: latinDigits(form.contact).trim() }), // dec30-next87: SV-۱۲۳ / ۰۳۰۰ server ko ajnabi thay
      });
      let d = await r.json().catch(() => ({})); // dec29-next76 saneOrder echo wapas likhna hai
      if (seq === reqSeq.current) { // a newer lookup supersedes this one
        // dec29-next76: corrupt track echo (timeline/items gayab,
        // negative kul, javascript: courier link) page gira deta tha.
        const saneOrder=(o:any)=>o&&typeof o.number==='string'&&o.number&&typeof o.status==='string'
         &&Array.isArray(o.items)&&Array.isArray(o.timeline)
         &&['total','subtotal'].every(k=>typeof o[k]==='number'&&Number.isFinite(o[k])&&o[k]>=0)
         ?{...o,items:o.items.filter((i:any)=>i&&typeof i.title==='string'&&typeof i.lineTotal==='number'&&Number.isFinite(i.lineTotal)&&i.lineTotal>=0)
            .map((i:any)=>({...i,variant:typeof i.variant==='string'?i.variant:'',quantity:Math.min(99,Math.max(1,Math.floor(Number(i.quantity)||1)))})),
           timeline:o.timeline.filter((s:any)=>s&&typeof s.status==='string').map((s:any)=>({...s,label:typeof s.label==='string'?s.label:s.status,state:['done','current','cancelled','todo'].includes(s.state)?s.state:'todo'})),
           courier:o.courier&&typeof o.courier==='object'?{...o.courier,label:typeof o.courier.label==='string'?o.courier.label:'Courier',status:typeof o.courier.status==='string'?o.courier.status:'',trackingNumber:typeof o.courier.trackingNumber==='string'?o.courier.trackingNumber:'',trackingUrl:typeof o.courier.trackingUrl==='string'&&(/^\/(?!\/)/.test(o.courier.trackingUrl)||/^https:\/\//i.test(o.courier.trackingUrl))?o.courier.trackingUrl:''}:null,
           discount:typeof o.discount==='number'&&Number.isFinite(o.discount)?Math.max(0,o.discount):0,shipping:typeof o.shipping==='number'&&Number.isFinite(o.shipping)?Math.max(0,o.shipping):0,tax:typeof o.tax==='number'&&Number.isFinite(o.tax)?Math.max(0,o.tax):0,promoDiscount:typeof o.promoDiscount==='number'&&Number.isFinite(o.promoDiscount)?Math.max(0,o.promoDiscount):0,giftCardAmount:typeof o.giftCardAmount==='number'&&Number.isFinite(o.giftCardAmount)?Math.max(0,o.giftCardAmount):0,loyaltyDiscount:typeof o.loyaltyDiscount==='number'&&Number.isFinite(o.loyaltyDiscount)?Math.max(0,o.loyaltyDiscount):0,
           shippingDiscount:typeof o.shippingDiscount==='number'&&Number.isFinite(o.shippingDiscount)?Math.max(0,o.shippingDiscount):0,codFee:typeof o.codFee==='number'&&Number.isFinite(o.codFee)?Math.max(0,o.codFee):0,giftWrapFee:typeof o.giftWrapFee==='number'&&Number.isFinite(o.giftWrapFee)?Math.max(0,o.giftWrapFee):0,tip:typeof o.tip==='number'&&Number.isFinite(o.tip)?Math.max(0,o.tip):0,
           refundedMinor:typeof o.refundedMinor==='number'&&Number.isFinite(o.refundedMinor)?Math.max(0,o.refundedMinor):0,preorderBalance:typeof o.preorderBalance==='number'&&Number.isFinite(o.preorderBalance)?Math.max(0,o.preorderBalance):0,giftWrap:o.giftWrap===true,noShip:o.noShip===true,
           currency:typeof o.currency==='string'&&o.currency?o.currency:'Rs',city:typeof o.city==='string'?o.city:'',createdAt:typeof o.createdAt==='string'?o.createdAt:'',updatedAt:typeof o.updatedAt==='string'?o.updatedAt:'',pickupLocation:typeof o.pickupLocation==='string'?o.pickupLocation:'',deliveryEstimate:typeof o.deliveryEstimate==='string'?o.deliveryEstimate:'',discountCode:typeof o.discountCode==='string'?o.discountCode:'',taxLabel:typeof o.taxLabel==='string'?o.taxLabel:'',taxRate:typeof o.taxRate==='number'&&Number.isFinite(o.taxRate)&&o.taxRate>=0?o.taxRate:0,taxInclusive:o.taxInclusive===true,shippingRate:typeof o.shippingRate==='string'?o.shippingRate:'',loyaltyPointsRedeemed:typeof o.loyaltyPointsRedeemed==='number'&&Number.isFinite(o.loyaltyPointsRedeemed)?Math.max(0,Math.floor(o.loyaltyPointsRedeemed)):0,paymentMethod:typeof o.paymentMethod==='string'?o.paymentMethod:'',paymentStatus:typeof o.paymentStatus==='string'?o.paymentStatus:'',paymentLabel:typeof o.paymentLabel==='string'?o.paymentLabel:'',shippingMethod:typeof o.shippingMethod==='string'?o.shippingMethod:'',statusLabel:typeof o.statusLabel==='string'?o.statusLabel:'',preorderReleaseAt:typeof o.preorderReleaseAt==='string'?o.preorderReleaseAt:'',returnOptions:o.returnOptions&&typeof o.returnOptions==='object'?o.returnOptions:undefined}:null; // dec30-next78 object fields crash/[object] thay
        if (r.ok && d.order && !saneOrder(d.order)) {
          if (keepOnFail) setStale(true);
          else { setOrder(null); prevStatus.current=''; setStale(false);
            setErr('Order ki maloomat tay nahi hui — halat check nahi ho saka, is ka matlab order nahi hai ye nahi hai. Dobara order ya dobara payment na karein, kuch minute baad dobara track karein.'); }
        } else if (r.ok && d.order) { d={...d,order:saneOrder(d.order)};
          const eff=effStatus(d.order);
          if (prevStatus.current && prevStatus.current !== eff)
            setStatusFlash(`${['cancelled','failed','refunded','returned'].includes(eff)?'Order ki halat badal gayi':'Khushkhabri — order ki halat badal gayi'}: ${statusRoman(d.order)}.`);
          prevStatus.current = eff;
          if (!silent && !useSaved) { creds.current = { number: latinDigits(form.number).trim().toUpperCase(), contact: latinDigits(form.contact).trim() };
            // dec29-next66: save/remove fail khamosh tha — tick par yaad
            // nahi rehta tha, untick par shared phone par details reh jati thi.
            try { if (remember) { localStorage.setItem(`storvia-track-${slug}`,
              JSON.stringify({ number: latinDigits(form.number).trim().toUpperCase(), contact: latinDigits(form.contact).trim() }));
              if (!localStorage.getItem(`storvia-track-${slug}`)) throw new Error('save'); setRememberNote(''); }
              else { localStorage.removeItem(`storvia-track-${slug}`);
              if (localStorage.getItem(`storvia-track-${slug}`)) throw new Error('remove'); setRememberNote(''); } }
            catch { setRememberNote(remember
              ? 'Is phone par yaad nahi rakha ja saka (browser storage band hai) — order number note kar lein, dobara aane par khud likhna hoga. Paisay nahi katay.'
              : 'Purani saved details is phone se hat nahi sakin (browser storage band hai) — shared phone hai to browser ki site data saaf kar dein, warna agla banda ye order dekh sakta hai.'); } }
          setOrder(d.order); setLastChecked(new Date()); setErr(''); setStale(false); setRateLimited(false); setRetryIn(0); backoffUntil.current = 0;
        } else if (keepOnFail) {
          setStale(true);
          if (r.status === 429) { setRateLimited(true); backoffUntil.current = Date.now() + 5 * 60_000; }
        }
        else if (r.status === 429) {
          // 429 is not "order not found": keep the typed details, count
          // down, and point at WhatsApp help instead of hammering retry.
          setRateLimited(true); backoffUntil.current = Date.now() + 5 * 60_000;
          setRetryIn(Math.min(900, Math.max(30, Number(r.headers.get('Retry-After')) || 60)));
          setErr('Bohat zyada koshishein ho gayi hain — kuch minute ruk kar dobara try karein. Order number aur number yahin likha rahega, dobara likhna nahi parega.');
        }
        // dec29-next61: 5xx store masla hai, order-nahi-mila/details-blame jhoot tha
        else if (r.status >= 500) { setOrder(null); prevStatus.current = ''; setStale(false); setErr('Store ki taraf se masla hai — order check nahi ho saka, is ka matlab order nahi hai ye nahi hai. Thodi dair baad dobara try karein, dobara order ya dobara payment na karein.'); }
        else { setOrder(null); prevStatus.current = ''; setStale(false); setErr(shopperError(d.error, 'Order nahi mila. Order number aur checkout wala email / mobile number check kar lein.')); }
      }
    } catch {
      if (seq === reqSeq.current) {
        if (keepOnFail) setStale(true); else setErr('Internet ka masla hai — dobara try karein. Order number aur number yahin likha rahega.');
      }
    }
    if (seq === reqSeq.current) { busyRef.current = false; setBusy(false); }
  }

  useEffect(() => {
    if (retryIn <= 0) return;
    const id = setInterval(() => setRetryIn(v => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [retryIn > 0]); // eslint-disable-line

  // Status-change banner is a moment, not a permanent fixture.
  useEffect(() => {
    if (!statusFlash) return;
    const id = setTimeout(() => setStatusFlash(''), 9000);
    return () => clearTimeout(id);
  }, [statusFlash]);

  // Live status: gentle auto-refresh while the order is still moving.
  // 90s keeps us well under the API's 20-lookups/15-min rate limit, pauses
  // in background tabs, and stops for good once delivered/cancelled.
  const live = !!order && !['delivered','cancelled','refunded','returned','failed'].includes(effStatus(order));
  useEffect(() => {
    if (!live) return;
    const tick = () => { if (document.visibilityState === 'visible' && Date.now() >= backoffUntil.current) lookup(undefined, true); };
    const id = setInterval(tick, 90_000);
    const onVis = () => { if (document.visibilityState === 'visible' && Date.now() - lastFetch.current > 45_000) tick(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  // Start over cleanly: without this, checking a second order meant editing
  // both fields over the first order's details (and its pinned credentials).
  function trackAnother() {
    reqSeq.current++; // any in-flight lookup must not resurrect the old order
    creds.current = null; prevStatus.current = ''; backoffUntil.current = 0;
    setOrder(null); setForm({ number: '', contact: '' }); setErr('');
    setStatusFlash(''); setStale(false); setRateLimited(false); setLastChecked(null);
    document.getElementById('sv-track-number')?.focus();
  }

  async function copyNumber() {
    if (!order) return;
    try { await navigator.clipboard.writeText(order.number); setCopied(true); setCopyFail(''); setTimeout(() => setCopied(false), 1800); } catch { setCopyFail(`Copy nahi ho saka — order number ${order.number} yahin se note kar lein.`); }
  }

  const cancelled = !!order && effStatus(order) === 'cancelled';
  // dec29-next43: refunded/returned/failed/draft orders still told the
  // shopper to pay the rider + preorder balance at release.
  const dead = !!order && ['cancelled','refunded','returned','failed','draft'].includes(effStatus(order));
  // Stages reached (done + current) of total: Placed 25% … Shipped 75%,
  // Delivered 100% — counting only 'done' showed an empty bar once placed.
  const progress = order ? Math.round((order.timeline.filter((s) => s.state === 'done' || s.state === 'current').length / Math.max(1, order.timeline.length)) * 100) : 0;
  return (
    <div translate="no" className="notranslate" style={{ maxWidth: 640, margin: '0 auto', padding: '8px 4px 40px' }}>
      <style>{`
        @keyframes svTrackIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
        @keyframes svTrackFill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
        @keyframes svTrackPulse{0%,100%{box-shadow:0 0 0 0 rgba(22,163,74,.45)}50%{box-shadow:0 0 0 6px rgba(22,163,74,0)}}
        .sv-track-in{animation:svTrackIn .55s cubic-bezier(.22,1,.36,1) both}
        .sv-track-fill{transform-origin:left;animation:svTrackFill .8s cubic-bezier(.22,1,.36,1) both}
        .sv-track-dot{animation:svTrackPulse 2s ease-in-out infinite}
        .sv-track-item{border-radius:12px;padding:6px 10px;margin:2px -10px!important;transition:background .25s ease,transform .25s ease}
        .sv-track-item:hover{background:rgba(255,255,255,.75);transform:translateX(3px)}
        @media (prefers-reduced-motion:reduce){.sv-track-in,.sv-track-fill,.sv-track-dot{animation:none}.sv-track-item{transition:none}}
      `}</style>
      <div style={glass}>
        <h1 style={{ textAlign: 'center', margin: '4px 0 6px' }}>Order track karein</h1>
        <p className="muted" style={{ textAlign: 'center', marginTop: 0 }}>
          {storeName ? `${storeName} · ` : ''}Order number aur checkout wala mobile number likhein — email diya tha to wo bhi chalega.
        </p>
        <form onSubmit={lookup} noValidate>
          {err && <div className="error" role="alert" style={{overflowWrap:'anywhere'}}>{err}</div>}
          <label htmlFor="sv-track-number">Order number</label>
          <input id="sv-track-number" name="number" className="input" required placeholder="SV-…" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="next" autoFocus={!initialNumber} value={form.number}
            onChange={(e) => setForm({ ...form, number: cleanOrderNumberPaste(e.target.value) })} />
          <label htmlFor="sv-track-contact">Mobile number ya email</label>
          <input id="sv-track-contact" name="contact" className="input" required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" autoFocus={!!initialNumber} placeholder="0300 1234567 ya name@gmail.com" value={form.contact}
            onChange={(e) => setForm({ ...form, contact: e.target.value.includes('@') ? cleanEmailPaste(e.target.value) : latinDigits(e.target.value) })} />
          {emailTypoFix(form.contact) && <p role="status" style={{ margin: '6px 0 0', fontSize: 14 }}>Kya aapka matlab{' '}
            <button type="button" style={{ background: 'none', border: 0, padding: '10px 2px', minHeight: 52, color: '#4d7c0f', fontWeight: 800, cursor: 'pointer', textDecoration: 'underline' }}
              onClick={() => setForm({ ...form, contact: emailTypoFix(form.contact) })}>{emailTypoFix(form.contact)}</button> tha? Tap karke theek kar lein.</p>}
          {/^[+0-9][0-9\s().-]*$/.test(form.contact.trim()) && form.contact.replace(/\D/g, '').length >= 4 && (() => { const rb = phoneReadback(form.contact); return rb.warn
            ? <p role="alert" style={{ margin: '6px 0 0', fontSize: 14, color: '#b45309', fontWeight: 600 }}>{rb.warn}</p>
            : form.contact.replace(/\D/g, '').length >= 10
              ? <p role="status" style={{ margin: '6px 0 0', fontSize: 14 }}>Number check kar lein: <b dir="ltr">{rb.display}</b></p> : null; })()}
          <label className="row" style={{ gap: 8, alignItems: 'center', minHeight: 52, cursor: 'pointer', flexWrap: 'nowrap' }}>
            <input type="checkbox" checked={remember} onChange={(e) => { const on=e.target.checked; setRemember(on);
              // dec29-next68: untick par saved details agle kamyab lookup
              // tak rehti thi — shared phone par agla banda order dekh
              // sakta tha. Untick matlab abhi hataein, sach saath.
              if(!on){let removed=false;try{localStorage.removeItem(`storvia-track-${slug}`);
                removed=!localStorage.getItem(`storvia-track-${slug}`)}catch{}
                setRememberNote(removed?'':'Purani saved details is phone se hat nahi sakin (browser storage band hai) — shared phone hai to browser ki site data saaf kar dein, warna agla banda ye order dekh sakta hai.');}}}
              style={{ width: 20, height: 20, flex: 'none' }} />
            <span>Is phone par yaad rakhein <span className="muted">(shared phone hai to tick na karein)</span></span>
          </label>
          {rememberNote&&<p role="alert" style={{color:'#b45309',fontWeight:600,fontSize:14}}>{rememberNote}</p>}
          <button className="btn" disabled={busy || retryIn > 0} style={{ marginTop: 10, width: '100%', justifyContent: 'center', minHeight: 56, fontSize: 16 }}>
            {busy ? 'Dhoond rahe hain…' : retryIn > 0 ? `Dobara try karein ${Math.floor(retryIn / 60)}:${String(retryIn % 60).padStart(2, '0')} baad` : 'Order track karein'}
          </button>
          <p className="muted" style={{ fontSize: 13 }}>
            Email nahi diya tha (COD)? Koi baat nahi — order number + wahi mobile number likhein jo checkout par diya tha.
            Order number yaad nahi? Confirmation message (email diya tha to email, warna store ki call / WhatsApp) check karein.
            {whatsappChatLink(whatsappNumber,`Assalamualaikum, mera order track nahi ho raha. Order number: ${form.number || '-'} (tracking nahi ho rahi). Mera phone number yehi hai.`) && <> {' '}<a href={whatsappChatLink(whatsappNumber,`Assalamualaikum, mera order track nahi ho raha. Order number: ${form.number || '-'} (tracking nahi ho rahi). Mera phone number yehi hai.`)!}
              target="_blank" rel="noreferrer" style={{ fontWeight: 800, color: '#15803d', display: 'inline-flex', alignItems: 'center', minHeight: 52 }}>WhatsApp par order number bhej kar pooch lein</a></>}
          </p>
        </form>
        <div style={{ marginTop: 18, border: '1px dashed rgba(100,116,139,.4)', borderRadius: 14, padding: '12px 14px' }}>
          <b>Order mein masla hai?</b>
          <p className="muted" style={{ margin: '6px 0 0', fontSize: 14 }}>
            Address / number ghalat, paisay kat gaye lekin order pending, ya parcel nahi aaya —
            dobara order ya dobara payment na karein. Store ko order number
            {form.number ? <> <b>{form.number}</b></> : ''} aur masla bata dein
            {whatsappChatLink(whatsappNumber,`Assalamualaikum, mere order ${form.number || '-'} mein masla hai: `) ? <>: <a href={whatsappChatLink(whatsappNumber,`Assalamualaikum, mere order ${form.number || '-'} mein masla hai: `)!}
              target="_blank" rel="noreferrer" style={{ fontWeight: 800, color: '#15803d', display: 'inline-flex', alignItems: 'center', minHeight: 52 }}>WhatsApp par order help lein</a></>
            : ' — store ke contact page / confirmation message se rabta karein'}.
            {whatsappChatLink(whatsappNumber,'x')
              ? 'Payment ka screenshot hai to woh bhi WhatsApp par bhej dein, card number kabhi na bhejein.'
              : 'Payment ka screenshot apne paas rakhein aur store se rabta karke dikhayein, card number kabhi na bhejein.'}
          </p>
        </div>

        {order && (
          <div className="sv-track-in" style={{ marginTop: 26 }} aria-live="polite">
            {statusFlash && <div role="status" style={{ background: 'rgba(220,252,231,.85)', border: '1px solid rgba(22,163,74,.35)', color: '#166534', borderRadius: 14, padding: '10px 14px', marginBottom: 14, fontWeight: 600 }}>{statusFlash}</div>}
            <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                <b>Order {order.number}</b>
                <button type="button" onClick={copyNumber} aria-label="Order number copy karein"
                  style={{ border: '1px solid rgba(100,116,139,.35)', background: 'rgba(255,255,255,.7)', borderRadius: 999, padding: '2px 12px', minHeight: 52, fontSize: 12, cursor: 'pointer', transition: 'all .2s ease' }}>
                  {copied ? '✓ Copy ho gaya' : 'Copy karein'}
                </button>
              </span>
              <span className="pill" style={cancelled ? { background: '#fee2e2', color: '#991b1b' } : undefined}>{statusRoman(order)}</span>
            </div>
            {live && !stale && (
              <p className="muted" style={{ margin: '8px 0 0', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7 }}>
                <span className="sv-track-dot" aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: '#16a34a', display: 'inline-block' }} />
                Live hai — ye page khud refresh hota rahega{lastChecked ? ` · aakhri check ${lastChecked.toLocaleTimeString('en-PK', { timeStyle: 'short' })}` : ''}
              </p>
            )}
            {stale && (
              <p role="status" style={{ margin: '8px 0 0', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7, color: '#92400e' }}>
                <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: '#d97706', display: 'inline-block', flex: '0 0 auto' }} />
                {rateLimited ? 'Bohat zyada check ho gaya — ' : 'Abhi refresh nahi ho saka — '}aakhri maloom halat dikha rahe hain{lastChecked ? ` (${lastChecked.toLocaleTimeString('en-PK', { timeStyle: 'short' })})` : ''}. {live ? 'Khud dobara try karte rahenge.' : 'Kuch minute baad Refresh dabayein.'}
              </p>
            )}
            {copyFail && <p role="alert" style={{ margin: '8px 0 0', fontSize: 14, color: '#b45309', fontWeight: 600 }}>{copyFail}</p>}
            {hintRoman(order) && <p className="muted" style={{ margin: '6px 0 0' }}>{hintRoman(order)}</p>}
            {String(order.paymentStatus||'')==='partially_refunded'&&effStatus(order)!=='partially_refunded'&&<p role="status" style={{ margin: '6px 0 0', fontWeight: 600 }}>Is order ke kuch paisay wapas hue hain — baaki order waisa hi hai.</p>} {/* dec29-next47 partialRefund delivered par bhi */}
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Order diya: {when(order.createdAt)}{order.updatedAt !== order.createdAt ? ` · Aakhri tabdeeli: ${when(order.updatedAt)}` : ''}
              {order.city && !order.noShip ? ` · ${order.shippingMethod === 'pickup' ? 'Pickup sheher' : 'Delivery'}: ${order.city}` : ''}
            </p>

            {((order.shippingMethod==='pickup'&&order.pickupLocation)||(order.deliveryEstimate&&!order.noShip)) && !dead && effStatus(order)!=='delivered' && effStatus(order)!=='awaiting_payment' && !['returned','cancelled','delivered'].includes(String(order.courier?.status||'')) /* dec29-next63: unpaid/courier-band par delivery wada nahi */ && <p role="status" style={{ margin: '8px 0 0', fontWeight: 600 }}>{order.shippingMethod==='pickup'&&order.pickupLocation?`Pickup yahan se hai: ${order.pickupLocation}`:''}{order.deliveryEstimate?`${order.shippingMethod==='pickup'&&order.pickupLocation?' · ':''}${order.shippingMethod==='pickup'?'Tayyar hone ka andaza':'Delivery ka andaza'}: ${order.deliveryEstimate}`:''}</p>}
            {/* dec29-next47: unpaid/failed par timeline nahi — 'Order mila' placed jhoot tha. Status timeline: Placed → Confirmed → Shipped → Delivered (or Cancelled) */}
            {!['awaiting_payment','failed','draft'].includes(effStatus(order))&&<><ol style={{ display: 'flex', listStyle: 'none', padding: 0, margin: '26px 0 6px' }}>
              {order.timeline.map((s, i) => {
                const done = s.state === 'done', cur = s.state === 'current', bad = s.state === 'cancelled';
                const color = bad ? '#dc2626' : done || cur ? '#16a34a' : '#cbd5e1';
                return (
                  <li key={s.status} aria-current={cur ? 'step' : undefined} style={{ flex: 1, textAlign: 'center', position: 'relative' }}>
                    {i > 0 && <span aria-hidden className={done || cur || bad ? 'sv-track-fill' : undefined} style={{ position: 'absolute', top: 13, left: '-50%', width: '100%', height: 3, borderRadius: 3, background: done || cur || bad ? color : '#e2e8f0', animationDelay: `${i * 0.18}s` }} />}
                    <span aria-hidden style={{ position: 'relative', display: 'inline-flex', width: 28, height: 28, borderRadius: '50%', alignItems: 'center', justifyContent: 'center', background: done || bad ? color : '#fff', border: `3px solid ${color}`, color: '#fff', fontSize: 14, fontWeight: 800, boxShadow: cur ? `0 0 0 5px ${color}33` : undefined }}>
                      {done ? '✓' : bad ? '✕' : ''}
                    </span>
                    <div style={{ marginTop: 8, fontSize: 13, fontWeight: cur || done || bad ? 700 : 400, color: bad ? '#991b1b' : undefined, overflowWrap: 'anywhere' }}>{order.shippingMethod==='pickup'&&s.status==='shipped'?'Pickup tayyar':order.noShip&&s.status==='shipped'?'Bhej diya':order.noShip&&(s.status as string)==='processing'?'Tayyar':order.noShip&&(s.status as string)==='ready_for_pickup'?'Tayyar':STEP_ROMAN[s.status]||s.label}</div>
                  </li>
                );
              })}
            </ol></>}
            {!dead && effStatus(order)!=='awaiting_payment' && (
              <div aria-hidden style={{ height: 6, borderRadius: 6, background: 'rgba(226,232,240,.8)', overflow: 'hidden', margin: '10px 2px 2px' }}>
                <div style={{ height: '100%', width: `${progress}%`, borderRadius: 6, background: 'linear-gradient(90deg,#4ade80,#16a34a)', transition: 'width .9s cubic-bezier(.22,1,.36,1)' }} />
              </div>
            )}

            {order.courier && !order.noShip && order.shippingMethod!=='pickup' && !dead && effStatus(order)!=='awaiting_payment' && effStatus(order)!=='delivered' ? ( // dec29-next57: delivered par purana rider-nikla box jhoot tha
              <div style={{ marginTop: 18, border: '1px solid rgba(22,163,74,.35)', background: 'rgba(220,252,231,.55)', borderRadius: 16, padding: '14px 16px' }}>
                <b>Courier: {order.courier.label}</b>
                <p style={{ margin: '6px 0 0' }}>{COURIER_ROMAN[order.courier.status] || 'Parcel courier ke paas hai'}.</p>
                {order.courier.trackingNumber && (
                  <p style={{ margin: '8px 0 0', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span>Tracking number: <b dir="ltr" style={{ overflowWrap: 'anywhere' }}>{order.courier.trackingNumber}</b></span>
                    <button type="button" aria-label="Courier tracking number copy karein"
                      onClick={async () => { try { await navigator.clipboard.writeText(order.courier!.trackingNumber); setCopiedAwb(true); setCopyFail(''); setTimeout(() => setCopiedAwb(false), 1800); } catch { setCopyFail(`Copy nahi ho saka — tracking number ${order.courier!.trackingNumber} yahin se note kar lein.`); } }}
                      style={{ border: '1px solid rgba(100,116,139,.35)', background: 'rgba(255,255,255,.8)', borderRadius: 999, padding: '2px 12px', minHeight: 52, fontSize: 12, cursor: 'pointer' }}>
                      {copiedAwb ? '✓ Copy ho gaya' : 'Copy karein'}</button>
                  </p>)}
                {order.courier.trackingUrl && (
                  <a href={order.courier.trackingUrl} target="_blank" rel="noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', minHeight: 52, fontWeight: 800, color: '#15803d' }}>
                    {order.courier.label} ki website par parcel track karein{order.courier.trackingNumber ? ' — tracking number wahan likhein' : ''} ↗</a>)}
                <p className="muted" style={{ margin: '2px 0 0', fontSize: 13 }}>Courier ki website par jo halat dikhe wahi aakhri hai — yahan store ki di hui maloomat hai.</p>
              </div>
            ) : (!dead && !order.noShip && order.shippingMethod!=='pickup' && effStatus(order) === 'shipped' && ( // dec29-next57: pickup par parcel/courier fallback jhoot tha
              <p className="muted" style={{ marginTop: 16 }}>Parcel nikal gaya hai, lekin store ne courier ka tracking number abhi yahan nahi diya. Number chahiye to store se order number <b>{order.number}</b> bata kar pooch lein.</p>
            ))}

            <h3 style={{ marginBottom: 4 }}>Cheezein</h3>
            {order.items.map((i, idx) => (
              <p key={idx} className="row between sv-track-item sv-track-in" style={{ margin: '8px 0', animationDelay: `${0.15 + idx * 0.07}s` }}>
                <span style={{minWidth:0,overflowWrap:'anywhere'}}>{i.title}{i.variant ? ` (${i.variant})` : ''} × {i.quantity}</span>
                <span>{fmt(order.currency, i.lineTotal)}</span>
              </p>
            ))}
            <hr style={{ borderColor: 'rgba(100,116,139,.25)' }} />
            {order.subtotal > 0 && <p className="row between" style={{ margin: '6px 0' }}><span>Cheezon ki qeemat (subtotal)</span><span>{fmt(order.currency, order.subtotal)}</span></p>}
            {/* dec28-next35: split tenders + extras so lines sum to total;
                legacy orders (no split fields) keep the single row. */}
            {order.promoDiscount > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Discount{order.discountCode ? ` (${order.discountCode})` : ''}</span><span>−{fmt(order.currency, order.promoDiscount)}</span></p>}
            {order.giftCardAmount > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Gift card</span><span>−{fmt(order.currency, order.giftCardAmount)}</span></p>}
            {order.discount > 0 && !order.promoDiscount && !order.giftCardAmount && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Discount{order.discountCode ? ` (${order.discountCode})` : ''}</span><span>−{fmt(order.currency, order.discount)}</span></p>}
            {order.loyaltyDiscount > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Loyalty points{order.loyaltyPointsRedeemed ? ` (${order.loyaltyPointsRedeemed})` : ''}</span><span>−{fmt(order.currency, order.loyaltyDiscount)}</span></p>}
            <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{order.noShip ? 'Download / membership — delivery nahi hai' : order.shippingMethod === 'pickup' ? 'Khud le jayein (pickup)' : 'Delivery charges'}{order.shippingRate ? ` (${order.shippingRate})` : ''}{order.shippingDiscount > 0 && <span style={{ display: 'block', fontSize: 13, color: '#65a30d', fontWeight: 600 }}>Code se delivery ke {fmt(order.currency, order.shippingDiscount)} kam ho gaye hain</span>}</span><span>{order.shipping > 0 ? fmt(order.currency, order.shipping) : 'Charges nahi lage'}</span></p>
            {order.tax > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{order.taxLabel || 'Tax'}{order.taxRate ? ` (${order.taxRate}%)` : ''}{order.taxInclusive ? ' — qeemat mein shamil hai' : ''}</span><span>{fmt(order.currency, order.tax)}</span></p>}
            {order.codFee > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>COD fee</span><span>{fmt(order.currency, order.codFee)}</span></p>}
            {order.giftWrap && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Gift wrap (tohfa bandhna)</span><span>{order.giftWrapFee > 0 ? fmt(order.currency, order.giftWrapFee) : 'Muft (free)'}</span></p>}
            {order.tip > 0 && <p className="row between" style={{ margin: '6px 0', gap: 12 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Tip (extra khushi)</span><span>{fmt(order.currency, order.tip)}</span></p>}
            <p className="row between" style={{ margin: '8px 0', gap: 12, flexWrap: 'wrap' }}><b>Kul rakam — Total ({dead&&order.paymentMethod==='cod'?'Cash on Delivery tha — ab cash nahi dena':String(order.paymentStatus||'')==='paid'?'Payment mil gayi hai — dobara na dein':order.noShip&&order.paymentMethod==='cod'?'Cash — store ko dene hain':order.shippingMethod==='pickup'&&order.paymentMethod==='cod'?'Cash on Delivery — pickup par cash':PAY_ROMAN[String(order.paymentMethod||'').toLowerCase()]||order.paymentLabel})</b> {/* dec29-next57: band/paid order par cash-dene wala label jhoot tha */}<b>{fmt(order.currency, order.total)}</b></p>
            {/* dec29-next48: refundedMinor payload mein tha, rakam kahin nahi
                dikhti thi — "kuch paisay wapas" par kitne, pata nahi chalta tha. */}
            {order.refundedMinor>0 && <p className="row between" style={{ margin: '6px 0', gap: 12, flexWrap: 'wrap', fontWeight: 600 }}><span>Paisay wapas hue (refund)</span><span>−{fmt(order.currency, minorToMajor(order.refundedMinor,order.currency))}</span></p>}
            {order.preorderBalance > 0 && !dead &&
              <p className="row between" style={{ margin: '6px 0', gap: 12, flexWrap: 'wrap', color: '#b45309', fontWeight: 600 }}><span>Pre-order ke baaki paisay (release par dene honge{order.preorderReleaseAt ? ` — ${fmtDay(order.preorderReleaseAt)}` : ''})</span><span>{fmt(order.currency, order.preorderBalance)}</span></p>}
            {/* dec29-next48: partially-refunded COD par rider-cash line gayab
                ho jati thi halanke parcel aa raha hai — due = kul − refund. */}
            {order.paymentMethod === 'cod' && !dead && (['pending','confirmed','processing','ready_for_pickup','shipped'].includes(effStatus(order)) || (effStatus(order)==='partially_refunded' && ['pending','confirmed','processing','ready_for_pickup','shipped'].includes(String(order.status||'')))) && !['paid','refunded'].includes(String(order.paymentStatus||'')) &&
              (()=>{const codDue=Math.max(0,order.total-minorToMajor(order.refundedMinor||0,order.currency));const courierSt=String(order.courier?.status||'');return courierSt==='returned'||courierSt==='cancelled' ? <p className="muted" role="status">Courier ke mutabiq parcel {courierSt==='returned'?'store ko wapas ja raha hai':'cancel ho gaya hai'} — rider ko cash na dein. Store se order number {order.number} de kar pooch lein ke order dobara bheja jayega ya cancel hoga.</p> : courierSt==='delivered' ? <p className="muted" role="status">Courier ke mutabiq parcel mil gaya hai — COD cash de diya tha to dobara na dein. Kuch baaki hai to store se order number {order.number} de kar confirm karein, baghair confirm kiye cash na dein.</p> : codDue > 0 ? <p className="muted">{order.noShip ? 'Store ko' : order.shippingMethod === 'pickup' ? 'Pickup par store ko' : 'Parcel milne par rider ko'} {fmt(order.currency, codDue)} cash dein{order.refundedMinor>0?` (kul ${fmt(order.currency, order.total)} mein se ${fmt(order.currency, minorToMajor(order.refundedMinor,order.currency))} wapas ho chuke hain)`:''} — khulay paisay ready rakhein{order.preorderBalance > 0 ? `, pre-order ke baaki ${fmt(order.currency, order.preorderBalance)} release par alag dene honge` : ', is se zyada nahi dena'}.</p> : <p className="muted">Is order par cash nahi dena — kul rakam {fmt(order.currency, order.total)} hai{order.refundedMinor>0?`, ${fmt(order.currency, minorToMajor(order.refundedMinor,order.currency))} wapas ho chuke hain`:''}{order.preorderBalance > 0 ? `, pre-order ke baaki ${fmt(order.currency, order.preorderBalance)} release par alag dene honge` : ''}.</p>})()}

            {/* dec29-next62: bank-transfer unpaid par sirf label tha — transfer
                baaki hai ya ho chuka, dono halat naam se (dobara na dein). */}
            {(order.paymentMethod==='bank_transfer'||order.paymentMethod==='bank') && !dead && effStatus(order)!=='awaiting_payment' && String(order.paymentStatus||'pending')!=='paid' /* dec29-next69: delivered bank-unpaid par due gayab tha */ && order.total>0 &&
              (()=>{const due=Math.max(0,order.total-minorToMajor(order.refundedMinor||0,order.currency));return due>0?<p className="muted" role="status">Bank transfer baaki hai to kul <b>{fmt(order.currency, due)}</b> transfer karein aur reference mein order number {order.number} likhein — account details confirmation message / store se lein. Transfer kar diya hai to dobara na karein, store confirm karega.</p>:<p className="muted" role="status">Is order par transfer nahi karna — refund ke baad baaki kuch nahi bacha.</p>})()}
            <div className="row" style={{ marginTop: 18, flexWrap: 'wrap' }}>
              <button type="button" className="btn secondary small" style={{minHeight:52}} disabled={busy} onClick={() => lookup(undefined, false, true)}>Refresh karein</button>
              <button type="button" className="btn secondary small" style={{minHeight:52}} disabled={busy} onClick={trackAnother}>Doosra order track karein</button>
              <Link className="btn secondary small" style={{minHeight:52}} href={`/s/${slug}/shop`}>Shopping jaari rakhein</Link>
            </div>
            <CustomerReturn slug={slug} number={order.number}
              email={(creds.current?.contact || form.contact).includes('@') ? (creds.current?.contact || form.contact) : ''}
              phone={(creds.current?.contact || form.contact).includes('@') ? '' : (creds.current?.contact || form.contact)}
              items={order.items} status={effStatus(order)} rawStatus={order.status} options={order.returnOptions} noShip={order.noShip} paymentMethod={order.paymentMethod} />
          </div>
        )}
      </div>
    </div>
  );
}
