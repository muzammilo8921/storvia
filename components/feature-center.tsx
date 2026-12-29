'use client';
// Feature Center: INDEX ONLY — search, pin, Open-link. No controls,
// toggles or settings of its own; every control lives on the linked
// module page. Counting: each entry is one distinct named outcome,
// counted once (see lib/features-catalog.ts). Owner portal indexes
// 1000 = 800 seller + 200 owner; seller panel indexes its 800.
import {useEffect, useMemo, useRef, useState} from 'react';
import Link from 'next/link';
import {FEATURE_CATEGORIES, FEATURES, featureHref, type FeatureAudience} from '@/lib/features-catalog';

export function FeatureCenter({audience: audienceRaw, slug: slugRaw, initialCat: initialCatRaw = 'all', initialQ: initialQRaw = '', initialFeature: initialFeatureRaw = ''}:
  {audience: FeatureAudience | 'all'; slug?: string; initialCat?: string;
   initialQ?: string; initialFeature?: string}) {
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
  const cats = FEATURE_CATEGORIES.filter(c => audience === 'all' || c.audience === audience);
  const all = FEATURES.filter(f => audience === 'all' || f.audience === audience);
  const deepCat = FEATURES.find(f => f.id === initialFeature)?.category;
  const [cat, setCat] = useState(deepCat && cats.some(c => c.id === deepCat) ? deepCat
    : cats.some(c => c.id === initialCat) ? initialCat : 'all');
  const deep = all.find(f => f.id === initialFeature);
  const [q, setQ] = useState(deep ? '' : initialQ.slice(0, 80));
  const [highlight, setHighlight] = useState(deep?.id || '');
  const [pinnedOnly, setPinnedOnly] = useState(false);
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
  const pinKey = `storvia-feature-pins-${audience}${slug ? `-${slug}` : ''}`;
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
      setPins(loaded); setSortPins(loaded);
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinKey]);
  const [pinNote, setPinNote] = useState('');
  const togglePin = (id: string) => {
    if (pinnedOnly && pins.includes(id)) setKept(k => k.includes(id) ? k : [...k, id]);
    else setKept(k => k.filter(x => x !== id));
    const next = pins.includes(id) ? pins.filter(x => x !== id) : [...pins, id];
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
    jazzcash: ['payment'], easypaisa: ['payment'], bank: ['payment'],
    /* 'cod' as a substring matched every discount CODE row (13 rows,
       led by Create discount code) — match COD phrases, not letters. */
    cod: ['cash on delivery', 'cod fee', 'cod vs', 'for cod'], customize: ['theme'], customise: ['theme'],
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
    qeemat: ['price'], dukaan: ['store'], grahak: ['customer'],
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
    team: ['staff', 'team'], charges: ['charge', 'shipping', 'fee', 'rate'],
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
    options: ['option'], option: ['option'],
    backup: ['snapshot', 'export store'], restore: ['restore', 'snapshot'],
    user: ['staff', 'role'], users: ['staff', 'role'],
    guide: ['size', 'option'],
    /* 'rate' alone matched "Generate a random code" for "cod fee". */
    fee: ['fee', 'shipping rate'],
    star: ['rating', 'review'], reward: ['loyalty', 'points'],
    mode: ['mode', 'pause', 'store'], number: ['phone', 'whatsapp', 'tracking'],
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
    page: ['page', 'section'],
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
    country: ['country', 'market'], account: ['account'],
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
    policy: ['policy pages', 'edit return policy', 'edit refund policy'],
    chota: ['size', 'option'], choti: ['size', 'option'],
    footer: ['footer', 'set store phone', 'set support phone'],
    /* next52 Roman probe (30 fresh queries, 13 empty): halat/waqt/
       saaf/offer/rokna/kaam found nothing though rows exist;
       dukaan ki timing stays honest no-match (no opening-hours row). */
    halat: ['change order status', 'see all orders'],
    waqt: ['delivery estimate', 'delivery'],
    saaf: ['product image', 'gallery', 'image'],
    offer: ['discount', 'announce a sale', 'offer'],
    rokna: ['deactivate staff', 'remove a staff'],
    kaam: ['invite a staff', 'staff'],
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
    'delivery time': ['shipping rate', 'shipping zone', 'delivery'],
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
    'header logo': ['logo', 'header'],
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
    'delivery late': ['track a parcel', 'tracking'],
    'email badalna': ['set store email', 'set support email', 'set notification email'],
    'email badalna hai': ['set store email', 'set support email', 'set notification email'],
    'bill batao': ['see billing plan', 'see billing invoices'],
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
    'dukaan band': ['pause the store'], 'store band': ['pause the store'],
    'facebook page': ['facebook', 'social links'],
    'search mein ana': ['set store seo'],
    'search mein aana': ['set store seo'],
    'google par dukaan': ['set store seo'],
    'mobile par dukaan': ['preview storefront on mobile'],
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
    'saman wapas': ['return', 'refund'],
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
    'saman list': ['search products'],
    'mobile order': ['add whatsapp button', 'set whatsapp number', 'see all orders'],
    'delivery banda': ['courier', 'shipping'],
    'cheez wapas': ['open a return', 'approve a return', 'return'],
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
    'rang option': ['set image for each colour', 'add product option'],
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
  };
  /* Punctuation is how people type on phones: "discount?", "theme,"
     and "e-mail" / "check-out" all matched nothing. Normalise known
     compounds, strip punctuation, drop filler words ("about us",
     "how do i add…") — a filler word must not hide a real feature. */
  const normQ = q.trim().toLowerCase()
    .replace(/e-?mail/g, 'email').replace(/check-?out/g, 'checkout')
    .replace(/sign-?up/g, 'signup')
    /* Split compounds are how people type them: "jazz cash",
       "easy paisa", "you tube", "insta gram", "linked in" and
       "snap chat" all found nothing (whats/tik/face worked only
       by substring luck). Join before word-splitting. */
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
    'bhejni', 'deni']);
  const rawWords = normQ.split(/[\s-]+/).filter(Boolean);
  const keptWords = rawWords.filter(w => !STOP.has(w));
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
  const visible = useMemo(() => {
    const pinSet = new Set(pins);
    const matched = all.filter(f =>
      (cat === 'all' || f.category === cat) &&
      (!pinnedOnly || pinSet.has(f.id) || kept.includes(f.id)) &&
      matches(f));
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
    ? all.filter(matches).length : 0;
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
    window.history.replaceState(null, '', u);
  }, [cat, q, highlight]);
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
    <div style={{opacity: 1, visibility: 'visible', animation: 'none', minWidth: 0}}>
      {/* One row: search · category · pinned · count (count once, no intro) */}
      <div style={{display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '4px 0 12px'}}>
        <input ref={searchRef} className="input" type="search" aria-label="Search features"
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
            {' · shortcuts only — each opens its real page.'}</>}</p>
      {shown.length === 0 && <div className="card" role="status" style={{padding: 16}}>
        {/* Search typed + matches elsewhere wins over "Nothing
            pinned": the seller searched, the feature exists, and
            "Tap ☆ to pin" hid that. */}
        <b>{pinnedOnly && pins.length === 0 && !q.trim() ? 'Nothing pinned yet.'
          : pinnedElsewhere > 0 ? `No pinned features in ${cats.find(c => c.id === cat)?.label || 'this category'}.`
          : elsewhere > 0 ? `${elsewhere} match${elsewhere === 1 ? '' : 'es'} — hidden by your filter.`
          : 'No feature matches that.'}</b>
        <p className="muted" style={{margin: '6px 0 10px'}}>
          {pinnedOnly && pins.length === 0 && !q.trim()
            ? 'Tap ☆ on any feature to pin it here.'
            : pinnedElsewhere > 0
            ? `Your ${pinnedElsewhere} pinned feature${pinnedElsewhere === 1 ? ' is' : 's are'} in other categories. Show all to see ${pinnedElsewhere === 1 ? 'it' : 'them'}.`
            : elsewhere > 0
            ? `“${q.trim()}” exists, just not in ${pinnedOnly ? 'Pinned' : cats.find(c => c.id === cat)?.label || 'this category'}. Show all to see ${elsewhere === 1 ? 'it' : 'them'}.`
            : fillerOnly
            ? 'Type a feature word — e.g. discount, shipping, theme.'
            : noLatinWords
            ? 'Search in English or Roman Urdu — e.g. discount, shipping, theme.'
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
