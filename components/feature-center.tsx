'use client';
// Feature Center: INDEX ONLY — search, pin, Open-link. No controls,
// toggles or settings of its own; every control lives on the linked
// module page. Counting: each entry is one distinct named outcome,
// counted once (see lib/features-catalog.ts). Owner portal indexes
// 1000 = 800 seller + 200 owner; seller panel indexes its 800.
import {useEffect, useMemo, useRef, useState} from 'react';
import Link from 'next/link';
import {FEATURE_CATEGORIES, FEATURES, featureHref, staffCanOpenFeature, type FeatureAudience} from '@/lib/features-catalog';

export function FeatureCenter({audience: audienceRaw, slug: slugRaw, initialCat: initialCatRaw = 'all', initialQ: initialQRaw = '', initialFeature: initialFeatureRaw = '', initialPinned: initialPinnedRaw = '', canManage = true}:
  {audience: FeatureAudience | 'all'; slug?: string; initialCat?: string;
   initialQ?: string; initialFeature?: string; initialPinned?: string;
   /* dec31-next123: plain staff get only rows whose Open page they may
      actually open (454/800 bounced to owner/admin-only before). */
   canManage?: boolean}) {
  /* ?q=a&q=b arrives as string[] despite the type (shared/crafted
     link): q.trim crashed Features ERROR 500 (next45 probe).
     Non-text props fall back, never crash the index. */
  /* " Seller " fell through to 'all': a seller saw all 25 categories
     incl. 200 owner-only features (next50 probe). Normalise first. */
  const audNorm = typeof audienceRaw === 'string' ? audienceRaw.trim().toLowerCase() : '';
  const audience = audNorm === 'seller' || audNorm === 'owner' ? audNorm : 'all';
  const slug = typeof slugRaw === 'string' && slugRaw.trim() ? slugRaw.trim() : undefined;
  const initialCat = typeof initialCatRaw === 'string' ? initialCatRaw.trim().toLowerCase() : 'all';
  const initialQ = typeof initialQRaw === 'string' ? initialQRaw : '';
  const initialFeature = typeof initialFeatureRaw === 'string' ? initialFeatureRaw.trim().toLowerCase() : '';
  const catalogAll = FEATURES.filter(f => audience === 'all' || f.audience === audience);
  const all = canManage ? catalogAll : catalogAll.filter(staffCanOpenFeature);
  const cats = FEATURE_CATEGORIES.filter(c =>
    (audience === 'all' || c.audience === audience) &&
    (canManage || all.some(f => f.category === c.id)));
  const deepCat = FEATURES.find(f => f.id === initialFeature)?.category;
  const [cat, setCat] = useState(deepCat && cats.some(c => c.id === deepCat) ? deepCat
    : cats.some(c => c.id === initialCat) ? initialCat : 'all');
  const deep = all.find(f => f.id === initialFeature);
  const [q, setQ] = useState(deep ? '' : initialQ.slice(0, 80));
  const [highlight, setHighlight] = useState(deep?.id || '');
  /* Pinned was the one filter not in the URL: reload/share dropped
     it while cat/q/f survived (next87 probe). */
  const [pinnedOnly, setPinnedOnly] = useState(
    typeof initialPinnedRaw === 'string' && initialPinnedRaw.trim() === '1');
  /* Just-unpinned rows kept in the Pinned view: unpinning there made
     the row vanish under the finger with no way to undo a mis-tap. */
  const [kept, setKept] = useState<string[]>([]);
  const [pins, setPins] = useState<string[]>([]);
  /* Order snapshot from page load: pinning a row used to teleport it
     to the top instantly, so it vanished from under the seller's
     finger. Rows keep their place this visit; pinned-first applies
     on the next visit (and in the Pinned filter right away). */
  const [sortPins, setSortPins] = useState<string[]>([]);
  const [limit, setLimit] = useState(40);
  const searchRef = useRef<HTMLInputElement>(null);
  /* Pins were per-audience only: a seller with two stores saw
     store A's pins in store B (same browser). Key by store too;
     the old shared key is read once as a fallback so existing
     pins are not lost. */
  const pinKey = `storvia-feature-pins-${audience}${slug ? `-${slug}` : ''}${canManage ? '' : '-staff'}`;
  const legacyPinKey = `storvia-feature-pins-${audience}`;

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(
        localStorage.getItem(pinKey) ?? localStorage.getItem(legacyPinKey) ?? '[]');
      // Drop pins from older catalogues whose ids no longer exist.
      const valid = new Set(all.map(f => f.id));
      /* Dedupe: a stored list with the same id twice counted
         "★ Pinned (3)" for one pinned feature. */
      const loaded = Array.isArray(saved) ? [...new Set(saved.filter((id): id is string =>
        typeof id === 'string' && valid.has(id)))] : [];
      pinsRef.current = loaded;
      setPins(loaded); setSortPins(loaded);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinKey]);
  const pinsRef = useRef<string[]>([]);
  /* Multi-tab: a pin made in another tab never arrived here, and
     pinning here then overwrote that tab's pin from the stale list
     (next88 probe: Pinned stayed (0) after the other tab pinned).
     The storage event is the other tab telling us — adopt its list. */
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== pinKey) return;
      try {
        const saved: unknown = JSON.parse(e.newValue ?? '[]');
        const valid = new Set(all.map(f => f.id));
        const loaded = Array.isArray(saved) ? [...new Set(saved.filter((id): id is string =>
          typeof id === 'string' && valid.has(id)))] : [];
        pinsRef.current = loaded; setPins(loaded);
      } catch { /* corrupt other-tab value: keep ours */ }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinKey]);
  const [pinNote, setPinNote] = useState('');
  /* pins is state: two pin taps in the same tick (two rows, one
     double-tap sweep) both read the same stale list, so the second
     overwrote the first in state AND storage — Pinned (1) for two
     pins (next85 probe). A ref mirror is the synchronous truth. */

  const togglePin = (id: string) => {
    const cur = pinsRef.current;
    if (pinnedOnly && cur.includes(id)) setKept(k => k.includes(id) ? k : [...k, id]);
    else setKept(k => k.filter(x => x !== id));
    const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
    pinsRef.current = next;
    setPins(next);
    /* Storage full/blocked silently ate the pin: it showed ★ now and
       was gone next visit. Say it only lasts this visit. */
    try { localStorage.setItem(pinKey, JSON.stringify(next)); setPinNote(''); }
    catch { setPinNote('Pin save nahi ho saka — ye sirf is visit ke liye rahega.'); }
  };

  useEffect(() => { setLimit(40); }, [q, cat, pinnedOnly]);
  /* Human words, not catalogue words: sellers search "coupon",
     "JazzCash", "customize theme" — none of those strings exist in the
     catalogue, so search returned "No feature matches" for real
     features. Expand each word to its catalogue synonyms (any match). */
  const SYNONYMS: Record<string, string[]> = {
    coupon: ['discount'], promo: ['discount'], voucher: ['discount', 'gift'],
    shehar: ['shipping zone', 'city'], khabar: ['order notifications', 'notification'],
    charges: ['shipping rate', 'fee', 'charge', 'shipping', 'rate'], option: ['option'],
    number: ['phone', 'whatsapp', 'tracking'], account: ['account'], stock: ['stock'],
    jazzcash: ['payment'], easypaisa: ['payment'], bank: ['payment'],
    /* 'cod' as a substring matched every discount CODE row (13 rows,
       led by Create discount code) — match COD phrases, not letters. */
    cod: ['cash on delivery', 'cod fee', 'cod vs', 'for cod'], customize: ['theme'], customise: ['theme'],
    /* next99: "template" (the Shopify word) found only Edit email
       templates — theme rows never showed. */
    template: ['theme', 'template'], templates: ['theme', 'template'],
    activate: ['theme', 'live'], delivery: ['shipping', 'delivery', 'cod'],
    courier: ['shipping'], sms: ['notification', 'whatsapp'],
    bill: ['billing', 'invoice'], plan: ['billing', 'plan'],
    customer: ['customer'], buyer: ['customer'], photo: ['product image', 'gallery', 'image'],
    picture: ['image', 'media'], colour: ['color', 'colour', 'option', 'variant'],
    color: ['color', 'colour', 'option', 'variant'], shop: ['store'], website: ['store', 'domain'],
    deal: ['discount', 'offer'], inventory: ['stock', 'inventory'],
    homepage: ['homepage', 'theme'], urdu: ['language'], rtl: ['language'],
    /* next46: tasveer/photo led with variant rows through the
       Variants & Media category label. Name words only. */
    tasveer: ['product image', 'gallery', 'image'], rang: ['color', 'colour'],
    pata: ['address'], fees: ['billing plan', 'compare growth and pro', 'fee'],
    qeemat: ['price'], dukaan: ['store'],
    /* next94 numeric probe: "20 percent"/"tax percent" empty —
       percent names percentage-discount / tax rows. */
    percent: ['percentage discount', 'tax rate'], grahak: ['customer'],
    paisa: ['payment'], paisay: ['payment'], order: ['order'],
    slider: ['hero', 'slideshow'], instagram: ['social'], facebook: ['social', 'pixel'],
    tiktok: ['social', 'pixel'], barcode: ['sku', 'label'], print: ['print'], favicon: ['logo'],
    chat: ['whatsapp', 'support'], sticky: ['header', 'announcement'],
    wapis: ['return', 'refund'], wapsi: ['return', 'refund'],
    munafa: ['analytics', 'report'],
    /* kharcha (expenses) mapped to plan invoices — wrong rows, and
       no expense row exists; honest no-match beats invented lead. */
    chhupana: ['hide', 'archive', 'status'], chupana: ['hide', 'archive', 'status'],
    banda: ['staff'],
    /* next51 Roman probe empties: wapas (not just wapis), ginna,
       biranga, upar/neechay, khata, naukri, nikalna, qr, naqsha,
       message/cancel were killer words though rows exist. */
    wapas: ['return', 'refund'], ginna: ['stock', 'inventory'],
    biranga: ['colour', 'color'], upar: ['header', 'menu', 'announcement'],
    neechay: ['footer'], neeche: ['footer'], hissa: ['section', 'footer', 'header'],
    khata: ['account', 'payment', 'billing'], naukri: ['staff', 'invite'],
    nikalna: ['payout', 'payment'], qr: ['whatsapp', 'payment'],
    naqsha: ['address', 'location'],
    message: ['message', 'notification', 'whatsapp', 'email'],
    cancel: ['cancel', 'refund'], 
    muft: ['free'], daam: ['price'], gahak: ['customer'],
    video: ['video'], location: ['location', 'address'],
    address: ['address'], password: ['password'], otp: ['otp'],
    /* 'sign' matched Assign/Design rows for "login nahi ho raha". */
    login: ['login'], popup: ['popup'], wishlist: ['wishlist'],
    loyalty: ['loyalty'], points: ['loyalty', 'points'],
    /* Two-word human searches that found nothing: "change theme",
       "domain name", "track order", "header menu", "delivery
       charges", "stock khatam", "team member", "excel". */
    change: ['change', 'theme', 'edit', 'logo', 'language', 'currency'],
    name: ['name', 'domain', 'store'],
    track: ['tracking', 'track', 'order'], menu: ['menu', 'header', 'footer'],
    header: ['header', 'menu'], excel: ['csv', 'export', 'download'],
    team: ['staff', 'team'],
    khatam: ['stock', 'out-of-stock'],
    /* jan14: everyday searches that returned nothing — "hero image",
       "footer menu", "add staff", "size chart", "bulk edit",
       "related products", "printer", "swatches", "buy now",
       "guest checkout", "contact us" (stopwords below). */
    image: ['image', 'hero', 'media'],
    add: ['add', 'invite', 'create'], size: ['size', 'option', 'variant'],
    chart: ['size', 'guide'], bulk: ['bulk'], edit: ['edit', 'bulk', 'adjust'],
    related: ['related', 'cross-sell', 'upsell'], printer: ['print', 'label', 'receipt'],
    swatch: ['colour', 'color'], swatches: ['colour', 'color'],
    buy: ['buy', 'checkout', 'cart'], quick: ['quick', 'buy', 'checkout'],
    guest: ['guest', 'checkout'],
    contact: ['contact', 'support', 'whatsapp'],
    /* next2: "logo" mapped only to favicon — and no catalogue row says
       favicon, so searching logo found NOTHING while "Upload store
       logo" exists. Logo must match itself first. "pay plan" also
       found nothing (no row says pay + plan together). */
    logo: ['logo', 'favicon'],
    pay: ['billing', 'plan', 'payment'],
    /* next42: farq = difference — Compare Growth and Pro (identical
       features, price only; no invented difference). Pakistan alone
       found nothing; plan payment from Pakistan is not connected. */
    farq: ['compare growth and pro', 'compare plans'],
    /* next45: "mehnga plan konsa", "parcel kahan hai", "dukaan
       chalu karna" found nothing though the rows exist. */
    mehnga: ['compare growth and pro', 'compare plans'],
    parcel: ['track a parcel', 'tracking'],
    chalu: ['reopen the store', 'pause the store'],
    pakistan: ['ask support about paying', 'billing plan'],
    /* next47 Roman probe: naam/background/button/saman/hisaab/band
       found nothing or led wrong (variant rows for store colour). */
    background: ['background', 'colour', 'color'],
    button: ['button', 'accent', 'colour', 'color'],
    kitaab: ['report'], bikne: ['best-selling', 'fast-moving'],
    zyada: ['best-selling', 'fast-moving'],
    trial: ['trial'],
    /* next1 probe: real features behind everyday words that found
       nothing — currency converter, language switcher, vacation /
       holiday mode (Pause the store), recurring (subscriptions),
       tier pricing (wholesale / price lists), flash sale, 2FA (OTP). */
    converter: ['convert', 'currency'],
    switcher: ['language', 'currency'],
    vacation: ['pause'], holiday: ['pause'],
    recurring: ['subscription'], tier: ['wholesale', 'price list'],
    flash: ['discount', 'sale'], '2fa': ['otp'],
    /* next15 probe (~150 everyday queries measured against the
       catalogue; only mapped where the row really exists — profit,
       installment, appointment, opening hours, PayPal, warranty,
       supplier, referral/affiliate, cookie/age/quick-view/dark-mode/
       recently-viewed/bogo/duplicate stay honest no-match):
       "close store", "color options", "backup" alone, "user roles",
       "change language", "size guide", "shipping fee", "online
       payment", "star rating", "reward points", "maintenance mode"
       (mode mapped only to pause/store), "phone number", "hide
       product", "sold out", "customer groups", "rider", "shipment",
       "restock alert", "barcode scanner", "arabic", "https",
       "migrate", "ebook" (matched Rebook/Facebook by substring!),
       "pos" (47 blog-post rows by substring — POS rows only now). */
    close: ['pause', 'delete the store'],
    options: ['option'],
    backup: ['snapshot', 'export store'], restore: ['restore', 'snapshot'],
    user: ['staff', 'role'], users: ['staff', 'role'],
    guide: ['size', 'option'],
    /* 'rate' alone matched "Generate a random code" for "cod fee". */
    fee: ['fee', 'shipping rate'],
    star: ['rating', 'review'], reward: ['loyalty', 'points'],
    mode: ['mode', 'pause', 'store'],
    hide: ['visibility', 'hide', 'status'], sold: ['out-of-stock'],
    group: ['segment', 'group'], vip: ['segment', 'loyalty'],
    rider: ['courier'], shipment: ['shipping', 'courier', 'fulfil'],
    restock: ['back-in-stock', 'restock'], alert: ['alert', 'back-in-stock'],
    scanner: ['sku'], arabic: ['language'], https: ['ssl'],
    migrate: ['import'], ebook: ['digital'], download: ['download', 'digital'],
    pos: ['open pos', 'pos sales', 'products in pos', 'pos cart',
      'pos receipt', 'pos payment', 'pos day', 'pos stock', 'pos sale'],
    /* next16 probe (~170 everyday queries; advance/partial payment,
       opening hours, age/cookie/quick-view/recently-viewed/referral/
       affiliate/appointment/donation/schema stay honest no-match):
       "mrp" (the compare-at price every PK seller names), "iban" /
       "raast" (bank-transfer row), "stripe", "snapchat pixel",
       "ssl certificate", "hero banner", "slideshow", "faq page",
       "loyalty/vip program", "subscription box", "custom css/html",
       "meta description", "robots txt", "international shipping",
       "bogo", "analytics dashboard", "best selling", "barcode
       label", "wholesale pricing", "question and answer",
       "help center", "two factor authentication". */
    mrp: ['compare-at'],
    certificate: ['ssl'],
    snapchat: ['pixel'],
    iban: ['bank transfer'], raast: ['bank transfer'],
    stripe: ['card payments', 'payment provider', 'stripe'],
    banner: ['banner', 'hero'],
    slideshow: ['banner section', 'homepage section'],
    /* next62: "refund policy page" / "about page likho" empty —
       the row is Edit refund policy / Edit about page, no "page"
       in the name. Page-type rows count. */
    page: ['page', 'section', 'policy', 'about', 'faq', 'privacy', 'terms'],
    about: ['about page', 'about'],
    program: ['loyalty', 'membership', 'subscription'],
    box: ['bundle', 'subscription'],
    custom: ['custom'],
    css: ['custom section'], html: ['custom section'],
    meta: ['meta', 'seo'],
    txt: ['robots', 'sitemap'],
    international: ['market', 'shipping zone', 'country'],
    bogo: ['buy-x-get-y'],
    authentication: ['otp'],
    dashboard: ['dashboard', 'sales report'],
    best: ['best-selling', 'featured'],
    selling: ['best-selling', 'selling'],
    label: ['label', 'sku'],
    pricing: ['price', 'wholesale'],
    question: ['faq', 'question'],
    answer: ['faq', 'answer'],
    help: ['support articles', 'faq'],
    center: ['support articles', 'faq'], centre: ['support articles', 'faq'],
    /* next17 probe (~120 fresh everyday/Roman-Urdu queries; cashback,
       personalised, influencer, affiliate/referral, store timing stay
       honest no-match): "sold out badge", "low stock warning",
       "renew/keep my plan" (the cancelled-plan words), "receipt
       download", "delivery boy", "min order amount", "header logo"
       (phrase below), "bag" (= cart), "directions", "eid/ramadan
       sale", "gift wrapping", "backorder", "restock notify",
       "cart reminder", "thank you email" (you = filler below),
       "two step / login code" (phrases), "admin login",
       "access control", "sitemap xml", "quantity/volume/tiered
       pricing", "earn points", "full refund", "size exchange",
       "damaged/wrong/missing" (phrases), "late delivery". */
    badge: ['out-of-stock', 'sale'],
    warning: ['alert', 'low-stock'],
    renew: ['keep a cancelled', 'subscription'],
    keep: ['keep a cancelled', 'subscription'],
    receipt: ['invoice', 'receipt'],
    boy: ['courier'],
    min: ['minimum'],
    amount: ['amount', 'value'],
    expiry: ['expiry', 'expire'],
    icon: ['icons', 'logo', 'button'],
    bag: ['cart'],
    directions: ['address', 'location'],
    eid: ['discount', 'countdown', 'sale'],
    ramadan: ['discount', 'countdown', 'sale'],
    wrapping: ['gift wrap'],
    backorder: ['preorder', 'out-of-stock'],
    notify: ['back-in-stock', 'notify', 'alert'],
    reminder: ['abandoned', 'reminder'],
    thank: ['confirmation'],
    admin: ['staff', 'role', 'owner'],
    access: ['permission', 'role'],
    control: ['permission', 'role'],
    gdpr: ['export', 'privacy'],
    xml: ['sitemap', 'robots'],
    utm: ['analytics', 'pixel', 'conversion'],
    quantity: ['quantity', 'wholesale', 'price list', 'discount', 'bulk'],
    volume: ['wholesale', 'price list', 'discount', 'bulk'],
    tiered: ['wholesale', 'price list'],
    member: ['membership', 'member'],
    earn: ['loyalty', 'points'],
    wallet: ['wallet payments', 'store credit'],
    full: ['refund'],
    exchange: ['exchange', 'return'],
    damaged: ['damage', 'return'],
    wrong: ['return', 'exchange'],
    missing: ['return', 'support'],
    late: ['shipping', 'tracking', 'delivery'],
    delay: ['shipping', 'tracking', 'delivery'],
    band: ['pause', 'cancel subscription', 'delete the store'],
    /* 'cod' substring matched discount CODE rows for "cash lena
       hai" (next49 probe) — COD phrases only, like cod above. */
    cash: ['cash on delivery', 'cod fee', 'cod vs', 'for cod'],
    decline: ['failed', 'declined'],
    shopping: ['cart', 'checkout'],
    owner: ['owner', 'staff', 'role'],
    cookie: ['privacy', 'policy'],
    /* next18 probe (~120 fresh queries): Roman nouns/verbs and plain
       words that found nothing though the row exists — "saman/cheez
       add", "sell online / ebook sell", "employee", "category add",
       "vat" (matched Deactivate by substring!), "currency pkr",
       "renewal", "mobile number", "grahak ko call", "password
       bhool", "naam badalna", "online dukaan", "city/karachi
       delivery", "bank account", "sku generate", "barcode print".
       advance/partial payment, udhaar, qist stay honest no-match. */
    saman: ['product'], cheez: ['product'], item: ['product', 'item'],
    sell: ['sell', 'product'], bechna: ['sell', 'product'],
    employee: ['staff'], category: ['collection'],
    percentage: ['percentage', 'discount'], course: ['digital'],
    pkr: ['currency'], renewal: ['keep a cancelled', 'subscription'],
    mobile: ['phone', 'whatsapp'], call: ['whatsapp', 'phone', 'support'],
    bhool: ['forgotten', 'reset', 'password'],
    naam: ['name', 'domain', 'store'], online: ['store', 'checkout', 'online'],
    city: ['shipping zone', 'city', 'location'],
    karachi: ['shipping zone', 'delivery'], lahore: ['shipping zone', 'delivery'],
    islamabad: ['shipping zone', 'delivery'],
    country: ['country', 'market'],
    generate: ['generate', 'sku', 'code'],
    /* next19 probe (~33 fresh Roman/Urdu queries; token/advance/
       baki/udhaar/tankhwah/mehngai/khata stay honest no-match):
       "riayat/katoti" (discount), "bikri/farokht/aamdani/hisaab"
       (sales), "mulazim" (staff), "shikayat/raabta" (support),
       "radd" (cancel), "tabdeeli" (exchange), "godaam" (location),
       "maal khatam", "tasdeeq" (verification), "chutti" (pause),
       "sasti cheez", "ghar baithe order" (baithe filler below). */
    riayat: ['discount'], katoti: ['discount'],
    bikri: ['sales'], farokht: ['sales'],
    aamdani: ['sales', 'revenue', 'analytics'],
    hisaab: ['sales', 'report', 'billing', 'invoice'],
    mulazim: ['staff'], shikayat: ['support'],
    raabta: ['contact', 'support', 'whatsapp'],
    radd: ['cancel'], tabdeeli: ['exchange', 'change'],
    godaam: ['location', 'inventory'],
    maal: ['product', 'stock'],
    tasdeeq: ['verification', 'verify'],
    chutti: ['pause'], sasti: ['discount', 'sale'],
    /* next20 probe: gender/spelling variants of mapped words found
       nothing — "sasta" (sasti mapped), "dukan" (dukaan mapped),
       "mehnga" (price), "bazaar" (store), "thok" (wholesale rows
       exist), "parchoon" (retail price rows). */
    sasta: ['discount', 'sale'],
    dukan: ['store'], bazaar: ['store', 'collection'],
    thok: ['wholesale', 'price list'],
    parchoon: ['price list', 'product price'],
    /* next21 probe: fresh everyday/Roman words that found nothing
       though the row exists — "bachat" (saving), "mehngi/saste"
       (variants, like sasta), "tohfa" (gift), "azadi" (sale),
       "clearance", "english" (language rows), "dollar" (currency
       rows), "retail" (parchoon counterpart). Advance/partial
       payment, qist, udhaar, khata, supplier stay honest no-match. */
    bachat: ['discount', 'sale'], mehngi: ['price'],
    saste: ['discount', 'sale'], tohfa: ['gift'],
    azadi: ['discount', 'sale', 'countdown'],
    clearance: ['discount', 'sale'], english: ['language'],
    dollar: ['currency'], retail: ['price list', 'product price'],
    /* Harness probe: "saste kapray" still empty — kapray was only
       mapped in the editor picker, not here. */
    kapray: ['product', 'collection'],
    /* next62: halat (order status), card, policy, kapron (kapray
       variant), draft theme, delivery charge — rows exist. */
    halat: ['order status', 'track a parcel', 'tracking'],
    card: ['card payments', 'payment'],
    policy: ['policy', 'return policy', 'refund policy'],
    kapron: ['product', 'collection'],
    draft: ['theme draft', 'make a theme live', 'draft'],
    charge: ['shipping rate', 'fee', 'charge', 'free-shipping'],
    /* next29 probe (~110 fresh queries; warranty/appointment/table
       booking/restaurant/grocery/shoes/watch store stay honest
       no-match): "upgrade/downgrade plan", "publish theme",
       "newsletter signup", "stock update", "free store",
       "youtube link", "map lagana" (matched See sitemap by
       substring!), "cash register". */
    upgrade: ['billing plan', 'compare plans', 'pay subscription'],
    downgrade: ['billing plan', 'compare plans', 'pay subscription'],
    publish: ['make a theme live', 'publish'],
    signup: ['newsletter', 'subscribe'],
    update: ['adjust', 'edit', 'update'],
    free: ['free', 'trial'],
    youtube: ['social'],
    map: ['location', 'address'],
    register: ['pos'],
    /* "blog" matched all 40 Content & Blog rows through the
       category label, led by Add a page; blog-post rows only. */
    blog: ['blog post'],
    /* next31 probe (~120 fresh queries; duplicate/copy product, cost/
       margin, dark mode, opening hours, advance/partial payment stay
       honest no-match — no such rows): spelling variants and plain
       words that found nothing though the row exists. */
    hisab: ['sales', 'report', 'billing', 'invoice'],
    kapra: ['product', 'collection'],
    wazan: ['weight'], naap: ['size', 'option'],
    faida: ['sales report', 'revenue chart'],
    kamai: ['sales report', 'revenue chart'],
    rabta: ['contact', 'support', 'whatsapp'],
    daily: ['sales report', 'report date'],
    weekly: ['sales report', 'report date'],
    monthly: ['month', 'sales report'],
    yearly: ['compare plans', 'billing plan'],
    annual: ['compare plans', 'billing plan'],
    graph: ['chart'],
    unpublish: ['visibility', 'status'],
    hidden: ['visibility', 'hide'],
    exit: ['popup'],
    broadcast: ['campaign', 'newsletter'],
    feed: ['social links', 'social'],
    estimated: ['delivery estimate'],
    locator: ['location', 'address'],
    translation: ['translate'],
    multilingual: ['language', 'translate'],
    godown: ['warehouse', 'inventory location', 'stock at a location'],
    multiple: ['location'],
    google: ['seo', 'analytics', 'social', 'location'],
    carousel: ['banner section', 'homepage section'],
    marquee: ['announcement', 'banner'],
    accordion: ['faq'],
    max: ['maximum', 'minimum bulk', 'usage limit'],
    /* next32 probe (~50 fresh Roman/English queries; working/opening
       hours, appointment, table booking stay honest no-match):
       time words, rasid/madad/sawal, product-type words a seller
       types instead of "product", and "list" — which matched only
       "See customer wishlist" (list inside wishlist) for
       "customer list", and nothing for "product list". */
    hafta: ['sales report', 'report date'], haftay: ['sales report', 'report date'],
    mahina: ['month', 'sales report'], mahinay: ['month', 'sales report'],
    saal: ['sales report', 'compare plans'],
    roz: ['sales report', 'report date'], rozana: ['sales report', 'report date'],
    ginti: ['count'],
    rasid: ['invoice', 'receipt'], parchi: ['invoice', 'receipt'],
    madad: ['support', 'faq'], masla: ['support', 'faq'],
    sawal: ['faq'], jawab: ['faq', 'answer', 'reply'],
    ghari: ['product', 'collection'], joota: ['product', 'collection'],
    jootay: ['product', 'collection'], kurta: ['product', 'collection'],
    kurtay: ['product', 'collection'], chappal: ['product', 'collection'],
    sabzi: ['product', 'collection'], phal: ['product', 'collection'],
    khana: ['product', 'collection'], chai: ['product', 'collection'],
    gosht: ['product', 'collection'], doodh: ['product', 'collection'],
    abaya: ['product', 'collection'], dupatta: ['product', 'collection'],
    garmi: ['sale', 'discount', 'collection'],
    sardi: ['sale', 'discount', 'collection'],
    purana: ['history', 'order'], purani: ['history', 'compare-at'],
    list: ['price list', 'see all'],
    top: ['top products', 'best-selling', 'total spent'],
    student: ['discount'], senior: ['discount'],
    pdf: ['digital', 'download'],
    available: ['availability', 'cod'],
    /* next33 probe (~90 fresh queries; alt text, compress image,
       webp, advance/partial payment, payment screenshot, site
       down/slow stay honest no-match — no such rows): social
       networks beyond fb/ig/tiktok, PK courier names, season /
       occasion sale words, more product-type words, and plain
       words that found nothing though the row exists. */
    pinterest: ['social links', 'social'], twitter: ['social links', 'social'],
    linkedin: ['social links', 'social'],
    postex: ['courier'], tcs: ['courier'], leopards: ['courier'],
    trax: ['courier'],
    winter: ['sale', 'discount', 'collection'],
    summer: ['sale', 'discount', 'collection'],
    season: ['sale', 'discount', 'collection'],
    shadi: ['sale', 'discount', 'collection'],
    mehndi: ['sale', 'discount', 'collection'],
    barsaat: ['sale', 'discount', 'collection'],
    sardiyon: ['sale', 'discount', 'collection'],
    garmiyon: ['sale', 'discount', 'collection'],
    ladies: ['product', 'collection'], gents: ['product', 'collection'],
    makeup: ['product', 'collection'], perfume: ['product', 'collection'],
    attar: ['product', 'collection'], charger: ['product', 'collection'],
    laptop: ['product', 'collection'], fridge: ['product', 'collection'],
    pankha: ['product', 'collection'], solar: ['product', 'collection'],
    battery: ['product', 'collection'], jahez: ['product', 'collection'],
    sona: ['product', 'collection'],
    helpline: ['support phone'], complaint: ['support ticket', 'support articles'],
    galat: ['return', 'exchange'],
    trending: ['featured', 'best-selling'], viral: ['featured', 'best-selling'],
    fail: ['failed'], symbol: ['currency'],
    url: ['url', 'slug', 'domain'],
    /* next34 probe (~40 fresh queries): common typos found nothing
       though the row exists; split compounds below in normQ. */
    discout: ['discount'], discont: ['discount'], shiping: ['shipping'],
    theem: ['theme'], payement: ['payment'], invoise: ['invoice'],
    coupn: ['discount'], custmer: ['customer'], delivry: ['shipping', 'delivery'],
    prodcut: ['product'], ordar: ['order'], reciept: ['invoice', 'receipt'],
    adress: ['address'], pasword: ['password'],
    ecommerce: ['set store name', 'upload store logo', 'see store status'],
    /* next49 Roman probe: naraz/ginna/likhni/chota/footer-number
       found nothing, rate-kam/naya-order led wrong. */
    naraz: ['support ticket', 'return'],
    likhni: ['edit return policy', 'policy pages', 'page'],
    chota: ['size', 'option'], choti: ['size', 'option'],
    footer: ['footer', 'set store phone', 'set support phone'],
    /* next52 Roman probe (30 fresh queries, 13 empty): halat/waqt/
       saaf/offer/rokna/kaam found nothing though rows exist;
       dukaan ki timing stays honest no-match (no opening-hours row). */
    waqt: ['delivery estimate', 'delivery'],
    saaf: ['product image', 'gallery', 'image'],
    offer: ['discount', 'announce a sale', 'offer'],
    rokna: ['deactivate staff', 'remove a staff'],
    kaam: ['invite a staff', 'staff'],
    /* next60 Roman probe (30 fresh; 21 empty/wrong-lead): design/
       scheme/slide/patti/screen/kapron/ramzan/pohchana/tareeqa/
       khabar/likhai/site words found nothing though rows exist. */
    design: ['theme', 'pick a theme', 'make a theme live'],
    scheme: ['store colours', 'colour', 'color'],
    slide: ['banner section', 'hero section'],
    patti: ['announcement bar', 'header'],
    screen: ['preview storefront on mobile', 'mobile'],
    chhoti: ['preview storefront on mobile', 'mobile'],
    ramzan: ['discount', 'countdown', 'sale'],
    pohchana: ['shipping', 'delivery', 'free-shipping'],
    tareeqa: ['payment method', 'cash on delivery'],
    likhai: ['store fonts', 'font'],
    style: ['store fonts', 'theme'],
    site: ['preview storefront', 'storefront'],
    gayab: ['remove a homepage section', 'hide'],
    /* next63 Roman probe (30 fresh, 16 empty): paise (not just
       paisa/paisay), talash, dhoondo, mobile, naraz/jawab. */
    paise: ['payment', 'refund'], talash: ['search', 'seo'],
    dhoondo: ['search'], dhoondho: ['search'],
    dukandaar: ['store'],
    /* next93 Roman probe (36 fresh queries; zamanat/garanti warranty,
       qist/advance/udhaar, sahulat/asaani/rasai stay honest
       no-match): sajawat/sajana/shakal/look (theme rows exist),
       pasandeeda/pasand (wishlist), bharosa/sitara/tareef/raye
       (review/rating rows), toota/kharab/phata (damage/return),
       dhoka/nakli (block-a-customer row), karobar/tijarat (store),
       muddat/mohlat (trial/grace days-left), tareekh (days left),
       nuqsan/ghaata (sales report, like munafa), mehfooz
       (snapshot/backup), chunna (pick a theme), darwaze (COD at
       the door), pohanch (tracking), cheezein/cheezon (cheez
       plural — singular() only strips a trailing s). */
    sajawat: ['theme', 'pick a theme'], sajana: ['theme', 'pick a theme'],
    shakal: ['theme', 'pick a theme'], look: ['theme', 'pick a theme'],
    pasandeeda: ['wishlist'], pasand: ['wishlist'],
    bharosa: ['review', 'rating', 'testimonial'],
    sitara: ['rating', 'review'], tareef: ['review', 'testimonial'],
    raye: ['review'],
    toota: ['damage', 'return'], kharab: ['damage', 'return'],
    phata: ['damage', 'return'],
    dhoka: ['block a customer'], nakli: ['block a customer'],
    karobar: ['store'], tijarat: ['store'],
    muddat: ['trial', 'days left'], mohlat: ['grace', 'trial', 'days left'],
    tareekh: ['days left', 'trial', 'invoice'],
    nuqsan: ['sales report', 'revenue'], ghaata: ['sales report', 'revenue'],
    mehfooz: ['snapshot', 'export store'],
    chunna: ['pick a theme', 'theme'],
    darwaza: ['cash on delivery', 'shipping'],
    darwaze: ['cash on delivery', 'shipping'],
    pohanch: ['tracking', 'track a parcel', 'delivery'],
    pohnch: ['tracking', 'track a parcel', 'delivery'],
    cheezein: ['product', 'collection'], cheezon: ['product', 'collection'],
  };
  /* Plurals are how people type: "coupons", "themes", "invoices",
     "categories" matched nothing (catalogue words are singular). */
  const singular = (w: string) => w.length > 4 && w.endsWith('ies')
    ? w.slice(0, -3) + 'y'
    : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
  /* Whole phrases that are one idea: "track order" word-by-word matched
     73 rows led by "Manage preorders" / "Reorder product images"
     (order inside preorder/reorder) — the tracking rows were buried. */
  const PHRASES: Record<string, string[]> = {
    'track order': ['tracking', 'track a parcel'],
    /* kam/naya/aya are filler (STOP), so only the exact raw
       phrase can carry these meanings (next49 probe). */
    'naya order aya': ['choose order notifications', 'see all orders'],
    'rate kam karna': ['set product price', 'discount'],
    'grahak naraz hai': ['support ticket', 'reply to a support ticket'],
    'order tracking': ['tracking', 'track a parcel'],
    'track my order': ['tracking', 'track a parcel'],
    'whatsapp order': ['whatsapp'], 'order on whatsapp': ['whatsapp'],
    'delivery time': ['see delivery estimate', 'add a shipping rate', 'add a shipping zone'],
    /* "free month" is how the plan is sold everywhere on the site, but
       no catalogue row contains both words — it found nothing. The
       rows are "See trial status / See trial days left" in Billing. */
    'free month': ['trial'],
    'free trial': ['trial'],
    'pay plan': ['pay subscription', 'billing plan'],
    /* "gift card" matched 41 rows led by discount codes: every row in
       the "Discounts & Gift Cards" category matched gift+card through
       the category label alone. Phrase matches check the NAME only
       (below), so this returns the gift-card rows themselves.
       "backup store" / "two factor" found nothing at all. */
    'gift card': ['gift card'], 'gift cards': ['gift card'],
    'backup store': ['export store', 'snapshot'],
    'two factor': ['otp'], 'two-factor': ['otp'],
    /* next15: phrases that found nothing though the row exists. */
    'terms and conditions': ['terms page', 'terms checkbox'],
    'terms conditions': ['terms page', 'terms checkbox'],
    /* next31: ['search'] returned every "Search X" admin row;
       the storefront search bar is edited in the header. */
    'search bar': ['edit header'], 'top bar': ['announcement bar'],
    'mega menu': ['navigation menu', 'menu'],
    'digital download': ['digital', 'download limit', 'download grants'],
    'live chat': ['whatsapp'], 'sold out': ['out-of-stock'],
    'contact page': ['add a page', 'edit about page', 'set support'],
    'email address': ['set support email', 'set notification email',
      'edit customer email', 'set store address'],
    'bulk upload': ['import products', 'import orders', 'import customers',
      'bulk adjust'],
    'bulk discount': ['wholesale', 'price list', 'automatic discount'],
    'shopify import': ['import a theme', 'import store data', 'import products'],
    'migrate from shopify': ['import a theme', 'import store data',
      'import products'],
    'gift message': ['gift wrap'],
    /* Name-only: word-wise "online payment" matched all 48 rows in
       the Checkout & Payments category through the label alone. */
    'online payment': ['card payments', 'payment provider', 'payment method'],
    /* Seller equivalent of platform maintenance is Pause the store;
       owner index also has the real maintenance rows. */
    'maintenance mode': ['pause the store', 'maintenance'],
    /* next16: phrases that found nothing though the row exists. */
    'old price': ['compare-at price'],
    'sale price': ['product price', 'compare-at price'],
    'exchange policy': ['return policy', 'exchange'],
    'store pickup': ['pickup'],
    'weight based shipping': ['shipping by weight'],
    'same day delivery': ['shipping rate'],
    'google search': ['seo'],
    'bulk import': ['import products', 'import orders', 'import customers'],
    'import from shopify': ['import a theme', 'import store data', 'import products'],
    'deal of the day': ['announce a sale', 'countdown'],
    'otp login': ['otp'],
    'photo reviews': ['reviews', 'a product review', 'review rating'],
    'contact form': ['support email', 'whatsapp'],
    'tip jar': ['tip'],
    'coming soon': ['pause the store'],
    'buy one get one': ['buy-x-get-y'],
    'buy 1 get 1': ['buy-x-get-y'],
    'apple pay': ['wallet payments'],
    'google pay': ['wallet payments'],
    'two factor authentication': ['otp'],
    'best selling products': ['best-selling', 'top products'],
    'best selling': ['best-selling', 'top products'],
    /* next17: name-only phrases for the same probe. */
    'tax invoice': ['invoice'],
    'sales tax': ['tax', 'vat'],
    'tracking id': ['tracking'],
    'offer expiry': ['discount expiry', 'expiry'],
    'sale end date': ['countdown', 'discount expiry'],
    'top strip': ['announcement'],
    'mobile menu': ['menu', 'navigation'],
    'search icon': ['edit header'],
    'cart icon': ['edit header', 'cart'],
    'wishlist icon': ['wishlist'],
    'call button': ['whatsapp button', 'support', 'phone'],
    'checkout button': ['checkout'],
    'buy button': ['buy', 'checkout'],
    'order button': ['whatsapp button', 'checkout'],
    'black friday': ['discount', 'sale', 'countdown'],
    'delete account': ['delete the store', 'pause the store'],
    'close account': ['delete the store', 'pause the store'],
    'two step': ['otp'],
    'login code': ['otp'],
    'download data': ['export store', 'export all'],
    'terms of service': ['terms'],
    'campaign tracking': ['analytics', 'pixel', 'conversion'],
    'wholesale account': ['wholesale', 'price list'],
    'bulk pricing': ['wholesale', 'price list', 'bulk'],
    'member price': ['membership', 'price list', 'wholesale'],
    'vip price': ['membership', 'price list', 'loyalty'],
    'wallet balance': ['loyalty points balance', 'store credit'],
    'exchange product': ['exchange'],
    'size exchange': ['exchange', 'return'],
    'damaged product': ['partial refund for damage', 'return'],
    'wrong product': ['return', 'exchange'],
    'missing item': ['return', 'support'],
    'new year sale': ['discount', 'sale', 'countdown'],
    'email me when available': ['back-in-stock'],
    'notify me when available': ['back-in-stock'],
    'shipping email': ['resend order email', 'order confirmation email'],
    'delete my data': ['delete the store', 'privacy'],
    'loyalty discount': ['loyalty', 'points'],
    'card decline': ['failed payment'],
    'card declined': ['failed payment'],
    /* next18 phrases: word-wise AND killed these though the row is
       right there ("return policy page", "backup download",
       "store address change", "trial khatam", "percentage off"). */
    'return policy': ['return policy'],
    'backup download': ['export store', 'snapshot'],
    'store address': ['store address'],
    'mobile number': ['phone', 'whatsapp'],
    'expiry date': ['expiry'],
    'trial khatam': ['trial'], 'free month khatam': ['trial'],
    /* next93: word-wise AND killed these — no row says wishlist +
       product, or trial + out-of-stock (khatam). Name-only phrases. */
    'pasandeeda cheezein': ['wishlist'], 'pasandeeda cheez': ['wishlist'],
    'muddat khatam': ['trial'], 'mohlat khatam': ['trial', 'grace'],
    'percentage off': ['discount'],
    'gift card sell': ['gift card'], 'sell gift card': ['gift card'],
    'international order': ['shipping zone', 'market'],
    'bank account': ['bank account'],
    'pickup from store': ['pickup'],
    'banner offer': ['announcement', 'countdown', 'discount'],
    'top banner offer': ['announcement', 'countdown', 'discount'],
    'edit order': ['open order detail', 'change order status', 'add order note', 'cancel an order'],
    'today sales': ['sales'],
    /* 'vat' word-wise matched all 40 Markets & Taxes rows through the
       category label; name-only phrase returns the tax rows. */
    vat: ['tax'],
    'whatsapp par order': ['whatsapp'], 'phone par order': ['phone', 'whatsapp'],
    'return policy page': ['return policy'],
    'store address change': ['store address'],
    'bank account add': ['bank account'],
    'expiry date plan': ['days left', 'trial'], 
    'change country': ['store country', 'market'],
    'country change': ['store country', 'market'],
    'city change': ['location', 'shipping zone'],
    'change city': ['location', 'shipping zone'],
    /* next19: "purani qeemat" is the compare-at price, word-wise
       purani killed it. */
    'purani qeemat': ['compare-at price'],
    /* next29: word-wise AND killed these though the row exists —
       "plan change" led with currency/logo rows, "cart/checkout
       page" and "report download" and "facebook page" found
       nothing, "bulk price" nothing (wholesale rows exist). */
    'plan change': ['billing plan', 'compare plans', 'pay subscription'],
    'change plan': ['billing plan', 'compare plans', 'pay subscription'],
    'cart page': ['cart'], 'checkout page': ['checkout'],
    'report download': ['export a report', 'report'],
    'facebook page link': ['social links'],
    'bulk price': ['wholesale', 'price list'],
    'bulk price change': ['wholesale', 'price list'],
    /* next31 phrases: word-wise AND killed these though the row is
       right there. Name-only, like every phrase above. */
    'buy domain': ['connect a custom domain', 'domain'],
    'purchase domain': ['connect a custom domain', 'domain'],
    'domain price': ['connect a custom domain', 'domain'],
    'sales chart': ['revenue chart', 'sales report'],
    'cookie banner': ['privacy', 'policy'],
    'newsletter popup': ['popup', 'newsletter'],
    'gift note': ['gift wrap'],
    'bulk message': ['campaign', 'newsletter'],
    'bulk sms': ['campaign', 'newsletter'],
    'bulk email': ['campaign', 'newsletter'],
    'frequently bought': ['cross-sell', 'upsell'],
    'recommended products': ['cross-sell', 'upsell'],
    'similar products': ['cross-sell', 'upsell'],
    /* next61 Roman 30 fresh: 21 empty before (3 honest empty —
       hide-price, photo-resize, opening-hours have no seller rows).
       Raw phrase keys, like the next49 entries above. */
    'grahak ko message bhejo order ka': ['resend order email', 'order confirmation'],
    'menu mein naya page jodo': ['add page to menu'],
    'delivery ke paise alag rakho shehar ke hisab se': ['shipping zone', 'shipping rate'],
    'coupon sirf pehle order par': ['first-order'],
    'stock khatam ho to saman chhupao': ['out-of-stock', 'product status'],
    'grahak apna order khud dekhe': ['track a parcel', 'tracking'],
    'rang kala karna hai upar wala': ['set store colours', 'edit header'],
    'saman wapas karne ki policy likho': ['return policy'],
    'order cancel karna hai grahak ka': ['cancel an order'],
    'paise wapas bhejne hain grahak ko': ['refund'],
    'naya grahak aya to pata chale': ['new customers'],
    'purane grahak ko offer bhejo': ['email a customer segment', 'discount code'],
    'qeemat ke sath purani qeemat kato': ['compare-at price'],
    'free delivery kitne par rakhoon': ['free-shipping', 'free shipping'],
    'cod par extra paise lo': ['cash on delivery'],
    'mahine ki kamai dekho': ['sales report', 'revenue'],
    'sab se zyada bikne wala saman': ['best-selling', 'top products'],
    'kam bikne wali cheez hatao': ['top products', 'product status'],
    'grahak ka pata galat hai theek karo': ['customer address', 'edit customer'],
    'you may also like': ['cross-sell', 'upsell'],
    /* No product-compare row exists; word-wise it returned the
       compare-AT price row, which is a different thing entirely.
       Name-only phrase with no matching name = honest no-match. */
    'compare products': ['compare products'],
    'quantity limit': ['minimum bulk quantity', 'usage limit'],
    'vat number': ['vat / gst', 'tax'],
    'refund status': ['refund history', 'refund'],
    'points expire': ['loyalty points'],
    'skip subscription': ['customer subscriptions', 'subscription'],
    'heading font': ['store fonts'],
    'button color': ['store colours'], 'button colour': ['store colours'],
    'background color': ['store colours'],
    'background colour': ['store colours'],
    'hero video': ['video section', 'video embed'],
    'video banner': ['video section', 'video embed'],
    'google map': ['location', 'address'],
    'map embed': ['location', 'address'],
    'pehla page': ['homepage'],
    'birthday gift': ['gift card', 'gift wrap'],
    'ek ke sath ek free': ['buy-x-get-y'],
    'hisab kitab': ['sales report', 'billing'],
    'monthly plan': ['billing plan', 'compare plans', 'free-first-month'],
    'whatsapp broadcast': ['whatsapp', 'campaign'],
    'report graph': ['revenue chart', 'sales report'],
    'multiple locations': ['inventory location', 'transfer stock', 'location product'],
    /* next32 phrases: "store name" returned 101 rows led by
       storefront rows; "account band" / "video course" found
       nothing though the row exists; no booking row exists, so
       "book now" must not return courier-booking rows. */
    'customer list': ['see all customers'],
    'purana order': ['order history', 'see all orders'],
    'product list': ['search products', 'filter products'],
    'order list': ['see all orders'],
    'store name': ['set store name'],
    'account band': ['pause the store', 'delete the store'],
    'dukaan kholna': ['pause the store'], 'store kholna': ['pause the store'],
    'video course': ['digital'],
    'book now': ['book now'],
    /* next33 phrases: word-wise AND killed these, or the wrong rows
       led — "cash on delivery" was led by discount CODE rows,
       "google analytics" returned 41 report rows, "exchange rate"
       was led by reviews (rate), "jazzcash number" returned only
       "Require phone at checkout", "code nahi aya" discount codes. */
    'cash on delivery': ['cash on delivery', 'cod fee', 'cod vs', 'for cod', 'cod only'],
    'google analytics': ['google analytics'],
    'exchange rate': ['exchange rate'],
    'tax rate': ['tax rate', 'vat / gst'],
    'account number': ['bank account'],
    'raast id': ['bank transfer', 'bank account'],
    'jazzcash number': ['bank account', 'payment method'],
    'easypaisa number': ['bank account', 'payment method'],
    'mobile cover': ['product', 'collection'],
    'new arrival': ['featured'],
    'best seller': ['best-selling', 'top products'],
    'half price': ['percentage discount', 'automatic discount', 'discount code'],
    'chand raat': ['sale', 'discount', 'countdown'],
    '404 page': ['404'],
    'login masla': ['login', 'otp', 'password'],
    'password galat': ['password', 'forgotten'],
    'code nahi aya': ['otp'],
    'address galat': ['customer address', 'shipping address', 'store address'],
    'card fail': ['failed payment'], 'card failed': ['failed payment'],
    /* next34: price numbers + starter phrases. "1499"/"month price"
       found nothing; "online store/dukaan/website banana" returned
       101-135 storefront rows led by Open product on storefront. */
    '1499': ['compare growth and pro prices'],
    '3499': ['compare growth and pro prices'],
    'month price': ['compare growth and pro prices', 'billing plan'],
    'online store': ['set store name', 'upload store logo', 'see store status', 'pause the store'],
    'dukaan banana': ['set store name', 'upload store logo', 'see store status'],
    'website banana': ['set store name', 'upload store logo', 'see store status'],
    'store banana': ['set store name', 'upload store logo', 'see store status'],
    'mera store': ['set store name', 'see store status', 'pause the store'],
    /* next35 probe (~130 fresh queries; emi/installment/qist/udhaar,
       age verify, dark mode, mailchimp/klaviyo, compare/quick-view/
       recently-viewed, referral/affiliate, opening hours, appointment,
       donation, alt text, image compress, speed, profit/expenses,
       one-page/sticky/mini cart, product video/360/zoom stay honest
       no-match — no such rows): category-label words returned the
       whole 40-row category led by an unrelated row — "b2b" led by
       Make a POS sale, "tax" by Add a market, "billing plan" by
       Set store name, "email marketing"/"staff" the full category.
       Name-only phrases return the rows themselves. */
    b2b: ['wholesale', 'price list'],
    tax: ['tax'],
    staff: ['staff'],
    'billing plan': ['billing plan', 'compare plans', 'pay subscription'],
    'email marketing': ['newsletter', 'campaign'],
    /* "seo"/"checkout" alone also matched their whole category
       label (46 rows); name-only keeps the real rows first. */
    seo: ['seo'], checkout: ['checkout'],
    /* next36 probe: the same label trap for every other category
       word — "apps" 48 led by Apply discount (app inside apply),
       "markets" 81 led by Create newsletter campaign (market inside
       Marketing label), "security"/"developer"/"fulfilment"/
       "content"/"media" the whole 40-row category led by an
       unrelated row, "store settings" 101 led by Open product on
       storefront, "orders" 73 led by Manage preorders, and
       "integrations" + US "fulfillment" found NOTHING though the
       apps/shipping rows exist. Name-only phrases, like above.
       ' app'/' order'/' page' (leading space) keep apply/whatsapp,
       preorder/reorder and homepage out. */
    app: [' app', 'apps'], apps: [' app', 'apps'],
    integration: ['integration', 'browse apps', 'installed apps'],
    integrations: ['integration', 'browse apps', 'installed apps'],
    marketing: ['newsletter', 'campaign', 'popup', 'subscriber'],
    content: [' page', 'pages', 'blog post', 'rich-text'],
    page: [' page', 'pages'], pages: [' page', 'pages'],
    taxes: ['tax'], market: ['market'], markets: ['market'],
    media: ['image', 'gallery', 'media'],
    theme: ['theme'], themes: ['theme'],
    domain: ['domain'], domains: ['domain'],
    email: ['email'], return: ['return'], returns: ['return'],
    support: ['support'],
    security: ['security', 'password', 'otp', 'session'],
    developer: ['developer', 'api', 'webhook'],
    storefront: ['storefront'],
    fulfilment: ['shipping', 'courier', 'tracking', 'fulfilled'],
    fulfillment: ['shipping', 'courier', 'tracking', 'fulfilled'],
    variant: ['variant'], variants: ['variant'],
    collection: ['collection'], collections: ['collection'],
    discount: ['discount'], discounts: ['discount'],
    payment: ['payment'], payments: ['payment'],
    customer: ['customer'], customers: ['customer'],
    location: ['location'], locations: ['location'],
    inventory: ['stock', 'inventory'], shipping: ['shipping'],
    product: ['product'], products: ['product'],
    order: [' order'], orders: [' order'],
    settings: ['set store name', 'set store email', 'set store address',
      'see store status', 'see billing plan', 'set timezone'],
    'store settings': ['set store name', 'set store email',
      'set store address', 'see store status', 'see billing plan'],
    'general settings': ['set store name', 'set store email',
      'set store address', 'see store status', 'set timezone'],
    /* next41 probe: "pakistan payment" found NOTHING (pakistan is in
       no row; plan payment from Pakistan is not connected, so the
       honest rows are Ask support / Pay subscription), and
       "customize theme" returned 41 rows led by Pick a preset with
       Customize the Live theme buried. */
    'pakistan payment': ['ask support about paying', 'pay subscription', 'billing plan'],
    'plan payment': ['ask support about paying', 'pay subscription', 'billing plan'],
    'customize theme': ['customize the live theme', 'make a theme live'],
    /* next42 probe: "plan khatam" led with low-stock (khatam=stock),
       "pakistan se pay" found nothing. */
    'plan khatam': ['trial', 'billing plan', 'pay subscription'],
    'pakistan se pay': ['ask support about paying', 'billing plan'],
    /* next43 probe: Roman plan/theme words found nothing or the
       wrong rows — "muft mahina"/"bill bharna" empty, "live karna"
       led by delivery, "draft banana" by product drafts, "plan
       lena hai" by selling-plan rows, "backup wapis" empty. */
    'muft mahina': ['trial', 'free-first-month'],
    'bill bharna': ['pay subscription', 'billing plan'],
    'live karna': ['make a theme live', 'customize the live theme'],
    'draft banana': ['theme draft'],
    'plan lena': ['billing plan', 'compare plans', 'pay subscription'],
    'plan lena hai': ['billing plan', 'compare plans', 'pay subscription'],
    'backup wapis': ['restore a theme snapshot', 'snapshot'],
    /* next44 probe: "plan khareedna" led by selling-plan rows,
       "sasta plan"/"dukaan band ho jayegi" found NOTHING,
       "bill dekhna" led by order invoices, "design badalna hai"
       by campaign email, "customize karna" buried Customize.
       Sasta/mehnga: identical features, price only — compare rows,
       no invented difference. */
    'plan khareedna': ['see billing plan', 'compare plans', 'pay subscription'],
    'sasta plan': ['compare growth and pro', 'compare plans'],
    'mehnga plan': ['compare growth and pro', 'compare plans'],
    'bill dekhna': ['see billing invoices', 'download billing invoice', 'see billing plan'],
    'design badalna': ['customize the live theme', 'make a theme live', 'pick a theme'],
    'design badalna hai': ['customize the live theme', 'make a theme live', 'pick a theme'],
    'customize karna': ['customize the live theme', 'make a theme live'],
    'dukaan band ho jayegi': ['pause the store', 'trial', 'see billing plan'],
    /* next45 Roman phrases that found nothing / led wrong:
       monthly price, reopen, money deducted, PK wallet plan
       payment (not connected — support/billing, never payment
       history), trial end, mobile theme, customer SMS, late
       delivery, store name, account email. */
    'plan mahina': ['compare growth and pro', 'see billing plan'],
    'dukaan chalu': ['reopen the store', 'pause the store'],
    'store shuru': ['reopen the store', 'pause the store'],
    'paisa kat': ['see payment history', 'see billing plan'],
    'easypaisa plan': ['ask support about paying', 'see billing plan'],
    'bank plan payment': ['ask support about paying', 'see billing plan'],
    'free trial khatam': ['see trial days left', 'see trial status'],
    'mobile theme': ['preview storefront on mobile', 'customize the live theme'],
    'customer sms': ['whatsapp', 'notification'],
    'email badalna': ['set store email', 'set support email', 'set notification email'],
    'email badalna hai': ['set store email', 'set support email', 'set notification email'],
    'bill batao': ['see billing plan', 'see billing invoices'],
    /* next100 probe: filler words (kahan/se/karna/kat/gaya) are
       stripped before the kept-phrase lookup, so these everyday
       sentences fell back to word-wise AND — "bill kahan hai" led
       with order invoices, "card se payment karna" and "paisa kat
       gaya" with checkout payment methods, "draft save karo" and
       "monthly charges" found nothing. Raw phrases are checked
       before stripping, so they carry the meaning. */
    'bill kahan hai': ['see billing invoices', 'download billing invoice', 'see billing plan'],
    'bill kahan': ['see billing invoices', 'download billing invoice', 'see billing plan'],
    'mera bill': ['see billing invoices', 'see billing plan'],
    'paisa kat gaya': ['see payment history', 'see billing plan'],
    'paise kat gaye': ['see payment history', 'see billing plan'],
    'card se payment': ['pay subscription', 'see billing plan', 'ask support about paying'],
    'card se payment karna': ['pay subscription', 'see billing plan', 'ask support about paying'],
    'draft save': ['customize the live theme', 'rename a theme draft'],
    'draft save karo': ['customize the live theme', 'rename a theme draft'],
    'save draft': ['customize the live theme', 'rename a theme draft'],
    'monthly charges': ['compare growth and pro', 'see billing plan'],
    'monthly charge': ['compare growth and pro', 'see billing plan'],
    'mahinay ke charges': ['compare growth and pro', 'see billing plan'],
    'har mahina charges': ['compare growth and pro', 'see billing plan'],
    'card chalega': ['card payments', 'payment provider'],
    'dukaan delete': ['delete the store'],
    'payment ho gayi': ['see payment history', 'see billing plan'],
    /* next46 probe (30 fresh Roman queries; 9 empty, discount/
       delivery/photo wrong-lead): plan fees, font size, customer
       pata, sale timing, growth plan, bill copy, payment confirm. */
    'plan ki fees': ['compare growth and pro', 'see billing plan'],
    'mahinay ki fees': ['compare growth and pro', 'see billing plan'],
    'dukaan ki fees': ['compare growth and pro', 'see billing plan'],
    'fees kitni': ['compare growth and pro', 'see billing plan'],
    'font size': ['set store fonts'],
    'delivery charges': ['shipping rate', 'shipping zone', 'free-shipping'],
    'growth plan': ['compare growth and pro', 'see billing plan'],
    'bill copy': ['download billing invoice', 'see billing invoices'],
    'bill ki copy': ['download billing invoice', 'see billing invoices'],
    'payment confirm': ['see payment history', 'see billing plan'],
    'discount lagana': ['create discount code', 'create automatic discount'],
    'discount lagana hai': ['create discount code', 'create automatic discount'],
    'coupon banana': ['create discount code', 'create automatic discount'],
    /* "coupon khatam" found nothing (next50 probe): khatam alone
       maps to stock, so the expiry intent needs its own phrase. */
    'coupon khatam': ['discount expiry', 'expiry'],
    'discount khatam': ['discount expiry', 'expiry'],
    'voucher khatam': ['discount expiry', 'expiry'],
    'promo khatam': ['discount expiry', 'expiry'],
    /* next47: phrase-level Roman/English intents word-wise AND
       missed or led wrong. Advance-payment/udhaar stay honest
       no-match (no such row). */
    'dukaan band': ['pause the store', 'reopen the store'], 'store band': ['pause the store'],
    'facebook page': ['facebook', 'social links'],
    'search mein ana': ['set store seo'],
    'search mein aana': ['set store seo'],
    'color badalna': ['set store colours', 'colour'],
    'colour badalna': ['set store colours', 'colour'],
    'sab se zyada bikne wala': ['best-selling', 'fast-moving'],
    'zyada bikne wala': ['best-selling', 'fast-moving'],
    'hisaab kitaab': ['sales report', 'orders report'],
    'khatam honay wala saman': ['out-of-stock', 'low-stock'],
    'background rang': ['set store colours'],
    'button ka rang': ['set store colours'],
    'store ka naam': ['set store name'], 'dukaan ka naam': ['set store name'],
    'store naam': ['set store name'], 'dukaan naam': ['set store name'],
    'color badalna hai': ['set store colours'],
    'colour badalna hai': ['set store colours'],
    /* next48 probe (20 fresh Roman queries; 5 empty, phone/password
       wrong-first): hide product, refund money, add a person,
       monthly earning, sale end, store phone, forgotten password. */
    'product chhupana': ['set product status', 'hide a variant'],
    'paisay wapas': ['issue a refund', 'refund a payment'],
    'paisa wapas': ['issue a refund', 'refund a payment'],
    'dusra banda': ['invite a staff member', 'staff'],
    'dusra banda add': ['invite a staff member', 'staff'],
    'mahine ki kamai': ['sales report', 'orders report'],
    'sale khatam': ['discount expiry', 'countdown end'],
    'phone number badalna': ['set store phone'],
    'password bhool': ['reset forgotten password', 'change account password'],
    'login nahi ho raha': ['reset forgotten password', 'set login email'],
    /* next51 Roman probe (30 fresh queries; 12 empty): store name,
       customer message, cancel/refund, header/footer in plain
       words, account/staff, reopen, payout, bank, QR, map. */
    'dukaan ka naam badalna': ['set store name'],
    'grahak ko message': ['message a customer', 'notify customer'],
    'grahak message': ['message a customer', 'notify customer'],
    'order cancel': ['cancel an order'],
    'payment wapas': ['issue a refund', 'refund a payment'],
    'stock ginna': ['stock', 'inventory'],
    'rang biranga': ['set store colours', 'colour'],
    'upar wala menu': ['edit navigation menu', 'edit header'],
    'neechay wala hissa': ['edit footer'],
    'khata kholna': ['customer account', 'account'],
    'naukri wala banda': ['invite a staff member', 'staff'],
    'chutti par jana': ['pause the store'],
    'dukaan kholni': ['reopen the store', 'pause the store'],
    'dukaan kholni hai': ['reopen the store', 'pause the store'],
    'paisay nikalna': ['payout'],
    'bank khata': ['payment', 'billing plan'],
    'qr code': ['whatsapp', 'payment'],
    'naqsha lagana': ['set store address', 'address'],
    /* next52: word-wise AND empties / wrong leads — rate list,
       mahina khatam, muft plan, saman list, mobile order,
       delivery banda (led by OTP), cheez wapas. */
    'rate list': ['price list'],
    'mahina khatam': ['trial', 'billing plan'],
    'muft plan': ['trial', 'compare plans'],
    'mobile order': ['add whatsapp button', 'set whatsapp number', 'see all orders'],
    'delivery banda': ['courier', 'shipping'],
    /* next53 Roman probe (30 fresh queries; 6 empty, 5 wrong-lead):
       bill timing, add/sell a product, raise price, delivery cost,
       free-month end found nothing; plan band led by Pause, backup
       lena by Restore, invoice dekhna by order invoices, plan
       badalna by selling plans, section hatana by Add section. */
    'bill ayega': ['see billing invoices', 'see billing plan'],
    'bill kab ayega': ['see billing invoices', 'see billing plan'],
    'nayi cheez dalni': ['add a product'],
    'nayi cheez dalni hai': ['add a product'],
    'cheez dalni': ['add a product'],
    'cheez bechni': ['add a product', 'set product price'],
    'cheez bechni hai': ['add a product', 'set product price'],
    'qeemat barhani': ['set product price', 'set compare-at price'],
    'qeemat barhani hai': ['set product price', 'set compare-at price'],
    'delivery kharcha': ['shipping rate', 'shipping zone', 'free-shipping'],
    'muft mahina khatam': ['see trial days left', 'see trial status'],
    'muft mahina kab khatam': ['see trial days left', 'see trial status'],
    'plan band': ['cancel subscription', 'see billing plan'],
    backup: ['export store', 'snapshot'],
    'invoice dekhna': ['see billing invoices', 'download billing invoice'],
    'invoice dekhna hai': ['see billing invoices', 'download billing invoice'],
    'plan badalna': ['see billing plan', 'compare plans', 'pay subscription'],
    'plan badalna hai': ['see billing plan', 'compare plans', 'pay subscription'],
    'section hatana': ['remove a homepage section', 'hide a section'],
    'section hatana hai': ['remove a homepage section', 'hide a section'],
    'order bhejna': ['mark order fulfilled', 'mark parcel dispatched', 'book courier'],
    'order bhejna hai': ['mark order fulfilled', 'mark parcel dispatched', 'book courier'],
    /* next54 Roman probe (30 fresh queries; 11 empty, 4 wrong-lead):
       COD off, udhaar khata, gift pack, colour option, photo zoom,
       product video, English off, sell on Facebook/TikTok live,
       hide phone number, OTP off found nothing though rows exist;
       home delivery led by requires-shipping, late order by the
       address row, map location by shipping address, email-a-
       customer by Edit customer email. Guarantee/warranty stay
       honest no-match (no such row, next15). */
    'cash on delivery band': ['enable cash on delivery', 'cash on delivery'],
    'cash on delivery band karna': ['enable cash on delivery', 'cash on delivery'],
    udhaar: ['refund as store credit', 'see gift card ledger'],
    'udhaar khata': ['refund as store credit', 'see gift card ledger'],
    'gift pack': ['enable gift wrap', 'create a gift card'],
    'gift pack karna': ['enable gift wrap', 'create a gift card'],
    'rang option': ['add product option', 'set image for each colour'],
    'photo zoom': ['build product gallery', 'upload product image'],
    'photo zoom karna': ['build product gallery', 'upload product image'],
    'video lagana': ['edit video section', 'edit video embed'],
    'video product': ['edit video section', 'edit video embed'],
    'angrezi band': ['add a store language', 'set default language'],
    'angrezi band karna': ['add a store language', 'set default language'],
    'facebook bechna': ['add store social links', 'add meta pixel'],
    'tiktok live': ['add store social links', 'add tiktok pixel'],
    'number chupana': ['set whatsapp number', 'add whatsapp button'],
    'phone number chupana': ['set whatsapp number', 'add whatsapp button'],
    'otp band': ['log in with otp code', 'require otp for staff'],
    'otp band karna': ['log in with otp code', 'require otp for staff'],
    'ghar par delivery': ['add a shipping rate', 'enable cash on delivery'],
    'order late': ['see unfulfilled orders', 'track a parcel'],
    'map location': ['add pickup location', 'set pickup address'],
    'email grahak': ['email a customer segment', 'message a customer'],
    /* next55 Roman probe (30 fresh queries; 3 empty, 6 wrong-lead):
       pause-for-days, product missing from search, abandoned cart
       found nothing; coupon/sale/logo/photo/password/call led by
       used-on-order/final-sale/checkout-logo/variant-image/change-
       password/edit-phone instead of the row the seller wants. */
    'dukaan band kuch': ['pause the store', 'reopen the store'],
    'band kuch': ['pause the store', 'reopen the store'],
    'search product ata': ['edit product seo', 'set product status', 'search products'],
    'product ata': ['edit product seo', 'set product status'],
    'cart chhod': ['see abandoned carts', 'recover an abandoned cart'],
    'cart chhod diya customer': ['see abandoned carts', 'recover an abandoned cart'],
    'cart chhod diya customer ne': ['see abandoned carts', 'recover an abandoned cart'],
    chhod: ['see abandoned carts', 'recover an abandoned cart'],
    coupon: ['create discount code', 'create automatic discount'],
    sale: ['announce a sale', 'create automatic discount', 'create discount code'],
    logo: ['upload store logo', 'replace store logo'],
    photo: ['replace main product image', 'upload product image', 'build product gallery'],
    'call customer': ['edit customer phone', 'message a customer'],
    /* next56 Roman probe (30 fresh queries; 18 empty, 5 wrong-lead):
       wapas-aayi/daam/photo-dhundli/mobile-dukaan/khabar/delivery-
       banda/sheher/wazan/doosra-free/purana-customer/galla/bill-
       banana/google/instagram/rang/stock-khabar/nayi-cheez/ramzan/
       band-dukaan found nothing; ghar-baithe led by sort order,
       discount-dena by per-customer limit, dukaan-link by theme
       preview, eid-sale by final-sale. Udhaar/advance stays honest
       no-match (no credit/advance row exists). */
    'ghar baithe': ['see all orders', 'choose order notifications'],
    'cheez wapas': ['approve a return', 'issue a refund'],
    'wapas aayi': ['approve a return', 'issue a refund'],
    'daam zyada': ['set product price', 'create discount code'],
    'photo dhundli': ['replace main product image', 'upload product image'],
    dhundli: ['replace main product image', 'upload product image'],
    'mobile par dukaan': ['preview storefront on mobile', 'customize the live theme'],
    'order ki khabar': ['choose order notifications', 'track a parcel'],
    'khabar dena': ['choose order notifications', 'announce a new product'],
    'delivery wala banda': ['book a courier', 'add a shipping zone'],
    'sheher ke hisab': ['add a shipping zone', 'add a shipping rate'],
    'wazan ke hisab': ['add a shipping rate', 'add a shipping zone'],
    'doosra free': ['create automatic discount', 'create discount code'],
    'purana customer': ['see new vs returning customers', 'search customers'],
    galla: ['analytics', 'see all orders'],
    'bill banana': ['download order invoice pdf', 'download an invoice'],
    'dukaan ka link': ['copy store link', 'share store link'],
    'google par dukaan': ['edit product seo', 'check seo preview'],
    'instagram se order': ['whatsapp', 'share store link'],
    'size chart': ['add product option', 'add option value'],
    'rang chunna': ['add product option', 'add option value'],
    'stock khatam hone ki khabar': ['choose low-stock notifications', 'low-stock'],
    'nayi cheez aayi': ['announce a new product', 'create newsletter campaign'],
    'eid ki sale': ['announce a sale', 'create automatic discount'],
    'ramzan timings': ['edit announcement bar', 'add an announcement'],
    'band dukaan kholna': ['reopen the store', 'pause the store'],
    'discount dena hai': ['create discount code', 'create automatic discount'],
    /* Same probe, stopword-stripped keys (phrase lookup is exact):
       the long forms above never matched "cheez wapas aayi hai"
       etc. because filler words differ. */
    'cheez wapas aayi': ['approve a return', 'issue a refund'],
    'daam zyada customer bol': ['set product price', 'create discount code'],
    'photo dhundli aa rahi': ['replace main product image', 'upload product image'],
    'mobile dukaan khul rahi': ['preview storefront on mobile', 'customize the live theme'],
    'order khabar customer': ['choose order notifications', 'track a parcel'],
    'delivery banda add': ['book a courier', 'add a shipping zone'],
    'sheher hisab charges': ['add a shipping zone', 'add a shipping rate'],
    'wazan hisab delivery': ['add a shipping rate', 'add a shipping zone'],
    'ek product doosra free': ['create automatic discount', 'create discount code'],
    'purana customer pehchanna': ['see new vs returning customers', 'search customers'],
    'galla bhara': ['analytics', 'see all orders'],
    'bill customer': ['download order invoice pdf', 'download an invoice'],
    'google dukaan dikhana': ['edit product seo', 'check seo preview'],
    'instagram order': ['add social links', 'share store link'],
    'rang chunna customer': ['add product option', 'add option value'],
    'cheez aayi batana': ['announce a new product', 'create newsletter campaign'],
    'band dukaan wapas': ['reopen the store', 'pause the store'],
    'customer discount': ['create discount code', 'create automatic discount'],
    'dukaan link': ['copy store link', 'share store link'],
    'eid sale': ['announce a sale', 'create automatic discount'],
    /* next57 Roman probe (30 fresh queries; 17 empty, 1 wrong-lead):
       raseed/number-save/sale-banner/product-video/wazan-parcel/
       ghalat-size/rang-add/mobile-menu-khul/stock-cheezein/khaas-
       discount/sheher-bahar/blog-dukaan/pata-save found nothing;
       plan-bill led by Set store name. Doosri dukaan stays honest
       no-match (no second-store row in the seller catalogue). */
    'gahak raseed': ['download order invoice pdf', 'download an invoice'],
    'customer number save': ['edit customer phone', 'see all customers'],
    'sale banner': ['announce a sale', 'edit banner section'],
    'product video': ['edit video section', 'edit video embed'],
    'wazan zyada parcel': ['set shipping by weight', 'set parcel weight'],
    'wazan parcel': ['set shipping by weight', 'set parcel weight'],
    'gahak ghalat size manga': ['handle exchange request', 'approve a return'],
    'gahak ne ghalat size manga': ['handle exchange request', 'approve a return'],
    'stock kitni cheezein': ['see stock levels', 'stock'],
    'ghalat size': ['handle exchange request', 'approve a return'],
    'rang add product': ['add product option', 'add option value'],
    'mobile menu khul': ['edit navigation menu', 'edit header'],
    'stock cheezein': ['see stock', 'stock'],
    'gahak khaas discount': ['create discount code', 'create automatic discount'],
    'khaas discount': ['create discount code', 'create automatic discount'],
    'sheher bahar delivery': ['add a shipping zone', 'add a shipping rate'],
    'blog dukaan': ['publish a blog post', 'blog post'],
    'gahak pata save': ['add customer address', 'see customer addresses'],
    'plan bill': ['see billing invoices', 'see billing plan'],
    /* next58 Roman probe (30 fresh queries; 22 empty): order pohncha/
       aane walon ki ginti/daam barhana/email mil sakta/delivery
       aayega/shukriya/purana dobara/lambai chorai/naraz jawab/rang
       khatam/pasand/parchi chhapni/mehngi/safai/hifazat/sawal jawab
       found nothing. Guarantee, aadha paisa (partial payment),
       dukaan waqt (opening hours) and safai page stay honest
       no-match \u2014 no such seller rows exist. */
    'gahak order pohncha': ['track a parcel', 'share tracking link', 'see fulfilment status'],
    'cheez wapas gahak': ['approve a return', 'handle exchange request', 'see return cases'],
    'dukaan aane walon ginti': ['see sessions', 'see traffic sources'],
    'mahine kamai': ['see sales report', 'see total revenue'],
    'daam barhana cheezon': ['set product price', 'set variant price'],
    'gahak email': ['edit customer email', 'see all customers'],
    'delivery aayega': ['see delivery estimate', 'track a parcel'],
    'product aayega': ['announce a new product', 'manage preorders'],
    'gahak shukriya kehna': ['edit order confirmation email', 'email a customer segment'],
    'purana order dobara': ['see all orders', 'see customer order history'],
    'cheez lambai chorai': ['set dimension unit', 'write product description'],
    'gahak naraz jawab': ['reply to a support ticket', 'reply to a customer'],
    'product rang khatam': ['see out-of-stock items', 'set variant stock'],
    'gahak pasand rakhna': ['see customer wishlist', 'add customer note'],
    'cheez mehngi lagti gahak': ['create discount code', 'set compare-at price'],
    'product hifazat tareeqa': ['write product description'],
    'gahak sawal jawab': ['reply to a customer', 'edit faq answers'],
    /* next59 Roman probe (30 fresh; 11 empty + 5 wrong-lead):
       rang neela/banner tasveer/home products/free delivery kitne/
       cod band/order halat/whatsapp number/email khabar/plan
       qeemat/purana theme/button rang/mobile dikhegi found
       nothing; naya product/section hatana/grahak coupon/header
       logo/menu page led wrong. Name-only phrases. */
    'dukaan rang neela': ['set store colours'],
    'banner tasveer': ['edit banner section'],
    'page products dikhane': ['edit featured collection section', 'add a homepage section'],
    'header logo': ['upload store logo', 'replace store logo', 'edit header'],
    'menu page': ['add page to menu', 'edit navigation menu'],
    'free delivery kitne': ['set free-shipping threshold', 'create free-shipping discount'],
    'cod band': ['enable cash on delivery'],
    'order halat dekhni': ['change order status', 'see all orders'],
    'product dukaan': ['add a product'],
    'whatsapp number dukaan': ['set whatsapp number'],
    'email order khabar': ['choose order notifications', 'order confirmation email'],
    'plan qeemat mahine': ['see growth plan price', 'see pro plan price', 'see billing plan'],
    'purana theme wapas': ['restore a theme snapshot', 'undo a theme edit'],
    'section page': ['remove a homepage section'],
    'button rang gehra': ['set store colours'],
    'mobile dukaan dikhegi': ['preview storefront on mobile'],
    'grahak coupon': ['create discount code', 'email a customer segment'],
    /* next60 Roman probe phrases (kept-word forms): */
    'dukaan design': ['pick a theme preset', 'make a theme live'],
    'rang scheme change': ['set store colours'],
    'tasveer slide': ['edit banner section', 'edit hero section'],
    'upar patti rang': ['edit announcement bar', 'set store colours'],
    'chhoti screen menu': ['edit navigation menu', 'preview storefront on mobile'],
    'sardiyon kapron collection': ['add a collection', 'edit collection title'],
    'daam cheez': ['set product price'],
    'ramzan offer code': ['create discount code'],
    'muft pohchana': ['set free-shipping threshold', 'create free-shipping discount'],
    'cash tareeqa band': ['enable cash on delivery'],
    'parcel grahak': ['track a parcel', 'tracking'],
    'cheez bechna': ['add a product'],
    'order khabar': ['choose order notifications', 'order confirmation email'],
    'mahina plan': ['see growth plan price', 'see pro plan price', 'see billing plan'],
    'mahina muft': ['see trial status', 'see trial days left'],
    /* next98 Roman: 'mahina free' (English free, not muft) found 0. */
    'mahina free': ['see trial status', 'see trial days left'],
    /* next75b Roman 30 fresh: these 4 found nothing though rows
       exist (shipping rate / social links / tracking / pause). */
    'delivery charges lagane hain': ['add a shipping rate', 'set flat shipping rate'],
    'delivery charges lagane': ['add a shipping rate', 'set flat shipping rate'],
    'instagram se bechna hai': ['add social links', 'share store link'],
    'instagram se bechna': ['add social links', 'share store link'],
    'customer ko order track karwana hai': ['share tracking link with customer', 'see tracking status'],
    'order track karwana': ['share tracking link with customer', 'see tracking status'],
    'chuttiyon me shop band karni hai': ['pause the store'],
    'chuttiyon me shop band': ['pause the store'],
    'free mahina': ['see trial status', 'see trial days left'],
    'design': ['pick a theme preset', 'make a theme live', 'preview a theme'],
    'design wapas': ['restore a theme snapshot', 'undo a theme edit'],
    'hissa gayab': ['remove a homepage section'],
    'likhai style': ['set store fonts'],
    'button rang': ['set store colours'],
    'phone site': ['preview storefront on mobile'],
    'grahak riayat': ['create discount code'],
    'plan raseed': ['see billing invoices', 'download billing invoice'],
    /* next63 Roman probe phrases (kept-word forms + raw where
       filler carries the meaning). */
    'grahak naraz jawab': ['reply to a support ticket', 'see support tickets'],
    'dukandaar hisaab': ['sales report', 'see billing plan'],
    'rang gehra': ['set store colours'],
    'neechay number': ['edit footer', 'set whatsapp number'],
    'menu cheez': ['add page to menu', 'edit navigation menu'],
    'talash dukaan': ['seo', 'search products'],
    'phone dukaan': ['preview storefront on mobile'],
    'theme purana': ['pick a theme preset', 'make a theme live'],
    'nayi dukaan kholni hai': ['set store name', 'pick a theme preset'],
    'order ruk gaya hai': ['change order status', 'see all orders', 'track a parcel'],
    /* next64 Roman probe (30 fresh; 14 empty + wrong leads saman-
       list/purana-grahak-discount/email-khabar/google-dukaan/
       saman-wapas). Mahine ka kharcha stays honest no-match —
       no expense row exists. Kept-word forms. */
    'saman list': ['export products to csv', 'search products'],
    'grahak shukriya kehna': ['order confirmation email', 'email a customer segment'],
    'saman mehnga': ['set product price', 'create discount code'],
    'order galat chala': ['handle exchange request', 'open a return case', 'change order status'],
    'paise aaye': ['see total revenue', 'see sales report'],
    'likhai choti': ['set store fonts'],
    'upar tasveer': ['edit hero section', 'edit banner section'],
    'neechay pata': ['edit footer', 'set store address'],
    'sale board': ['announce a sale', 'edit announcement bar'],
    'grahak discount': ['create discount code', 'see new vs returning customers'],
    'saman wapas aaya': ['open a return case', 'approve a return'],
    'bill galat bana': ['download order invoice pdf', 'see billing invoices'],
    'dukaan google': ['set store seo title', 'set store seo description'],
    'email khabar': ['choose order notifications', 'create newsletter campaign'],
    'grahakon list': ['export customers to csv', 'see all customers'],
    'saman qeemat chupao': ['set product status', 'hide a variant'],
    'delivery charges khatam': ['set free-shipping threshold', 'create free-shipping discount', 'add a shipping rate'],
    'order jaldi': ['see unfulfilled orders', 'mark order fulfilled'],
    'rang kala': ['set store colours'],
    'tasveerain zyada': ['build product gallery', 'upload product image'],
    /* next65 Roman probe (30 fresh; 11 empty + mobile-dukaan wrong
       lead). Kept-word forms; chalao/aaye/jani/ne filler below. */
    'grahak paisay wapas': ['issue a refund', 'refund a payment'],
    'dukaan pehchan': ['replace store logo', 'set store name'],
    'facebook dukaan': ['add social links', 'add facebook domain verification'],
    'google naam': ['set store seo title', 'check seo preview'],
    'saman list whatsapp': ['export products to csv'],
    'tax bill': ['add a tax rate', 'include tax in prices'],
    'grahak pehchan': ['see customer total spent', 'see all customers'],
    'saman ghum': ['adjust stock quantity'],
    'dukaan doosri jagah': ['set store address', 'edit location address'],
    'order cancel grahak': ['cancel an order'],
    'coupon band': ['deactivate a discount', 'delete a discount'],
    'mobile dukaan': ['preview storefront on mobile'],
    /* next66 Roman probe (30 fresh; 21 empty + photo-naam/ginti/
       naraz wrong leads). Timing/tankhwah stay honest no-match —
       no opening-hours/salary row exists. Kept-word forms;
       bolo/rakho/maro/alag/sirf/pehlay/bhi/add filler below. */
    'grahak whatsapp bill': ['download order invoice pdf', 'set whatsapp number'],
    'saman qeemat chupani': ['set product status', 'hide a variant'],
    'delivery ladka': ['invite a staff', 'see staff list'],
    'cash hisaab': ['enable cash on delivery', 'see total collected'],
    'saman upar': ['mark product featured', 'edit featured collection section'],
    'grahak shukriya order': ['order confirmation email', 'email a customer segment'],
    'saman video': ['edit video section', 'edit video embed'],
    'qeemat line sale': ['set compare-at price'],
    'order pohnch': ['mark parcel delivered', 'track a parcel'],
    'dukaan logo gol': ['replace store logo', 'set store colours'],
    'menu khana': ['add a product', 'add page to menu'],
    'bill delivery': ['add a shipping rate', 'download order invoice pdf'],
    'dukaan doosray shehar': ['add inventory location', 'edit location address'],
    'coupon pehlay order': ['set first-order discount', 'offer first-order incentive'],
    'saman ginti': ['see low-stock items', 'adjust stock quantity'],
    'photo dhundli saaf': ['upload product image', 'build product gallery'],
    'dukaan rang gehra': ['set store colours'],
    'neechay whatsapp number': ['edit footer', 'set whatsapp number'],
    'sale board upar': ['announce a sale', 'edit announcement bar'],
    'mahine bikri': ['see sales report', 'see total revenue'],
    'photo naam': ['upload product image', 'set homepage meta image'],
    /* next67 Roman probe (30 fresh; 16 empty + qeemat-sale/label
       wrong leads). Mahine-kharcha, photo-logo (watermark) and
       doosri-dukaan (supplier) stay honest no-match — no such
       rows. Kept-word forms; hi/mangwana/dhundna/nikalni/dafa/
       dikhani/jagah filler below. */
    'qeemat sale': ['set compare-at price', 'create discount code', 'set product price'],
    'rang kapray': ['add product option', 'add option value', 'set image for each colour'],
    'delivery kharcha free': ['set free-shipping threshold', 'create free-shipping discount'],
    'order raseed': ['download order invoice pdf', 'print order invoice'],
    'dukaan notice': ['edit announcement bar', 'add an announcement'],
    'saman wapas': ['open a return case', 'approve a return'],
    'saman wapas grahak': ['open a return case', 'approve a return'],
    'grahak number': ['edit customer phone', 'see all customers'],
    'saman list excel': ['export products to csv', 'search products'],
    'grahak discount pehli': ['set first-order discount', 'offer first-order incentive'],
    'saman label': ['add product tags', 'set product sku'],
    'dukaan band order': ['pause the store'],
    'qeemat dollar': ['change store currency', 'price in local currency', 'auto-convert currency'],
    'saman video photo': ['upload product image', 'build product gallery'],
    'order gift note': ['enable gift wrap', 'add order note', 'set checkout note'],
    'grahak order khabar': ['choose order notifications', 'order confirmation email'],
    /* next68 Roman probe (30 fresh; 18 empty + staff/tax/coupon/
       delivery-late wrong leads). Expiry-date, dukaan timing,
       warranty, order do-hisso (split shipment), logo/tasveer
       size stay honest no-match — no such rows. Kept-word forms. */
    'saman qeemat chhupani grahak': ['set product status', 'hide a variant'],
    'grahak wapsi paisa': ['issue a refund', 'refund to original payment'],
    'staff dukaan': ['invite a staff member', 'see staff list', 'deactivate staff access'],
    'order tax': ['add a tax rate', 'include tax in prices'],
    'grahak shikayat dekhni': ['see support tickets', 'reply to a support ticket'],
    'grahak coupon eid': ['create discount code', 'create automatic discount'],
    'saman bundle bechna': ['manage product bundles', 'add bundle item'],
    'saman bundle bana bechna': ['manage product bundles', 'add bundle item'],
    'order delivery late': ['see unfulfilled orders', 'track a parcel'],
    'website urdu likhni': ['add a store language', 'set default language'],
    'grahak account band': ['block a customer', 'deactivate staff access'],
    'delivery late': ['see unfulfilled orders', 'track a parcel'],
    'saman ginti ginni godam': ['see stock levels', 'search inventory'],
    'grahak points dene khareed': ['add loyalty points', 'see loyalty points balance'],
    'qeemat har mulk rakhni': ['price in local currency', 'change store currency'],
    'saman video page': ['edit video section', 'edit video embed'],
    'dukaan sale report dekhni': ['see sales report', 'see total revenue'],
    'order grahak dobara pehchanna': ['see new vs returning customers', 'search customers'],
    'website naam rakhna': ['connect a custom domain', 'set store name'],
    'grahak sms order': ['choose order notifications', 'set whatsapp number'],
    /* next69 Roman probe (30 fresh; 20 empty). Supplier (doosri
       dukaan), dukaan timing, warranty, 360 view stay honest
       no-match — no such seller rows. Kept-word forms. */
    'saman qeemat sale': ['set compare-at price', 'create discount code', 'set product price'],
    'order saman wapas': ['open a return case', 'approve a return'],
    'dukaan naam board': ['set store name'],
    'order cancel grahak kaha': ['cancel an order'],
    'qeemat delivery shamil': ['set free-shipping threshold', 'add a shipping rate'],
    'grahak tohfa khareed': ['send gift card to customer', 'enable gift wrap', 'create a gift card'],
    'website kahani likhni': ['edit about page'],
    'grahak pasand rakhni': ['see customer wishlist', 'add customer note'],
    'grahak doosri cheez tajweez': ['set cross-sell products'],
    'qeemat dollar bahir': ['price in local currency', 'change store currency'],
    'dukaan mahana kamai dekhni': ['see sales report', 'see total revenue'],
    'grahak dobara order karay pehchan': ['see new vs returning customers', 'search customers'],
    'saman sale sticker': ['set compare-at price', 'announce a sale'],
    'website google upar ani': ['set store seo title', 'check seo preview'],
    'grahak email sale': ['create newsletter campaign', 'email a customer segment'],
    'saman lambai chorai likhni': ['set dimension unit', 'write product description'],
    'dukaan band rakhni eid': ['pause the store'],
    /* next70 Roman probe (30 fresh; 25 empty). Safed background,
       warranty, website speed, aadhi adaigi (partial payment)
       and munafa (margin) stay honest no-match — no such seller
       rows. Kept-word forms; likhni/rakhna/doosri/jaisa/para/
       apne/dekhne filler below. */
    'order grahak pata galat': ['see customer addresses', 'add customer address'],
    'grahak order khabar whatsapp': ['set whatsapp number', 'choose order notifications'],
    'website dukaan tasveerain': ['build product gallery', 'edit gallery section'],
    'saman khatam website': ['set product status'],
    'coupon grahakon': ['set first-order discount', 'offer first-order incentive'],
    'delivery kharcha wazan': ['add a shipping rate', 'set flat shipping rate'],
    'order bill email grahak': ['download order invoice pdf', 'edit order confirmation email'],
    'saman qism rang': ['add product option', 'add option value'],
    'grahak shikayat jawab': ['reply to a support ticket', 'see support tickets'],
    'website rang logo': ['set store colours', 'replace store logo'],
    'order wapas shart': ['edit return policy'],
    'grahak dobara khareed discount': ['add loyalty points', 'turn on loyalty'],
    'dukaan bandish notice': ['pause the store', 'edit announcement bar'],
    'saman godam': ['see stock levels', 'search inventory'],
    'website blog': ['write a blog post', 'publish a blog post'],
    'grahak account lazmi': ['make account optional at checkout'],
    'delivery shehar': ['add a shipping zone', 'edit shipping zone countries'],
    'dukaan staff order': ['change staff permissions', 'assign role to staff'],
    'grahak eid mubarak': ['create newsletter campaign', 'email a customer segment'],
    /* next71 Roman probe (30 fresh; 17 empty + wrong leads).
       Dukaan waqt (opening hours), warranty, aadhi adaigi
       (partial payment) and website speed stay honest
       no-match — no such seller rows. Kept-word forms;
       doosra/theek/bana/reh/aaya/dene filler below. */
    'saman rang': ['add option value', 'add product option'],
    'delivery ladka order': ['track a parcel', 'see shipped orders'],
    'grahak phone number order galat': ['edit customer phone'],
    'coupon qeemat': ['create discount code', 'search discount codes'],
    'saman wapas paisay': ['issue a refund', 'notify customer of refund'],
    'order parchi grahak': ['download order invoice pdf'],
    'dukaan naam website': ['set store name'],
    'grahak khaas offer': ['add loyalty points', 'email a customer segment'],
    'sale khatam board': ['edit countdown section', 'announce a sale'],
    'website mobile': ['preview storefront on mobile'],
    'saman stock': ['see low-stock items', 'see stock levels'],
    'grahak shukriya message': ['email a customer segment', 'create newsletter campaign'],
    'parcel late grahak naraz': ['reply to a support ticket', 'track a parcel'],
    'website blog page': ['write a blog post', 'publish a blog post'],
    'grahak account order': ['make account optional at checkout'],
    'delivery karachi': ['add a shipping zone', 'edit shipping zone countries'],
    'staff order page': ['change staff permissions', 'assign role to staff'],
    'eid grahakon mubarak': ['create newsletter campaign', 'email a customer segment'],
    'dukaan shehar': ['add inventory location', 'edit location address'],
    /* next72 Roman probe (30 fresh; 25 empty + 1 wrong lead).
       Staff tankhwah (payroll), aadha paisa (partial payment)
       and guarantee/warranty stay honest no-match — no such
       seller rows. Kept-word forms; chalani/kaat/chala/milana
       filler below. */
    'saman tasveer ulta seedha': ['replace main product image', 'upload product image'],
    'grahak eid mubarak card': ['create newsletter campaign', 'email a customer segment', 'create a gift card'],
    'dukaan pata google': ['set store address', 'check seo preview', 'edit product seo'],
    'order paisa wapas bank': ['issue a refund', 'notify customer of refund'],
    'saman size chart page': ['add product option', 'add option value'],
    'website rang gulabi': ['set store colours'],
    'saman khatam page': ['set product status', 'see out-of-stock items'],
    'delivery kharcha muft baray order': ['create free-shipping discount', 'free-shipping progress bar'],
    'grahak dobara khareedne discount': ['add loyalty points', 'create discount code'],
    'dukaan band notice': ['pause the store', 'edit announcement bar'],
    'order packing parchi print': ['print packing slip'],
    'website whatsapp number': ['set whatsapp number', 'add whatsapp button'],
    'saman qeemat': ['set compare-at price', 'set product price'],
    'mahine hisaab kitab': ['see sales report', 'see total revenue'],
    'dukaan logo header': ['upload store logo', 'replace store logo', 'edit header'],
    'saman dukaan': ['transfer stock between locations', 'add inventory location'],
    'website urdu grahakon': ['add a store language', 'set default language', 'translate storefront text'],
    'order ghalat saman': ['handle exchange request', 'approve a return'],
    'saman list dost': ['export products to csv', 'search products'],
    'dukaan sale poster': ['announce a sale', 'edit banner section', 'edit countdown section'],
    'grahak shukriya card parcel': ['enable gift wrap', 'edit order confirmation email'],
    'stock gin godam': ['see stock levels', 'search inventory', 'set warehouse stock'],
    /* next73 Roman probe (30 fresh; 28 empty + banner wrong lead).
       Expiry date, dukaan timing, barcode, customer password
       reset and order-dobara stay honest no-match — no such
       seller rows. Kept-word forms. */
    'saman qeemat tax': ['include tax in prices', 'see prices with tax'],
    'dukaan naam raseed': ['set invoice details', 'download order invoice pdf'],
    'saman muft delivery tag': ['free-shipping progress bar', 'create free-shipping discount'],
    'grahak salgrah discount': ['create discount code', 'create automatic discount'],
    'website chat button grahak': ['add whatsapp button', 'set whatsapp number'],
    'order wazan delivery charges': ['set parcel weight', 'add a shipping rate'],
    'grahak mobile number order': ['edit customer phone', 'see all customers'],
    'grahak parcel late khabar': ['choose order notifications', 'track a parcel'],
    'website footer address': ['edit footer', 'set store address'],
    'order cancel paisay wapas': ['cancel an order', 'issue a refund'],
    'saman stock khatam email': ['see low-stock items', 'choose order notifications'],
    'grahak pasand list': ['see customer wishlist', 'add customer note'],
    'dukaan card payment': ['enable card payments', 'add a payment method'],
    'saman video thumbnail': ['edit video section', 'upload product image'],
    'grahak shukriya email order': ['edit order confirmation email', 'email a customer segment'],
    'website search saman': ['search products'],
    'order list tareekh hisaab': ['see all orders', 'search orders'],
    'dukaan banner eid': ['edit banner section', 'edit announcement bar'],
    'saman sale qeemat': ['set compare-at price', 'set product price'],
    'grahak points discount': ['redeem loyalty points', 'add loyalty points'],
    'website urdu english': ['add a store language', 'set default language'],
    'order packing label print': ['print packing slip'],
    'saman godam dukaan stock': ['transfer stock between locations', 'see stock levels'],
    'grahak shikayat ticket band': ['close a support ticket', 'see support tickets'],
    /* next74 Roman probe (30 fresh; 26 empty). Website raftaar
       (speed) and tasveer zoom stay honest no-match — no such
       seller rows. Kept-word forms. */
    'grahak order raseed whatsapp': ['download order invoice pdf', 'print order invoice'],
    'saman qeemat delivery shamil': ['set free-shipping threshold', 'create free-shipping discount'],
    'grahak gift wrap option': ['enable gift wrap'],
    'order muft saman offer': ['create buy-x-get-y offer', 'create free-shipping discount'],
    'grahak dobara khareedne points': ['add loyalty points', 'redeem loyalty points'],
    'dukaan mulazim order ijazat': ['change staff permissions', 'set staff role'],
    'saman khatam khabar milni': ['set low-stock alert', 'see low-stock items'],
    'grahak pata order': ['see shipping address on order', 'see customer addresses'],
    'website angrezi saath urdu': ['add a store language', 'set default language'],
    'order wapsi form': ['open a return case', 'set return shipping'],
    'grahak eid mubarak message': ['send a campaign', 'create a newsletter campaign'],
    'dukaan band chhuttiyon order rokna': ['pause the store'],
    'saman list excel saath dalni': ['import products from csv', 'import products'],
    'grahak shikayat email jawab': ['reply to a support ticket', 'see support tickets'],
    'website rang pasand': ['set store colours'],
    'order label printer': ['print shipping label', 'print packing slip'],
    'saman godam stock': ['transfer stock between locations', 'see stock levels'],
    'grahak parcel pohanchne khabar': ['mark parcel delivered', 'share tracking link with customer'],
    'dukaan mahinay sale report': ['see month-to-date sales', 'see sales by day'],
    'grahak naam order ghalat': ['edit customer name'],
    'order cancel stock wapas': ['record returned stock', 'restock returned item', 'cancel an order'],
    'saman delivery karachi': ['edit shipping zone countries', 'add a shipping rate'],
    'grahak khud discount code': ['create discount code', 'set discount code name'],
    'dukaan hamari kahani page': ['edit about page'],
    /* next75 Roman probe (30 fresh; 29 empty). Website talaash
       dabba (storefront search box), tasveer par naam (alt text)
       and naya nishan (badge) stay honest no-match — no such
       seller rows. Kept-word forms. */
    'grahak order tasdeeq message': ['edit order confirmation email', 'set order confirmation message'],
    'dukaan naam saath sheher naam': ['set store name', 'set store address'],
    'grahak muft wapsi sahulat': ['set return shipping', 'edit return policy'],
    'order saman muft': ['create buy-x-get-y offer'],
    'grahak saal girrah discount': ['create discount code', 'send a campaign'],
    'mulazim qeematein badalne ijazat': ['change staff permissions', 'set staff role'],
    'saman khatam grahak email': ['set low-stock alert', 'see low-stock items'],
    'grahak mobile number order lazmi': ['require phone at checkout'],
    'website urdu zuban': ['set default language', 'add a store language'],
    'order wapsi paisay wapas': ['issue a refund', 'refund a payment'],
    'grahak ramzan mubarak': ['send a campaign', 'create a newsletter campaign'],
    'dukaan chhuttiyon banner': ['edit announcement bar', 'pause the store'],
    'saman qeematein excel': ['import products from csv', 'import products'],
    'grahak shikayat jawab whatsapp': ['add whatsapp button', 'set whatsapp number', 'reply to a support ticket'],
    'website peeche rang kala': ['set store colours'],
    'order parcel label': ['print shipping label', 'print labels in bulk'],
    'saman aik godam': ['transfer stock between locations'],
    'grahak parcel milne tasdeeq': ['mark parcel delivered', 'share tracking link with customer'],
    'dukaan haftay sale': ['see sales by day', 'see sales report'],
    'jooton saman size chart': ['add product option'],
    'grahak pata ghalat': ['see customer addresses', 'add customer address'],
    'website page tasveerein': ['edit gallery section', 'build product gallery'],
    'order radd paisay wapas': ['cancel an order', 'issue a refund'],
    'saman delivery lahore': ['add a shipping zone', 'edit shipping zone countries'],
    'grahak khaas discount code': ['create discount code', 'set discount code name'],
    'dukaan baaray safha': ['edit about page'],
    /* next76 Roman probe (30 fresh; 24 empty). Dukaan munafa
       (margin) stays honest no-match — no such seller row.
       Kept-word forms. */
    'grahak order bhejne khabar': ['choose order notifications', 'see shipped orders'],
    'dukaan pata website neeche': ['edit footer', 'set store address'],
    'grahak order discount': ['set first-order discount', 'offer first-order incentive'],
    'saman tasveer karke': ['build product gallery', 'upload product image'],
    'order bill grahak': ['download order invoice pdf'],
    'saman khatam grahak': ['set low-stock alert', 'see low-stock items'],
    'grahak pasand cheezein': ['see customer wishlist', 'add customer note'],
    'dukaan mulazim order': ['change staff permissions', 'set staff role'],
    'grahak parcel harkat': ['track a parcel', 'share tracking link'],
    'order tohfa note': ['enable gift wrap', 'add order note'],
    'saman wapsi ginne': ['set return window days', 'edit return policy'],
    'dukaan sale waqt khatam': ['edit countdown section', 'set countdown end date'],
    'saman qeematein phone': ['set product price', 'bulk'],
    'grahak order radd': ['cancel an order'],
    'website angrezi urdu': ['add a store language', 'set default language'],
    'saman saath muft cheez': ['create buy-x-get-y offer'],
    'grahak dobara khareedne dilani': ['win back inactive customers', 'add loyalty points'],
    'jooton rang chunne option': ['add product option', 'add option value'],
    'grahak pata mehfooz': ['see customer addresses', 'add customer address'],
    'website safhay sale': ['announce a sale', 'edit banner section'],
    'order adaigi cash': ['enable cash on delivery'],
    'saman karachi': ['add a shipping zone', 'edit shipping zone countries'],
    'grahak khaas qeemat code': ['create discount code', 'set discount code name'],
    'dukaan baaray tasveerein': ['edit about page', 'edit gallery section'],
    /* next77 Roman 30 fresh: 26 empty before — band elan, raseed
       email, shikayat, late maafi, khep, janam discount, kahani,
       hidayat, points, pata ghalat, video safhay, ladkiyon, cash
       wapas, waqt, dollar, order tayyar, khatam lekin order,
       doosri dukaan, delivery muft, parcel poochna, sale eid.
       Honest empty stays: talaash dabba (search box), expiry
       tareekh, tasveer safed background, tankhwah, udhaar. */
    'dukaan band elan': ['edit announcement bar', 'pause the store'],
    'grahak order raseed email': ['download order invoice', 'email a customer'],
    'grahak shikayat sunni': ['reply to a support ticket', 'reply to support ticket'],
    'order late maafi': ['email a customer', 'choose order notifications'],
    'saman khep aayi': ['announce a new product', 'add a product'],
    'grahak janam discount': ['create discount code', 'set first-order discount'],
    'dukaan kahani': ['edit about page', 'edit store description'],
    'saman saath hidayat': ['write product description', 'add order note'],
    'grahak points khareedari': ['add loyalty points', 'turn on loyalty'],
    'order pata ghalat': ['see shipping address', 'add customer address'],
    'website video safhay': ['edit video section', 'edit video embed'],
    'saman ladkiyon': ['add a collection', 'assign product to a collection'],
    'grahak cash wapas': ['issue a refund', 'refund a payment'],
    'dukaan waqt subah nau raat das': ['edit footer', 'set store address'],
    'saman qeemat dollar': ['change store currency', 'price in local currency'],
    'grahak order tayyar': ['mark order fulfilled', 'choose order notifications'],
    'saman khatam lekin order': ['manage preorders', 'set product status'],
    'grahak dukaan saman': ['set cross-sell products', 'set upsell products'],
    'order delivery fees muft khareed': ['set free-shipping threshold', 'create free-shipping discount'],
    'grahak parcel poochna': ['share tracking link', 'track a parcel'],
    'dukaan sale eid': ['announce a sale', 'edit countdown section'],
    /* next78 Roman 30 fresh: 20 empty before — number band, qeemat
       saath, parcel gum, ghalat size, tohfa, purani khareed,
       message whatsapp, adhoora order, mulazim access, review
       jawab, sheher bechna, pata save, rating, sale tareekh,
       discount email, rang dikhane, cart chor. Honest empty
       stays: munafa (margin), warranty, website tez/slow — no
       such seller row. Kept-word forms. */
    'grahak number band order kya karoon': ['edit customer phone', 'message a customer'],
    'saman qeemat zyada saath': ['set product price', 'bulk'],
    'order parcel gum': ['track a parcel', 'share tracking link'],
    'grahak ghalat size manga liya': ['handle exchange request', 'approve a return'],
    'grahak tohfa order saath': ['enable gift wrap', 'create a gift card'],
    'grahak khareed': ['see customer order history', 'search customers'],
    'grahak message whatsapp': ['add whatsapp button', 'set whatsapp number'],
    'order adhoora payment': ['recover abandoned checkout', 'see abandoned carts'],
    'dukaan mulazim access': ['invite a staff member', 'change staff permissions'],
    'grahak review diya jawab': ['reply to a review', 'reply to a product review'],
    'saman sheher bechna': ['add a shipping zone', 'restrict shipping countries'],
    'grahak pata save agli baar': ['add customer address', 'see customer addresses'],
    'dukaan rating': ['approve a review', 'feature a review'],
    'saman sale tareekh khatam': ['see expired discounts', 'edit countdown section'],
    'grahak discount code email': ['create discount code', 'email a customer segment'],
    'saman rang dikhane': ['add product option', 'set image for each colour'],
    'grahak cart saman chor diya': ['see abandoned carts', 'recover an abandoned cart'],
    /* next79 Roman 30 fresh: 21 empty + 1 wrong lead before —
       dhundli tasveer, band waqt, jaldi delivery, purana order
       dobara, phone har jagah, packing tasveer, zyada paisay,
       muft delivery, bill print, neeche pata, raat band, naye
       saman khabar, sirf cash, mahina hisaab, saman kam nikla,
       rang neela, account banaya, doosre sheher din, offer
       banner, confirm sms, wapas stock, aglay chhoot. Opening
       hours has no row — announcement/pause are the honest
       doors. Kept-word forms. */
    'saman tasveer dhundli saaf': ['replace main product image', 'upload product image'],
    'dukaan band waqt': ['edit announcement bar', 'pause the store'],
    'order jaldi delivery paisay lagane': ['add a shipping rate', 'set flat shipping rate'],
    'grahak order dobara': ['see customer order history', 'see all orders'],
    'dukaan phone number har': ['edit footer', 'set whatsapp number'],
    'order packing tasveer': ['print packing slip'],
    'grahak zyada paisay bhej diye wapas': ['issue a refund', 'notify customer of refund'],
    'saman muft delivery': ['set free-shipping threshold', 'create free-shipping discount'],
    'dukaan dukaan saman bechna': ['add a product'],
    'order bill print dukaan': ['download order invoice pdf', 'print packing slip'],
    'website neeche pata': ['edit footer', 'set store address'],
    'order raat band subah': ['pause the store', 'edit announcement bar'],
    'grahak naye saman khabar': ['announce a new product', 'create newsletter campaign'],
    'saman cash bechna card': ['enable cash on delivery'],
    'dukaan kamai hisaab mahina wise': ['see sales report', 'see total revenue'],
    'order saman nikla poora': ['see unfulfilled orders', 'mark order fulfilled'],
    'website rang neela': ['set store colours'],
    'grahak account banaya': ['search customers', 'see all customers'],
    'saman delivery doosre sheher': ['add a shipping zone', 'see delivery estimate'],
    'dukaan offer banner upar': ['announce a sale', 'edit banner section', 'edit announcement bar'],
    'order confirm grahak sms': ['choose order notifications', 'edit order confirmation email'],
    'saman wapas stock': ['see stock levels', 'approve a return'],
    'grahak aglay order chhoot': ['create discount code', 'add loyalty points'],
    /* next80 Roman 30 fresh: 16 empty before — qeemat zyada,
       grahak block, discount bhejna, delivery sheher, sale tag,
       sawal jawab, dukaan band chuttiyon, receipt, categories,
       cod band, kamai download, order tayyar batana, banner
       tasveer, weight delivery, whatsapp number. Warranty,
       expiry, website slow stay honest no-match — no such
       seller rows. Kept-word forms. */
    'saman qeemat zyada': ['set product price'],
    'order grahak block': ['block a customer', 'search customers'],
    'grahak discount code': ['create discount code', 'email a customer segment'],
    'delivery charges sheher hisab': ['add a shipping zone', 'add a shipping rate'],
    'saman sale tag': ['mark final sale', 'set compare-at price', 'announce a sale'],
    'grahak sawal jawab website': ['add faq question', 'edit faq answers', 'edit faq section'],
    'dukaan band chuttiyon': ['pause the store', 'edit announcement bar'],
    'order receipt grahak': ['download order invoice pdf', 'print order invoice'],
    'saman categories bantna': ['add a collection', 'assign product to a collection'],
    'cash delivery band': ['enable cash on delivery'],
    'dukaan kamai report download': ['export a report', 'download sales csv', 'see sales report'],
    'order tayyar grahak': ['mark order fulfilled', 'choose order notifications'],
    'website banner tasveer': ['edit banner section', 'edit banner text'],
    'product weight delivery': ['set product weight', 'set parcel weight'],
    'dukaan whatsapp number': ['set whatsapp number', 'add whatsapp button'],
    'grahak purana address': ['see customer addresses', 'see customer order history'],
    /* next81 Roman 30 fresh: 25 empty before — shukriya khat,
       muft delivery kab, tasveer gol, khulne waqt, packing naam,
       inaam number, pehla page khali, aadhi raqam, ilaqa,
       ghalat pata, munafa, video awaz, urdu likhai, tohfa card,
       wazan gram, jaldi fees, shakha, pasand nizam, dhoondhne
       dabba, bahir paisay, wapas nuqsan, qistoon, bill printer,
       rang option, mobile dheere, number chhupana. Kept-word
       forms; munafa/qistoon/shakha point at the honest closest
       rows (report / payment methods / locations). */
    'grahak shukriya khat': ['email a customer', 'edit order confirmation email'],
    'order muft delivery': ['set free-shipping threshold', 'create free-shipping discount'],
    'saman tasveer gol': ['set image aspect ratio', 'replace main product image'],
    'dukaan khulne band waqt': ['edit announcement bar', 'pause the store'],
    'saman packing naam': ['print packing slip', 'edit store name'],
    'khareed inaam number': ['add loyalty points', 'turn on loyalty'],
    'website page khali lag': ['edit hero section', 'add a section'],
    'order raqam aadhi mili': ['see payment status', 'record a payment'],
    'saman ilaqay bechna': ['add a shipping zone', 'restrict shipping countries'],
    'grahak ghalat pata likh diya': ['see shipping address', 'add customer address'],
    'dukaan munafa mahine hisaab': ['see sales report', 'see total revenue'],
    'product video awaz band': ['edit video section', 'edit video embed'],
    'website urdu likhai': ['add a store language', 'set default language'],
    'grahak tohfa card': ['create a gift card', 'enable gift wrap'],
    'saman wazan gram': ['set product weight', 'set parcel weight'],
    'order jaldi bhejne fees': ['add a shipping rate', 'set flat shipping rate'],
    'dukaan shakha': ['add pickup location', 'add inventory location'],
    'grahak pasand rakhne nizam': ['see customer wishlist', 'add customer note'],
    'website cheez dhoondhne dabba': ['edit header', 'see search terms'],
    'saman qeemat bahir paiso': ['change store currency', 'auto-convert currency'],
    'order wapas nuqsan kis': ['approve a return', 'issue a refund'],
    'grahak qistoon saman': ['add a payment method', 'see payment method on order'],
    'dukaan bill printer': ['download order invoice pdf', 'print packing slip'],
    'product rang chunne option': ['add product option', 'add option value'],
    'website dheere khulti mobile': ['replace main product image', 'edit hero section'],
    'grahak mobile number chhupana': ['edit customer phone', 'search customers'],
    /* next82 Roman 30 fresh: 27 empty before — kapray hisa, size
       chart, rang/shade/khushbu chunna, wazan/kilo/darjan, rozana
       doodh, auqat, tohfa packing, cake naam, lekhak, umar,
       mithaas, sardi/garmi sale, chadar/parde size. Guarantee,
       try-on, table/kamra booking, gaari kiraya, marammat stay
       honest no-match (no such seller rows). */
    'bachon ke kapray alag hisay mein dikhana': ['add a collection', 'assign product to a collection'],
    'joton ka size chart lagana': ['add product option', 'add option value'],
    'mobile cover ke rang chunna': ['add product option', 'set image for each colour'],
    'makeup ka shade chunna hai': ['add product option', 'add a variant'],
    'perfume ki khushbu chunna': ['add product option', 'add a variant'],
    'masalay ki packing par wazan': ['set product weight', 'set variant weight'],
    'sabzi taza hai ye batana': ['write product description', 'edit announcement bar'],
    'gosht kilo ke hisab se bechna': ['set product weight', 'price variants differently'],
    'doodh rozana bhejna hai': ['manage product subscriptions', 'set subscription interval'],
    'mirchi ki miqdar chunna': ['add product option', 'add a variant'],
    'eid ki offer ka banner': ['show discount on storefront banner', 'announce a sale'],
    'ramzan mein dukaan ke auqat': ['edit announcement bar', 'pause the store'],
    'shaadi ke tohfay ki packing': ['enable gift wrap', 'create a gift card'],
    'salgirah ke cake par naam likhna': ['set checkout note', 'add order note'],
    'kitabon par lekhak ka naam': ['set product vendor', 'write product description'],
    'khilonay umar ke hisab se': ['add a collection', 'add product tags'],
    'chai patti aadha kilo': ['add a variant', 'set variant weight'],
    'anda darjan ke hisab se': ['manage product bundles', 'add a variant'],
    'mithaas kam ya zyada': ['add product option', 'add a variant'],
    'sardi ke kapray pehle dikhana': ['add a collection', 'mark product featured'],
    'garmi ki sale kab shuru hogi': ['announce a sale', 'mark final sale'],
    'dawai ki dukaan raat ko khuli hai': ['edit announcement bar', 'pause the store'],
    'bistar ki chadar ka size': ['add product option', 'add option value'],
    'parde ki lambai napna': ['add product option', 'write product description'],
    /* next83 Roman 30 fresh: 9 empty before — order-cancel paisay,
       delivery banda, shehar/wazan charges, wafadar/points,
       naqshay pata, logo upar, size chunna, hisab kitab. */
    'order cancel paisay': ['cancel an order', 'issue a refund'],
    'delivery banda assign': ['invite a staff', 'assign role to staff'],
    'shehar hisab delivery charges': ['add a shipping zone', 'add a shipping rate'],
    'wazan hisab charges': ['set shipping by weight', 'set product weight'],
    'wafadar grahak inaam': ['turn on loyalty', 'add loyalty points'],
    'points jama': ['add loyalty points', 'see loyalty points balance'],
    'naqshay dukaan pata': ['set store address', 'edit location address'],
    'logo upar': ['replace store logo', 'edit header'],
    'size chunna customer': ['add product option', 'add option value'],
    'hisab kitab mahinay': ['see sales report', 'see total revenue'],
    /* next84 Roman 30 fresh: 17 empty before — returned parcel,
       size exchange, buy-2-get-1, abandoned cart/checkout, new/
       repeat customer, birthday offer, phone in header, review
       stars, care text, bank/advance payment, order limits,
       guest/account checkout. */
    'wapas parcel': ['see returned parcels', 'mark return received'],
    'galat size': ['handle exchange request', 'see exchange items'],
    'do cheezein lo teesri muft': ['create buy-x-get-y offer'],
    'cart chor customer': ['recover an abandoned cart', 'see abandoned carts'],
    'adhura order pura karwana': ['recover abandoned checkout', 'edit abandoned-cart email'],
    'grahak pehchanna': ['offer first-order incentive', 'see new vs returning customers'],
    'purana grahak dobara bulana': ['see repeat customers', 'email a customer segment'],
    'janam din offer': ['email a customer segment', 'create discount code'],
    'phone number upar': ['edit header', 'add whatsapp button'],
    'reviews stars': ['see review rating average', 'moderate product reviews'],
    'kapray dekh bhaal': ['write product description', 'edit faq section'],
    'bank transfer details': ['set bank account details', 'enable bank transfer'],
    'advance payment': ['enable bank transfer', 'add a payment method'],
    'order had': ['set minimum order value', 'limit discount per customer'],
    'aik customer le sakta': ['limit discount per customer', 'set minimum order value'],
    'mehman checkout band': ['make account optional at checkout'],
    'account lazmi': ['make account optional at checkout', 'see customer account status'],
    'janam din par offer bhejna': ['email a customer segment', 'create discount code'],
    'reviews stars dikhane hain': ['see review rating average', 'moderate product reviews'],
    'kapray ki dekh bhaal likhni': ['write product description', 'edit faq section'],
    'aik customer kitna le sakta': ['limit discount per customer', 'set minimum order value'],
    /* next85 Roman probe: 12 of 30 fresh queries empty though the
       rows exist — killer words button/galat/hatao/timing/chota/
       chhupani/had/bechna/kharid/purane/dalne/likhwana/sheher. */
    'order cancel button': ['cancel an order', 'see cancelled orders'],
    'galat number order': ['edit customer phone', 'require phone at checkout'],
    'bikne hatao': ['see slow-moving products'],
    'timing page': ['edit about page'],
    'logo chota': ['upload store logo', 'replace store logo', 'set checkout logo'],
    'star rating chhupani': ['hide a review', 'see review rating average'],
    'coupon had': ['limit discount per customer', 'see discount usage count'],
    'gift card bechna': ['create a gift card', 'send gift card to customer'],
    'points kharid': ['add loyalty points', 'see loyalty points balance'],
    'purane customer offer': ['see repeat customers', 'email a customer segment'],
    'cart cheez dalne popup': ['add popup offer'],
    'checkout note likhwana': ['add order note', 'add delivery note', 'add checkout field'],
    'delivery charges sheher': ['add a shipping zone', 'add a shipping rate'],
    /* next86 Roman probe (30 fresh; 19 empty + preorder wrong-lead
       before). Kept-word forms; naye/poochna/batani/aik/dalni/
       hisab/badle/har/doosre added to STOP below. */
    'grahak paisay wapis bhejne': ['issue a refund', 'notify customer of refund'],
    'maal godam': ['transfer stock between locations', 'see stock transfers'],
    'samaan ginna godam': ['count stock', 'see stock levels'],
    'kharidari inaam': ['add loyalty points', 'turn on loyalty'],
    'link page': ['add url redirect', 'redirect a renamed page'],
    'email grahakon': ['send a campaign', 'create a newsletter campaign'],
    'company udhaar bechna': ['add a b2b company', 'assign price list to company'],
    'staff kaam ijazat': ['change staff permissions', 'set staff role'],
    'order adhoora chor grahak': ['recover abandoned checkout', 'see abandoned carts'],
    'checkout extra sawal': ['add checkout field'],
    'pickup': ['add pickup location', 'offer local pickup'],
    'courier book parcel': ['book a courier', 'book courier for dispatch'],
    'wazan zyada delivery mehngi': ['set shipping by weight', 'add a shipping rate'],
    'mulk bechna': ['add a market', 'edit shipping zone countries'],
    'zuban dukaan': ['set default language', 'add a store language'],
    'sikka dollar': ['change store currency', 'price in local currency'],
    'tasveerein': ['build product gallery', 'add media to gallery'],
    'size qeemat': ['set variant price'],
    'rang tasveer': ['set image for each colour', 'set variant image'],
    'khatam maal order': ['manage preorders'],
    'mahine order': ['manage product subscriptions', 'set subscription interval'],
    /* next87 Roman probe (30 fresh; 13 empty + instagram/second-
       store wrong-lead before). Staff salary has no row — honest
       no-match stays; a second store has no seller row either, so
       support is the honest pointer, not storefront rows. */
    'maal wapis': ['open a return case', 'mark return received'],
    'qeemat discount coupon': ['create discount code', 'create automatic discount'],
    /* next88 Urdu: قیمت پر رعایت (qeemat discount) was the one empty. */
    'qeemat discount': ['create discount code', 'create automatic discount'],
    'facebook dukaan page': ['add social links', 'add facebook domain verification'],
    'whatsapp order khabar': ['choose order notifications', 'add whatsapp button'],
    'grahak birthday discount': ['create discount code', 'email a customer segment'],
    'purane grahak wapis': ['win back inactive customers', 'see repeat customers'],
    'sale timer': ['edit countdown timer', 'set countdown end date'],
    'muft delivery had': ['set free-shipping threshold', 'create free-shipping discount'],
    'shehar delivery charges': ['add a shipping zone', 'add a shipping rate'],
    'ghalat address parcel': ['see shipping address on order', 'add customer address'],
    'dukaan timing': ['edit about page', 'set store address'],
    /* No seller row for a second store: sentinel = honest
       no-match, not storefront rows (dukaan substring luck). */
    'doosri dukaan': ['\u0000no-match'],
    'dukaan doosri': ['set store address', 'edit location address'],
    'doosri qism': ['add product option', 'add option value'],
  };
  /* Punctuation is how people type on phones: "discount?", "theme,"
     and "e-mail" / "check-out" all matched nothing. Normalise known
     compounds, strip punctuation, drop filler words ("about us",
     "how do i add…") — a filler word must not hide a real feature. */
  /* Urdu-script search (next88 probe: 30/30 empty): a seller on an
     Urdu keyboard typed ڈسکاؤنٹ/دکان/قیمت and every word was
     stripped as non-Latin, so real features read as missing.
     Transliterate common Urdu words to the Roman forms the
     synonyms/phrases above already know; Urdu digits too.
     Arabic-script variants (ي ك ة) fold to Urdu letters first. */
  const URDU_PHRASES: Record<string, string> = {
    'پاس ورڈ': 'password', 'واٹس ایپ': 'whatsapp', 'ای میل': 'email',
    'جاز کیش': 'jazzcash', 'ایزی پیسہ': 'easypaisa', 'فیس بک': 'facebook',
    'ٹک ٹاک': 'tiktok', 'ڈاؤن لوڈ': 'download', 'اپ لوڈ': 'upload',
    'چیک آؤٹ': 'checkout', 'کیش آن ڈیلیوری': 'cod', 'آن لائن': 'online',
    'نیوز لیٹر': 'newsletter', 'پس منظر': 'background', 'لاگ ان': 'login',
    'ان سبسکرائب': 'unsubscribe', 'کیو آر': 'qr', 'پی ڈی ایف': 'pdf',
  };
  const URDU_WORDS: Record<string, string> = {
    'ڈسکاؤنٹ': 'discount', 'رعایت': 'discount', 'کوپن': 'coupon',
    'دکان': 'dukaan', 'لوگو': 'logo', 'قیمت': 'qeemat', 'قیمتیں': 'qeemat',
    'تصویر': 'tasveer', 'تصاویر': 'tasveerein', 'رنگ': 'rang',
    'گاہک': 'grahak', 'گاہکوں': 'grahak', 'ادائیگی': 'payment',
    'بینک': 'bank', 'اکاؤنٹ': 'account', 'ترسیل': 'delivery',
    'چارجز': 'charges', 'آرڈر': 'order', 'واپسی': 'wapsi', 'واپس': 'wapis',
    'تھیم': 'theme', 'بل': 'bill', 'منصوبہ': 'plan', 'اسٹاک': 'stock',
    'پیغام': 'message', 'مفت': 'muft', 'پتہ': 'pata', 'وزن': 'wazan',
    'شہر': 'shehar', 'ملازم': 'staff', 'رپورٹ': 'report', 'کمائی': 'kamai',
    'ڈومین': 'domain', 'ویڈیو': 'video', 'کیش': 'cash', 'ڈیلیوری': 'delivery',
    'سیل': 'sale', 'ٹائمر': 'timer', 'تحفہ': 'gift', 'کارڈ': 'card',
    'جائزہ': 'review', 'تلاش': 'search', 'بار': 'bar', 'صفحہ': 'page',
    'مینو': 'menu', 'ہیڈر': 'header', 'فوٹر': 'footer', 'بینر': 'banner',
    'سلائیڈر': 'slider', 'سائز': 'size', 'چارٹ': 'chart', 'بارکوڈ': 'barcode',
    'پرنٹ': 'print', 'رسید': 'raseed', 'انوائس': 'invoice', 'ٹیکس': 'tax',
    'منافع': 'munafa', 'گودام': 'godam', 'کمپنی': 'company', 'ادھار': 'udhaar',
    'اجازت': 'ijazat', 'شکایت': 'shikayat', 'مدد': 'madad', 'زبان': 'zuban',
    'کرنسی': 'currency', 'ڈالر': 'dollar', 'مہینہ': 'mahina', 'چھٹی': 'chhutti',
    'بند': 'band', 'نام': 'naam', 'نمبر': 'number', 'موبائل': 'mobile',
    'فون': 'phone', 'لنک': 'link', 'آفر': 'offer', 'پیشکش': 'offer',
    'کوڈ': 'code', 'فیس': 'fees', 'خرچہ': 'kharcha', 'تنخواہ': 'tankhwah',
    'سامان': 'samaan', 'مال': 'maal', 'پروڈکٹ': 'product', 'چیز': 'cheez',
    'کپڑے': 'kapray', 'اطلاع': 'notification', 'خبر': 'khabar',
    'صارف': 'user', 'مالک': 'owner', 'عملہ': 'staff', 'کردار': 'role',
    'مقام': 'location', 'جگہ': 'jagah', 'گھر': 'ghar', 'نقشہ': 'naqsha',
    'اسکین': 'scan', 'لیبل': 'label', 'پیکنگ': 'packing', 'پارسل': 'parcel',
    'کوریئر': 'courier', 'آپشن': 'option', 'رابطہ': 'contact',
    'سوال': 'sawal', 'جواب': 'jawab', 'پالیسی': 'policy', 'شرائط': 'terms',
    'رازداری': 'privacy', 'گارنٹی': 'warranty', 'سپورٹ': 'support',
    'بلاگ': 'blog', 'مہم': 'campaign', 'اشتہار': 'ad', 'پکسل': 'pixel',
    'انسٹاگرام': 'instagram', 'یوٹیوب': 'youtube', 'گوگل': 'google',
    'سوشل': 'social', 'گیلری': 'gallery', 'میڈیا': 'media', 'فونٹ': 'font',
    'ڈیزائن': 'design', 'بٹن': 'button', 'عنوان': 'title', 'تفصیل': 'description',
    'زمرہ': 'category', 'قسم': 'qism', 'کلیکشن': 'collection',
    'برانڈ': 'brand', 'ٹیگ': 'tag', 'فلٹر': 'filter', 'ٹوکری': 'cart',
    'کارٹ': 'cart', 'شاپنگ': 'shopping', 'وفاداری': 'loyalty',
    'پوائنٹس': 'points', 'انعام': 'inaam', 'ممبر': 'member',
    'سبسکرپشن': 'subscription', 'آزمائش': 'trial', 'منسوخ': 'cancel',
    'پیسہ': 'paisa', 'پیسے': 'paisay', 'رقم': 'paisa', 'خریداری': 'kharidari',
    'فروخت': 'sale', 'بیچنا': 'bechna', 'ختم': 'khatam', 'شروع': 'shuru',
    'وقت': 'waqt', 'ٹائمنگ': 'timing', 'دن': 'din', 'ہفتہ': 'hafta',
    'سال': 'saal', 'آج': 'aaj', 'کل': 'kal', 'پہلا': 'pehla',
    'دوسرا': 'doosra', 'دوسری': 'doosri', 'نیا': 'naya', 'نئی': 'nayi',
    'پرانا': 'purana', 'بڑا': 'bara', 'بڑی': 'bari', 'زیادہ': 'zyada',
    'کم': 'kam', 'اپنی': 'apni', 'میری': 'meri', 'میرا': 'mera',
    'چاہیے': 'chahiye', 'نہیں': 'nahi', 'کیسے': 'kaise', 'کتنا': 'kitna',
    'کتنے': 'kitne', 'کب': 'kab', 'کہاں': 'kahan', 'کونسا': 'konsa',
    'ہے': 'hai', 'ہیں': 'hain', 'کا': 'ka', 'کی': 'ki', 'کے': 'ke',
    'میں': 'mein', 'پر': 'par', 'سے': 'se', 'کو': 'ko', 'اور': 'aur',
    'بنانا': 'banana', 'بدلنا': 'badalna', 'لگانا': 'lagana',
    'دیکھنا': 'dekhna', 'کرنا': 'karna', 'بھیجنا': 'bhejna',
    'شامل': 'shamil', 'چننے': 'chunne', 'لکھنا': 'likhna',
    'فائل': 'file', 'ایکسل': 'excel', 'ویب': 'website', 'سائٹ': 'site',
  };
  const urduToRoman = (raw: string) => {
    /* ZWNJ/ZWJ/ZWSP (next89 probe): Urdu keyboards join words with
       ZWNJ instead of a space (ڈسکاؤنٹ‌کوپن) — the joined token
       matched no word and search came back empty. They are word
       breaks here. NFKC folds fullwidth Latin (ｄｉｓｃｏｕｎｔ). */
    let t = raw.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, ' ')
      .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ہ')
      .replace(/[\u064b-\u0652\u0640]/g, '')
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
    for (const [u, r] of Object.entries(URDU_PHRASES)) t = t.split(u).join(' ' + r + ' ');
    return t.split(/\s+/).map(w => URDU_WORDS[w] || w).join(' ');
  };
  const normQ = urduToRoman(q.trim()).toLowerCase()
    .replace(/e-?mail/g, 'email').replace(/check-?out/g, 'checkout')
    .replace(/sign-?up/g, 'signup')
    /* Split compounds are how people type them: "jazz cash",
       "easy paisa", "you tube", "insta gram", "linked in" and
       "snap chat" all found nothing (whats/tik/face worked only
       by substring luck). Join before word-splitting. */
    /* next94: "1,499" split into 1+499 and missed the 1499 phrase. */
    .replace(/(\d),(?=\d)/g, '$1').replace(/%/g, ' percent ')
    .replace(/jazz\s+cash/g, 'jazzcash').replace(/easy\s+paisa/g, 'easypaisa')
    .replace(/whats\s+app/g, 'whatsapp').replace(/tik\s+tok/g, 'tiktok')
    .replace(/face\s+book/g, 'facebook').replace(/you\s+tube/g, 'youtube')
    .replace(/insta\s+gram/g, 'instagram').replace(/linked\s+in/g, 'linkedin')
    .replace(/snap\s+chat/g, 'snapchat').replace(/e[\s-]commerce/g, 'ecommerce')
    .replace(/[^a-z0-9\s-]/g, ' ');
  const phraseKey = normQ.replace(/\s+/g, ' ').trim();
  /* 'and/from/with/your/all' too: "question and answer", "import
     from shopify" and "all products" each had a filler killer word. */
  const STOP = new Set(['us', 'my', 'the', 'a', 'an', 'to', 'for', 'me',
    'how', 'do', 'i', 'can', 'now', 'please', 'on', 'in', 'of',
    'and', 'from', 'with', 'your', 'all', 'as', 'you',
    /* Roman-Urdu filler verbs/particles: "logo lagana", "photo
       dalna", "store band karna", "order dekhna", "theme badalna",
       "customer ka number", "return kaise", "charges kitne",
       "stock khatam ho gaya" all found nothing — the verb was the
       killer word, the feature word was right there. */
    'karna', 'lagana', 'dalna', 'dekhna', 'badalna', 'hatana',
    'ka', 'ki', 'ke', 'hai', 'kaise', 'kitne', 'kitna', 'ho',
    'gaya', 'milega',
    /* next18: more Roman filler killer words — "whatsapp par order",
       "delivery wala", "discount dena", "sale lagani", "parcel
       bhejna", "naya order", "ghar delivery", "website banana",
       "grahak ko call", "price kam", "stock check", "size select",
       "free shipping over". */
    'par', 'wala', 'wali', 'dena', 'lagani', 'bhejna', 'naya', 'nayi',
    'aya', 'aaya', 'ghar', 'banana', 'ko', 'over', 'kam', 'select',
    'check', 'give',
    /* next19: "ghar baithe order" — baithe was the killer word. */
    'baithe',
    /* next29 Roman filler killer words: "apni dukaan", "blog
       likhna", "backup lena", "pos chalana", "domain khareedna"
       (connect-domain rows are the honest closest). */
    'apni', 'apna', 'likhna', 'lena', 'chalana', 'khareedna',
    /* next31 Roman postpositions/time words were killer words:
       "card se payment", "search mein product", "header mein logo",
       "refund kab milega", "aaj/kal ki bikri", "bachon ke kapray"
       (audience qualifiers have no rows of their own), "one click
       checkout". */
    'se', 'mein', 'kab', 'liye', 'aaj', 'kal', 'bachon', 'aurton',
    'mardon', 'sath', 'one', 'click',
    /* next32 filler killers: "free delivery above 2000" (above,
       like over), "password yaad nahi / login nahi ho raha",
       "madad chahiye", "dukaan kholna" (verb, like karna). */
    'above', 'nahi', 'yaad', 'raha', 'chahiye', 'kholna', 'mera', 'meri', 'lagi', 'laga',
    /* next33: "free home delivery" — home was the killer word
       (homepage one-word still matches itself). */
    'home',
    /* next35: "seo settings" / "checkout settings" / "theme
       settings" found nothing though the rows exist — settings is
       where sellers think the control lives, not a feature word. */
    'settings', 'setting',
    /* next43: imperative Roman verbs were killer words — "theme
       badlo", "rang badlo", "font badlo", "theme lagao",
       "invoice bhejo" all found nothing. */
    'badlo', 'lagao', 'bhejo', 'bharna',
    /* next45 filler killers: "theme dikhao", "bill batao",
       "payment ho gayi", "card chalega", "dukaan delete karni",
       "trial kitne din", "hafte ki report", "parcel kahan",
       "mehnga plan konsa", "trial kab khatam hoga". */
    'dikhao', 'batao', 'gayi', 'hoga', 'hogi', 'chalega', 'chalegi',
    'karni', 'karne', 'din', 'hafte', 'hafta', 'kahan', 'konsa', 'konsi',
    /* next46 filler killers: "font size bara", "sale kab lagegi",
       "growth plan kaisa hai", "tasveer lagani hai". */
    'bara', 'bari', 'lagegi', 'lagega', 'kaisa', 'kaisi', 'lagani',
    'hui', 'hua',
    /* next47 filler verbs: "qeemat badalni", "tasveer hatani",
       "facebook page jorna" — the verb was the killer word. */
    'badalni', 'badalnaa', 'hatani', 'jorna', 'jodna', 'ana', 'aana', 'dusra', 'dusri',
    'honay', 'hone', 'sab',
    /* next51: "chutti par jana", "dukaan kholni hai" — verb forms. */
    'jana', 'kholni', 'kholne',
    /* next52: "cheez wapas bhejni", "offer deni hai" — verb forms. */
    'bhejni', 'deni',
    /* next57 filler killers: "delivery ka time batana", "paisay
       wapas kab milenge", "purani qeemat kat kar dikhana",
       "product chhupana hai kuch din" — the verb/particle hid
       the phrase that already existed. */
    'batana', 'milenge', 'milna', 'dikhana', 'kat', 'kar', 'kuch', 'hain',
    /* next58 filler killers: "kamai kitni hui", "email mil sakta
       hai", "parchi chhapni hai", "naam sochna", "band hai chhutti
       par" \u2014 the verb/particle hid the existing phrase. */
    'kitni', 'mil', 'sakta', 'chhapni', 'chhapna', 'sochna', 'milegi', 'lana',
    'chhutti', 'chutti',
    /* next60 filler killers: "daam ghatana ek cheez", "bechna shuru",
       "order aye khabar", "pehla mahina muft kab tak", "pehle wala
       design", "dabane wale button", "raseed nikalo", "parcel
       pohncha grahak pooch raha". */
    'ghatana', 'ek', 'shuru', 'aye', 'pehla', 'tak', 'pehle',
    'dabane', 'wale', 'nikalo', 'pooch', 'pohncha', 'mile',
    /* next62 filler killers: imperative karo/banao/dekho/dalo/jodo/
       barhao/baat/lo — "invoice print karo", "discount code banao",
       "customer ka number dekho", "naya product dalo", "domain jodo",
       "price barhao", "support se baat karo" all empty though the
       rows exist. ruk/jati: "cart mein cheez ruk jati hai". */
    'karo', 'banao', 'dekho', 'dalo', 'jodo', 'barhao', 'baat', 'lo', 'likho', 'likhne',
    'ruk', 'jati', 'jata', 'ghatayo', 'barhana',
    /* next63 filler killers: mujhe/do/doon/bhejoon/leni/kholo/
       lagta/sahi/dikhta/aati/acha/purana — "mujhe order ki
       khabar", "paise doon/bhejoon", "design acha nahi",
       "mobile par sahi nahi dikhta" all empty. */
    'mujhe', 'do', 'doon', 'bhejoon', 'leni', 'kholo', 'lagta',
    'sahi', 'dikhta', 'dikhti', 'aati', 'acha', 'purana', 'purani',
    /* next65 filler: chalao/aaye/jani/ne hid the phrases above. */
    'chalao', 'aaye', 'jani', 'ne', 'le',
    /* next66 filler: bolo/rakho/maro/alag/sirf/pehlay/bhi/add. */
    'bolo', 'rakho', 'maro', 'alag', 'sirf', 'pehlay', 'bhi', 'add',
    /* next67 filler: hi/mangwana/dhundna/nikalni/dafa/dikhani/jagah. */
    'hi', 'mangwana', 'mangwani', 'dhundna', 'dhundni', 'nikalni',
    'nikalna', 'dafa', 'dikhani', 'jagah',
    /* next69 filler: bahir walon (foreign buyers). */
    'walon', 'walaon',
    /* next70 filler: shart likhni, wazan par rakhna, doosri qism,
       logo jaisa, godam mein para, apne shehar, order dekhne. */
    'likhni', 'likha', 'lene', 'rakhna', 'jaisa', 'para', 'apne', 'dekhne',
    /* next71 filler: doosra rang, mobile theek, account bana,
       stock reh gaya, wapas aaya, paisay dene. */
    'doosra', 'doosray', 'theek', 'bana', 'reh', 'aaya', 'dene', 'kare', 'usay', 'dikhni',
    /* next72 filler: video chalani, qeemat kaat kar, ghalat
       saman chala gaya, stock gin kar milana. */
    'chalani', 'kaat', 'chala', 'milana',
    /* next73 filler: samait/dikhani/karne/dekh/kar/honay/deni/
       dekhni/chalu/baad/hisaab kept, dono/rakhni/lana/de. */
    'samait', 'dikhani', 'karne', 'dekh', 'kar', 'honay', 'deni',
    /* next86 filler: naye page, sawal poochna, jagah batani,
       aik sath dalni, hisab se, tasveer badle, har mahine,
       doosre mulk. */
    'naye', 'poochna', 'batani', 'aik', 'dalni', 'hisab', 'badle',
    'har', 'doosre',
    /* next87 filler: chhuttiyon/tareeqa/chunne/bulana hid the
       phrases above. (doosri stays kept: 'doosri dukaan' phrase.) */
    'chhuttiyon', 'tareeqa', 'chunne', 'bulana',
    /* next88 filler: Urdu شامل کرنا (add) hid the staff row. */ 'shamil',
    'dekhni', 'chalu', 'baad', 'dono', 'rakhni', 'lana', 'de', 'aur',
    /* next93 filler: "agli tareekh" — agli/agla hid tareekh. */
    'agli', 'agla', 'aglay',
    /* next94: "rs 1499" — currency word hid the price phrase. */
    'rs', 'rupee', 'rupees', 'pkr',
    /* "10 percent off" — off hid the percentage-discount row;
       raw-phrase lookup above still sees phrases containing off. */
    'off']);
  const rawWords = normQ.split(/[\s-]+/).filter(Boolean);
  const keptAll = rawWords.filter(w => !STOP.has(w));
  /* next94 numeric probe: a bare number beside a feature word
     ("20 percent", "2 plan", "1000 features") was a killer word —
     no row is named by the amount. Drop pure numbers when a real
     word remains; a number alone (1499 phrase / honest no-match)
     is kept. */
  const keptWords = keptAll.some(w => !/^\d+$/.test(w))
    ? keptAll.filter(w => !/^\d+$/.test(w)) : keptAll;
  /* Phrase lookup ran on the raw query, so a filler word killed the
     phrase: "search bar lagana", "gift card dena", "track order
     karna" all fell back to word-wise AND and found nothing/wrong
     rows. Retry the phrase on the stopword-stripped query. */
  const phrase = PHRASES[phraseKey] || PHRASES[keptWords.join(' ')];
  /* Symbol/Urdu-script-only search ("★★★", "ڈسکاؤنٹ") stripped to
     zero words, and words.every() on [] matched ALL 800 — the
     seller read "Showing 40 of 800" for a search that matched
     nothing. No Latin words = honest no-match (hint below). */
  const noLatinWords = !!q.trim() && rawWords.length === 0;
  /* Filler-only search ("the", "how do i", "please", "karna"): the
     fallback to rawWords substring-matched junk — "the" returned
     45 rows led by Pick a theme preset (the inside theme), "how
     do i" an unexplained 0. No feature word typed = honest
     no-match with the hint below, like the symbol-only case. */
  const fillerOnly = !!q.trim() && rawWords.length > 0
    && keptWords.length === 0 && !phrase;
  const words = phrase ? [phrase]
    : (noLatinWords || fillerOnly) ? [['\u0000no-match']]
    : (keptWords.length ? keptWords : rawWords)
    .map(w => SYNONYMS[w] || SYNONYMS[singular(w)] || [w, singular(w)]);
  /* Phrase searches match the feature NAME only: matching the category
     label too let "gift card" return all 40 Discounts rows. */
  const matches = (f: (typeof all)[number]) => phrase
    ? phrase.some(w => f.name.toLowerCase().includes(w))
    : words.every(alts => alts.some(w =>
        `${f.name} ${f.categoryLabel}`.toLowerCase().includes(w)));
  /* next99 typo probe: one wrong/missing letter (templete,
     custmize, biling, paymnt, discuont code) read as "No feature
     matches" though the rows exist. Only when the real search
     matched NOTHING (honest no-match phrases keep their answer),
     retry each long word against known words one edit away
     (insert/delete/replace/swap). */
  const typoMatches = (() => {
    if (phrase || noLatinWords || fillerOnly || !keptWords.length) return null;
    if (all.some(matches)) return null;
    const vocab = new Set<string>(Object.keys(SYNONYMS));
    for (const f of all) for (const w of `${f.name} ${f.categoryLabel}`
      .toLowerCase().split(/[^a-z]+/)) if (w.length >= 4) vocab.add(w);
    const oneEdit = (a: string, b: string) => {
      if (Math.abs(a.length - b.length) > 1) return false;
      if (a.length === b.length) {
        const diff = [...a].map((c, i) => c !== b[i] ? i : -1).filter(i => i >= 0);
        return diff.length === 1
          || (diff.length === 2 && diff[1] === diff[0] + 1
            && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]);
      }
      const [s, l] = a.length < b.length ? [a, b] : [b, a];
      let i = 0; while (i < s.length && s[i] === l[i]) i++;
      return s.slice(i) === l.slice(i + 1);
    };
    const altSets = keptWords.map(w => {
      const base = SYNONYMS[w] || SYNONYMS[singular(w)] || [w, singular(w)];
      if (w.length < 5 || !/^[a-z]+$/.test(w)) return base;
      const near = [...vocab].filter(c => c !== w && oneEdit(w, c));
      return [...base, ...near.flatMap(c => SYNONYMS[c] || [c])];
    });
    if (!altSets.some((a, i) => a.length > (SYNONYMS[keptWords[i]] || []).length))
      return null;
    return (f: (typeof all)[number]) => altSets.every(alts => alts.some(w =>
      `${f.name} ${f.categoryLabel}`.toLowerCase().includes(w)));
  })();
  const matchFn = typoMatches && all.some(typoMatches) ? typoMatches : matches;
  const visible = useMemo(() => {
    const pinSet = new Set(pins);
    const matchedAll = all.filter(f =>
      (cat === 'all' || f.category === cat) &&
      (!pinnedOnly || pinSet.has(f.id) || kept.includes(f.id)) &&
      matchFn(f));
    /* next101: typing the exact word "billing" led with Set store
       name/email/phone — the category label "Store Settings &
       Billing" matched all 40 rows and catalogue order buried the
       billing rows. Rows whose NAME matches the typed words rank
       before category-only matches (stable within each group;
       phrase searches already match names only). */
    const nameScore = (f: (typeof all)[number]) => {
      const n = f.name.toLowerCase();
      return keptWords.reduce((sum, w) =>
        sum + (n.includes(w) || n.includes(singular(w)) ? 1 : 0), 0);
    };
    const matched = q.trim() && !phrase
      ? [...matchedAll].sort((a, b) => nameScore(b) - nameScore(a))
      : matchedAll;
    // Pinned first so ★ items are one tap away — by the load-time
    // snapshot (sortPins), so a fresh pin does not move its own row.
    const sortSet = new Set(sortPins);
    return pinnedOnly ? matched
      : [...matched.filter(f => sortSet.has(f.id)), ...matched.filter(f => !sortSet.has(f.id))];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, cat, pinnedOnly, pins, sortPins, q, kept]);
  /* Search hit something, but the category/Pinned filter hides it:
     "No feature matches" then reads as "Storvia doesn't have it". */
  const elsewhere = q.trim() && visible.length === 0
    ? all.filter(matchFn).length : 0;
  /* Staff search that only matches owner/admin rows: "No feature
     matches" read as "Storvia doesn't have it" (next123). */
  const staffHidden = !canManage && q.trim() && visible.length === 0 && elsewhere === 0
    ? catalogAll.filter(f => !staffCanOpenFeature(f) && matchFn(f)).length : 0;
  /* Pinned + a category with no pins in it (no search typed): the
     empty card said "No feature matches that. Try a shorter search"
     — nothing was searched, and the pins exist in other categories. */
  const pinnedElsewhere = pinnedOnly && !q.trim() && visible.length === 0
    ? pins.length : 0;
  const deepIdx = highlight ? visible.findIndex(f => f.id === highlight) : -1;
  const shown = visible.slice(0, Math.max(limit, deepIdx + 1));
  // Deep-link (?cat=&q=&f=): keep the URL in sync without a reload, so
  // refresh/share/back land on the same view. Other params (owner tab=)
  // are preserved.
  useEffect(() => {
    const u = new URL(window.location.href);
    const set = (k: string, v: string) => v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
    set('cat', cat === 'all' ? '' : cat); set('q', q.trim()); set('f', highlight);
    set('pinned', pinnedOnly ? '1' : '');
    window.history.replaceState(null, '', u);
  }, [cat, q, highlight, pinnedOnly]);
  useEffect(() => {
    if (!highlight) return;
    document.getElementById(`feature-${highlight}`)
      ?.scrollIntoView({block: 'center',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Blank-proof: no reveal/animation gate on this index — content is
  // visible in SSR and first paint even if JS/hydration is slow.
  return (
    <div dir="ltr" className="sv-feature-center" style={{opacity: 1, visibility: 'visible', animation: 'none', minWidth: 0}}>
      {/* next89 print probe: Ctrl+P printed search + 42 pin/filter
          buttons. Print the feature list, not the controls. */}
      <style>{`@media print{.sv-feature-center button,.sv-feature-center input,.sv-feature-center select{display:none!important}}`}</style>
      {/* One row: search · category · pinned · count (count once, no intro) */}
      <div style={{display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '4px 0 12px'}}>
        <input ref={searchRef} className="input" type="search" aria-label="Search features"
          autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="search"
          placeholder="Search…" title="Search — e.g. discount, shipping, theme"
          /* Cap like initialQ (80): a pasted paragraph rode into
             the URL sync below on every keystroke. */
          value={q} onChange={e => { setQ(e.target.value.slice(0, 80)); setHighlight(''); setKept([]); }}
          style={{flex: '2 1 100px', minWidth: 0, minHeight: 48, margin: 0, fontSize: 16}} />
        {q && <button type="button" className="btn secondary" aria-label="Clear search"
          /* Clearing unmounts this button: keyboard focus fell to
             <body> and the next Tab restarted from the page top. */
          onClick={() => { setQ(''); setHighlight(''); setTimeout(() => searchRef.current?.focus(), 50); }}
          style={{minHeight: 48, minWidth: 48, flex: 'none', padding: '0 12px'}}>✕</button>}
        <select className="input" aria-label="Feature category" title="Category" value={cat}
          onChange={e => { setCat(e.target.value); setHighlight(''); setKept([]); }}
          style={{flex: '1 1 88px', minWidth: 0, minHeight: 48, margin: 0, fontSize: 16}}>
          {/* "All", not "All categories": at 390px the one-row toolbar
              truncated it to "All cat". Full words are in the open list. */}
          <option value="all">All</option>
          {cats.map(c => <option key={c.id} value={c.id}>
            {c.label}{audience === 'all' ? ` · ${c.audience === 'seller' ? 'Seller' : 'Owner'}` : ''}
          </option>)}
        </select>
        <button type="button" className={pinnedOnly ? 'btn' : 'btn secondary'} aria-pressed={pinnedOnly}
          onClick={() => { setPinnedOnly(v => !v); setKept([]); }} style={{minHeight: 48, whiteSpace: 'nowrap', padding: '0 12px'}}>
          ★ Pinned ({pins.length})
        </button>
      </div>
      {pinNote && <p role="alert" style={{fontSize: 12.5, margin: '0 2px 10px', color: '#b45309', fontWeight: 650}}>{pinNote}</p>}
      <p className="muted" role="status" style={{fontSize: 12.5, margin: '0 2px 10px'}}>
        {/* Just-unpinned kept rows are in `visible` but not pinned:
            counting them said "1 of 800" beside "★ Pinned (0)".
            A search typed after unpinning hides the kept row, yet
            the line still promised it "below" to re-pin. */}
        {pinnedOnly && kept.some(id => visible.some(f => f.id === id))
          ? `${pins.length} pinned · ${kept.filter(id => visible.some(f => f.id === id)).length} just unpinned below — tap ☆ to re-pin it.`
          : <>{shown.length < visible.length ? `Showing ${shown.length} of ${visible.length} features`
            : visible.length === all.length ? `${all.length} features` : `${visible.length} of ${all.length} features`}
            {cat !== 'all' ? ` in ${cats.find(c => c.id === cat)?.label || ''}` : ''}
            {' · shortcuts only — each opens its real page.'}
            {!canManage && ' Staff view — owner/admin features are hidden.'}</>}</p>
      {shown.length === 0 && <div className="card" role="status" style={{padding: 16}}>
        {/* Search typed + matches elsewhere wins over "Nothing
            pinned": the seller searched, the feature exists, and
            "Tap ☆ to pin" hid that. */}
        <b>{pinnedOnly && pins.length === 0 && !q.trim() ? 'Nothing pinned yet.'
          : pinnedElsewhere > 0 ? `No pinned features in ${cats.find(c => c.id === cat)?.label || 'this category'}.`
          : elsewhere > 0 ? `${elsewhere} match${elsewhere === 1 ? '' : 'es'} — hidden by your filter.`
          : staffHidden > 0 ? 'That is owner/admin only.'
          : 'No feature matches that.'}</b>
        <p className="muted" style={{margin: '6px 0 10px'}}>
          {pinnedOnly && pins.length === 0 && !q.trim()
            ? 'Tap ☆ on any feature to pin it here.'
            : pinnedElsewhere > 0
            ? `Your ${pinnedElsewhere} pinned feature${pinnedElsewhere === 1 ? ' is' : 's are'} in other categories. Show all to see ${pinnedElsewhere === 1 ? 'it' : 'them'}.`
            : elsewhere > 0
            ? `“${q.trim()}” exists, just not in ${pinnedOnly ? 'Pinned' : cats.find(c => c.id === cat)?.label || 'this category'}. Show all to see ${elsewhere === 1 ? 'it' : 'them'}.`
            : staffHidden > 0
            ? 'Ask the store owner/admin for that change. Your staff features are in Show all.'
            : fillerOnly
            ? 'Type a feature word — e.g. discount, shipping, theme.'
            : noLatinWords
            ? 'Search in English, Roman Urdu or Urdu — e.g. discount, ڈسکاؤنٹ, theme.'
            : 'Try a shorter search, another category, or turn Pinned off. Nothing is broken.'}</p>
        <button type="button" className="btn secondary" style={{minHeight: 44}}
          onClick={() => { setQ(''); setCat('all'); setPinnedOnly(false); setHighlight('');
            /* This button unmounts with the empty card: focus fell to
               <body>. Land in the search box, ready to type again. */
            setTimeout(() => searchRef.current?.focus(), 50); }}>Show all features</button>
      </div>}
      {/* Compact one-line rows, not a card wall */}
      <div aria-label="Feature list"
        style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(420px,100%),1fr))', gap: 8}}>
        {shown.map(f => {
          const pinned = pins.includes(f.id);
          return (
          <div key={f.id} id={`feature-${f.id}`} className="card"
            style={{padding: '4px 4px 4px 14px', display: 'flex', alignItems: 'center', gap: 6, minWidth: 0,
              ...(highlight === f.id ? {outline: '2px solid #65a30d', outlineOffset: -2} : {})}}>
            <span style={{flex: 1, minWidth: 0}}>
              {/* Name is plain text: Open is the row's one action (the name
                  was a second identical link/tab stop). */}
              {/* No 44px floor on the name itself: Open/pin carry the
                  touch target, and the floor + category line made every
                  row ~84px tall (5 rows per phone screen). */}
              <strong title={f.name} style={{display: 'block',
                fontSize: 14, lineHeight: 1.3, overflowWrap: 'anywhere'}}>{f.name}</strong>
              {(cat === 'all' || audience === 'all') &&
              <span className="muted" style={{display: 'block', fontSize: 12, lineHeight: 1.3}}>
                {cat === 'all' ? f.categoryLabel : ''}{audience === 'all' ? `${cat === 'all' ? ' · ' : ''}${f.audience === 'seller' ? 'Seller' : 'Owner'}` : ''}
              </span>}
            </span>
            <button type="button" aria-label={pinned ? `Unpin ${f.name}` : `Pin ${f.name}`}
              aria-pressed={pinned} onClick={() => togglePin(f.id)} title={pinned ? 'Unpin' : 'Pin'}
              style={{background: 'none', border: 'none', cursor: 'pointer', fontSize: 18,
                minWidth: 44, minHeight: 44, flex: 'none', padding: 0,
                color: pinned ? '#4d7c0f' : '#5b6472'}}>
              {pinned ? '★' : '☆'}
            </button>
            <Link href={featureHref(f, slug)} className="btn secondary" aria-label={`Open: ${f.name}`}
              style={{flex: 'none', minHeight: 44, padding: '0 16px',
                display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap'}}>
              Open →
            </Link>
          </div>);
        })}
      </div>
      {(visible.length > shown.length || limit > 40) && (
        <div style={{marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center'}}>
          {visible.length > shown.length && (
          <button type="button" id="feature-show-more" className="btn secondary" style={{minHeight: 48}}
            onClick={() => { const last = visible.length - shown.length <= 40;
              setLimit(l => l + 40);
              /* Last page: this button unmounts, focus fell to <body>. */
              if (last) setTimeout(() => document.getElementById('feature-show-fewer')?.focus(), 50); }}>
            Show more · {visible.length - shown.length} left</button>)}
          {/* Way back: expanding to hundreds left a phone seller with
              no collapse — only scrolling all the way up. */}
          {/* Deep-linked row past 40: shown stays deepIdx+1 whatever
              limit says, so Show fewer collapsed nothing and vanished. */}
          {limit > 40 && deepIdx < 40 && (
          <button type="button" id="feature-show-fewer" className="btn secondary" style={{minHeight: 48}}
            onClick={() => { setLimit(40);
              window.scrollTo({top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
              /* This button unmounts on collapse: focus to Show more. */
              setTimeout(() => (document.getElementById('feature-show-more') || searchRef.current)?.focus(), 50); }}>
            Show fewer</button>)}
        </div>
      )}
    </div>
  );
}
