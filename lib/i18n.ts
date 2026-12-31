/**
 * Storvia i18n — English / Urdu (RTL) chrome labels + locale helpers.
 * No dependency, no DB change. English is the source of truth; Urdu (ur)
 * covers platform chrome (nav, auth, dashboard, storefront, cart,
 * checkout, tracking, common actions/status). Seller-entered content
 * (product titles, pages, theme text) is never auto-translated — jan
 * batch 19 rule. Anything missing falls back to English.
 *
 * Seller control lives in Store.settings JSON:
 *   languages: ['en','ur-Latn','ur']  enabled storefront languages
 * Roman Urdu (ur-Latn, LTR) covers shopper chrome — checkout/COD,
 * tracking, returns, confirmation — the way PK shoppers actually type;
 * missing keys fall back to English (seller panels stay English).
 *   defaultLanguage: 'en'    used when the shopper has not chosen
 * Shopper/seller choice persists in the `storvia-locale` cookie +
 * localStorage (components/language-toggle.tsx) and sets <html lang/dir>.
 * Usage: t('orders', locale) · t('onlyLeft', locale, {n:3})
 */
export type Locale = 'en' | 'ur-Latn' | 'ur';
export const LOCALES: Locale[] = ['en', 'ur-Latn', 'ur'];
export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_COOKIE = 'storvia-locale';
export const localeDir = (l: Locale): 'ltr' | 'rtl' => (l === 'ur' ? 'rtl' : 'ltr');
export const localeName: Record<Locale, string> = { en: 'English', 'ur-Latn': 'Roman Urdu', ur: 'اردو' };
export const intlLocale = (l: Locale): string => (l === 'ur' ? 'ur-PK' : 'en-PK');

export function isLocale(v: unknown): v is Locale { return v === 'en' || v === 'ur-Latn' || v === 'ur'; }
export function resolveLocale(v: string | null | undefined): Locale { return isLocale(v) ? v : 'en'; }

/** Normalized seller language settings from a Store.settings blob. */
export function storeLanguageSettings(settings: unknown): { languages: Locale[]; defaultLanguage: Locale } {
  const o = (settings && typeof settings === 'object' && !Array.isArray(settings))
    ? settings as Record<string, unknown> : {};
  const raw = Array.isArray(o.languages) ? o.languages.filter(isLocale) : [];
  const languages = [...new Set(raw)] as Locale[];
  // Absent = all (legacy). Present-but-corrupt/empty/all-invalid read
  // as all-enabled, resurrecting languages the seller turned off (and
  // a settings save of ['xx'] persisted all three). Fail to English.
  if (!languages.length) languages.push(...(o.languages === undefined ? LOCALES : ['en' as Locale]));
  const def = isLocale(o.defaultLanguage) && languages.includes(o.defaultLanguage)
    ? o.defaultLanguage : languages[0];
  return { languages, defaultLanguage: def };
}

/** Shopper's saved choice wins, only if the seller still publishes it. */
export function resolveStoreLocale(cookieValue: string | null | undefined, settings: unknown): Locale {
  const { languages, defaultLanguage } = storeLanguageSettings(settings);
  return isLocale(cookieValue) && languages.includes(cookieValue) ? cookieValue : defaultLanguage;
}

const en = {
  save: 'Save', cancel: 'Cancel', delete: 'Delete', edit: 'Edit', add: 'Add',
  search: 'Search', back: 'Back', next: 'Next', close: 'Close', loading: 'Loading…',
  view: 'View', create: 'Create', update: 'Update', confirm: 'Confirm', yes: 'Yes', no: 'No',
  remove: 'Remove', optional: 'Optional', free: 'Free', variant: 'Variant', summary: 'Summary', items: 'Items',
  skipToContent: 'Skip to main content', language: 'Language',
  login: 'Log in', signup: 'Sign up', logout: 'Log out', email: 'Email', password: 'Password',
  createAccount: 'Create account', welcomeBack: 'Welcome back', account: 'Account',
  name: 'Name', company: 'Company',
  overview: 'Overview', analytics: 'Analytics', products: 'Products',
  collections: 'Collections', inventory: 'Inventory', orders: 'Orders',
  customers: 'Customers', discounts: 'Discounts', giftCards: 'Gift cards',
  newsletter: 'Newsletter', apps: 'Apps', themes: 'Themes', settings: 'Settings',
  yourStores: 'Your stores', newStore: 'New store', support: 'Support',
  funnel: 'Funnel', cohorts: 'Cohorts', sell: 'Sell', marketing: 'Marketing',
  storefront: 'Storefront', manage: 'Manage', theme: 'Theme',
  headerFooter: 'Header & Footer', menus: 'Menus', pages: 'Pages',
  content: 'Content', policies: 'Policies', staff: 'Staff',
  markets: 'Markets', payments: 'Payments', checkoutSettings: 'Checkout settings',
  billing: 'Billing', emailTemplates: 'Email templates', viewStore: 'View store',
  allStores: 'All stores', developerDocs: 'Developer docs',
  findPage: 'Find a page…  ( / )', filterPages: 'Filter dashboard pages',
  expandSidebar: 'Expand sidebar', collapseSidebar: 'Collapse sidebar',
  languages: 'Languages', defaultLanguage: 'Default language', accessibility: 'Accessibility',
  ownerPortal: 'Owner portal', users: 'Users',
  plans: 'Plans', pricing: 'Pricing', assignPlan: 'Assign plan', revenue: 'Revenue',
  home: 'Home', shop: 'Shop', cart: 'Cart', checkout: 'Checkout',
  addToCart: 'Add to cart', buyNow: 'Buy now', placeOrder: 'Place order',
  orderPlaced: 'Order placed', cashOnDelivery: 'Cash on delivery',
  price: 'Price', quantity: 'Quantity', total: 'Total', subtotal: 'Subtotal',
  shipping: 'Shipping', address: 'Address', phone: 'Phone', city: 'City',
  wishlist: 'Wishlist', trackOrder: 'Track order', unsubscribe: 'Unsubscribe',
  shopNow: 'Shop now', continueShopping: 'Continue shopping',
  cartEmpty: 'Cart is empty', clearCart: 'Clear cart', viewCart: 'View cart',
  addedToCart: 'Added to cart.', soldOut: 'Sold out', outOfStock: 'Out of stock',
  inStock: '{n} in stock', onlyLeft: 'Only {n} left in stock',
  decreaseQuantity: 'Decrease quantity', increaseQuantity: 'Increase quantity',
  quantityOf: 'Quantity of {title}',
  yourDetails: 'Your details', yourOrder: 'Your order', country: 'Country',
  paymentMethod: 'Payment method', bankTransfer: 'Bank transfer',
  discount: 'Discount', giftCard: 'Gift card', codFee: 'COD fee',
  delivery: 'Delivery', totalPayOnDelivery: 'Total to pay on delivery',
  placingOrder: 'Placing order…',
  placeOrderPayOnDelivery: 'Place order — pay {amount} on delivery',
  placeOrderAmount: 'Place order — {amount}',
  checkoutClosed: 'Checkout is closed right now.',
  enterCityForShipping: 'Enter your city — shipping updates to your exact rate.',
  loadingCart: 'Loading your cart…', orderNumber: 'Order number',
  poweredBy: 'Powered by', mainNavigation: 'Main', tax: 'Tax',
  viewFullCart: 'View full cart', undo: 'Undo',
  pending: 'Pending', confirmed: 'Confirmed', shipped: 'Shipped',
  delivered: 'Delivered', cancelled: 'Cancelled',
} as const;

export type LabelKey = keyof typeof en;

const ur: Record<LabelKey, string> = {
  save: 'محفوظ کریں', cancel: 'منسوخ کریں', delete: 'حذف کریں', edit: 'ترمیم کریں', add: 'شامل کریں',
  search: 'تلاش کریں', back: 'واپس', next: 'اگلا', close: 'بند کریں', loading: 'لوڈ ہو رہا ہے…',
  view: 'دیکھیں', create: 'بنائیں', update: 'اپ ڈیٹ کریں', confirm: 'تصدیق کریں', yes: 'ہاں', no: 'نہیں',
  remove: 'ہٹائیں', optional: 'اختیاری', free: 'مفت', summary: 'خلاصہ', items: 'اشیاء',
  skipToContent: 'اصل مواد پر جائیں', language: 'زبان',
  login: 'لاگ ان کریں', signup: 'سائن اپ کریں', logout: 'لاگ آؤٹ کریں', email: 'ای میل', password: 'پاس ورڈ',
  createAccount: 'اکاؤنٹ بنائیں', welcomeBack: 'خوش آمدید', account: 'اکاؤنٹ',
  name: 'نام', company: 'کمپنی',
  overview: 'جائزہ', analytics: 'تجزیات', products: 'مصنوعات',
  collections: 'کلیکشنز', inventory: 'انوینٹری', orders: 'آرڈرز',
  customers: 'گاہک', discounts: 'رعایتیں', giftCards: 'گفٹ کارڈز',
  newsletter: 'نیوز لیٹر', apps: 'ایپس', themes: 'تھیمز', settings: 'ترتیبات',
  yourStores: 'آپ کی دکانیں', newStore: 'نئی دکان', support: 'سپورٹ',
  funnel: 'فنل', cohorts: 'گروپس', sell: 'فروخت', marketing: 'مارکیٹنگ',
  storefront: 'دکان کا صفحہ', manage: 'انتظام', theme: 'تھیم',
  headerFooter: 'ہیڈر اور فوٹر', menus: 'مینیو', pages: 'صفحات',
  content: 'مواد', policies: 'پالیسیاں', staff: 'عملہ',
  markets: 'مارکیٹس', payments: 'ادائیگیاں', checkoutSettings: 'چیک آؤٹ کی ترتیبات',
  billing: 'بلنگ', emailTemplates: 'ای میل ٹیمپلیٹس', viewStore: 'دکان دیکھیں',
  allStores: 'تمام دکانیں', developerDocs: 'ڈویلپر دستاویزات',
  findPage: 'صفحہ تلاش کریں…  ( / )', filterPages: 'ڈیش بورڈ کے صفحات چھانٹیں',
  expandSidebar: 'سائیڈ بار کھولیں', collapseSidebar: 'سائیڈ بار بند کریں',
  languages: 'زبانیں', defaultLanguage: 'طے شدہ زبان', accessibility: 'رسائی',
  ownerPortal: 'مالک کا پورٹل', users: 'صارفین',
  plans: 'پلانز', pricing: 'قیمتیں', assignPlan: 'پلان تفویض کریں', revenue: 'آمدنی',
  home: 'ہوم', shop: 'دکان', cart: 'ٹوکری', checkout: 'چیک آؤٹ',
  addToCart: 'ٹوکری میں شامل کریں', buyNow: 'ابھی خریدیں', placeOrder: 'آرڈر کریں',
  orderPlaced: 'آرڈر ہو گیا', cashOnDelivery: 'ڈیلیوری پر نقد ادائیگی',
  price: 'قیمت', quantity: 'مقدار', total: 'کل', subtotal: 'ذیلی کل',
  shipping: 'ترسیل', address: 'پتہ', phone: 'فون', city: 'شہر',
  wishlist: 'پسندیدہ', trackOrder: 'آرڈر ٹریک کریں', unsubscribe: 'رکنیت ختم کریں',
  shopNow: 'ابھی خریداری کریں', continueShopping: 'خریداری جاری رکھیں',
  cartEmpty: 'ٹوکری خالی ہے', clearCart: 'ٹوکری خالی کریں', viewCart: 'ٹوکری دیکھیں',
  addedToCart: 'ٹوکری میں شامل ہو گیا۔', soldOut: 'ختم ہو گیا', outOfStock: 'اسٹاک میں نہیں',
  inStock: '{n} اسٹاک میں', onlyLeft: 'صرف {n} باقی ہیں', variant: 'قسم',
  decreaseQuantity: 'مقدار کم کریں', increaseQuantity: 'مقدار بڑھائیں',
  quantityOf: '{title} کی مقدار',
  yourDetails: 'آپ کی تفصیلات', yourOrder: 'آپ کا آرڈر', country: 'ملک',
  paymentMethod: 'ادائیگی کا طریقہ', bankTransfer: 'بینک ٹرانسفر',
  discount: 'رعایت', giftCard: 'گفٹ کارڈ', codFee: 'COD فیس',
  delivery: 'ڈیلیوری', totalPayOnDelivery: 'ڈیلیوری پر ادا کرنے کی کل رقم',
  placingOrder: 'آرڈر ہو رہا ہے…',
  placeOrderPayOnDelivery: 'آرڈر کریں — ڈیلیوری پر {amount} ادا کریں',
  placeOrderAmount: 'آرڈر کریں — {amount}',
  checkoutClosed: 'چیک آؤٹ اس وقت بند ہے۔',
  enterCityForShipping: 'اپنا شہر لکھیں — ترسیل کی درست قیمت نظر آئے گی۔',
  loadingCart: 'آپ کی ٹوکری لوڈ ہو رہی ہے…', orderNumber: 'آرڈر نمبر',
  poweredBy: 'بذریعہ', mainNavigation: 'اصل', tax: 'ٹیکس',
  viewFullCart: 'پوری ٹوکری دیکھیں', undo: 'واپس لائیں',
  pending: 'زیر التوا', confirmed: 'تصدیق شدہ', shipped: 'بھیج دیا گیا',
  delivered: 'ڈیلیور ہو گیا', cancelled: 'منسوخ',
};

// Complete: every LabelKey has a Roman value, so choosing Roman Urdu
// never falls back to English chrome (next18 audit).
const roman: Record<LabelKey, string> = {
  optional: 'zaroori nahi', free: 'Free (muft)', remove: 'Hata dein', variant: 'Option chunein', summary: 'Khulasa', items: 'Cheezein',
  email: 'Email', name: 'Naam', company: 'Company',
  home: 'Home', shop: 'Shop', cart: 'Cart', checkout: 'Checkout',
  addToCart: 'Cart mein daalein', buyNow: 'Abhi khareedein', placeOrder: 'Order karein',
  orderPlaced: 'Order ho gaya', cashOnDelivery: 'Cash on Delivery — parcel milne par paisay',
  price: 'Qeemat', quantity: 'Quantity', total: 'Kul rakam', subtotal: 'Subtotal',
  shipping: 'Delivery charges', address: 'Address', phone: 'Mobile number', city: 'Sheher',
  wishlist: 'Pasandeeda', trackOrder: 'Order track karein', unsubscribe: 'Unsubscribe',
  shopNow: 'Shopping karein', continueShopping: 'Shopping jaari rakhein',
  cartEmpty: 'Cart khaali hai', clearCart: 'Cart khaali karein', viewCart: 'Cart dekhein',
  addedToCart: 'Cart mein daal diya.', soldOut: 'Khatam ho gaya', outOfStock: 'Stock mein nahi',
  inStock: '{n} stock mein', onlyLeft: 'Sirf {n} bache hain',
  decreaseQuantity: 'Quantity kam karein', increaseQuantity: 'Quantity zyada karein',
  quantityOf: '{title} ki quantity',
  yourDetails: 'Aapki details', yourOrder: 'Aapka order', country: 'Mulk',
  paymentMethod: 'Payment ka tareeqa', bankTransfer: 'Bank transfer',
  discount: 'Discount', giftCard: 'Gift card', codFee: 'COD fee',
  delivery: 'Delivery', totalPayOnDelivery: 'Rider ko dene wali kul rakam',
  placingOrder: 'Order ho raha hai…',
  placeOrderPayOnDelivery: 'Order karein — parcel milne par {amount} dein',
  placeOrderAmount: 'Order karein — {amount}',
  checkoutClosed: 'Checkout abhi band hai.',
  enterCityForShipping: 'Sheher likhein — delivery charges sahi nazar aayenge.',
  loadingCart: 'Cart load ho raha hai…', orderNumber: 'Order number',
  tax: 'Tax', viewFullCart: 'Poora cart dekhein', undo: 'Wapas laayein',
  pending: 'Intezar mein', confirmed: 'Confirm ho gaya', shipped: 'Parcel nikal gaya',
  delivered: 'Mil gaya', cancelled: 'Cancel ho gaya',
  search: 'Dhoondein', back: 'Wapas', close: 'Band karein', account: 'Account',
  login: 'Login karein', signup: 'Account banayein', logout: 'Logout',
  language: 'Zuban', policies: 'Policies', support: 'Madad',
  save: 'Save karein', cancel: 'Cancel karein', delete: 'Delete karein', edit: 'Badlein',
  add: 'Add karein', next: 'Agla', loading: 'Load ho raha hai…', view: 'Dekhein',
  create: 'Banayein', update: 'Update karein', confirm: 'Confirm karein', yes: 'Haan', no: 'Nahi',
  skipToContent: 'Seedha asal cheez par jayein', password: 'Password',
  createAccount: 'Account banayein', welcomeBack: 'Wapas khush aamdeed',
  overview: 'Khulasa', analytics: 'Reports', products: 'Products', collections: 'Collections (majmooay)',
  inventory: 'Stock', orders: 'Orders', customers: 'Customers', discounts: 'Discounts',
  giftCards: 'Gift cards', newsletter: 'Newsletter', apps: 'Apps', themes: 'Themes',
  settings: 'Settings', yourStores: 'Aapki stores', newStore: 'Nayi store',
  funnel: 'Funnel', cohorts: 'Groups', sell: 'Bechna', marketing: 'Marketing',
  storefront: 'Store ka page', manage: 'Manage karein', theme: 'Theme',
  headerFooter: 'Upar neeche wala hisa', menus: 'Menus', pages: 'Pages', content: 'Content',
  staff: 'Staff', markets: 'Markets', payments: 'Payments', checkoutSettings: 'Checkout settings',
  billing: 'Billing', emailTemplates: 'Email ke namoonay', viewStore: 'Store dekhein',
  allStores: 'Sab stores', developerDocs: 'Developer rehnumai', findPage: 'Page dhoondein…  ( / )',
  filterPages: 'Pages chhantein', expandSidebar: 'Side menu kholein', collapseSidebar: 'Side menu band karein',
  languages: 'Zubanein', defaultLanguage: 'Pehli zuban', accessibility: 'Asani ki settings',
  ownerPortal: 'Owner wala hisa', users: 'Users', plans: 'Plans', pricing: 'Qeematein',
  assignPlan: 'Plan dein', revenue: 'Aamdani', poweredBy: 'Chal raha hai', mainNavigation: 'Asal menu',
};

const dict: Record<Locale, Partial<Record<LabelKey, string>>> = { en, 'ur-Latn': roman, ur };

/** Translate a label; falls back to English, then to the key itself. */
export function t(key: LabelKey, locale: Locale = DEFAULT_LOCALE,
  vars?: Record<string, string | number>): string {
  // dec30-next78: dict['constructor'] / en['constructor'] resolve via the
  // prototype chain to functions, which then reached React as a child.
  const table = Object.prototype.hasOwnProperty.call(dict, locale) ? dict[locale] : en;
  let s = (Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined)
    ?? (Object.prototype.hasOwnProperty.call(en, key) ? en[key] : undefined) ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export const labelKeys = Object.keys(en) as LabelKey[];
export const missingUrduKeys = (): LabelKey[] => labelKeys.filter(k => !ur[k]);

/**
 * Translate a seller-theme chrome label only when it is still the platform
 * default ("Home", "Shop", …). Custom seller wording passes through
 * untouched — content is seller-entered, never auto-translated.
 */
const CHROME_DEFAULTS: Record<string, LabelKey> = {
  home: 'home', shop: 'shop', cart: 'cart', checkout: 'checkout',
  account: 'account', wishlist: 'wishlist', policies: 'policies',
  pages: 'pages', 'track order': 'trackOrder', unsubscribe: 'unsubscribe',
  products: 'products', collections: 'collections', orders: 'orders',
  settings: 'settings', support: 'support',
  overview: 'overview', analytics: 'analytics', funnel: 'funnel', cohorts: 'cohorts',
  sell: 'sell', marketing: 'marketing', storefront: 'storefront', manage: 'manage',
  inventory: 'inventory', customers: 'customers', discounts: 'discounts',
  'gift cards': 'giftCards', newsletter: 'newsletter', 'email templates': 'emailTemplates',
  apps: 'apps', theme: 'theme', themes: 'themes', 'header & footer': 'headerFooter',
  menus: 'menus', content: 'content', staff: 'staff', shipping: 'shipping',
  markets: 'markets', payments: 'payments', 'checkout settings': 'checkoutSettings',
  billing: 'billing', languages: 'languages', accessibility: 'accessibility',
  'view store': 'viewStore', 'all stores': 'allStores', 'developer docs': 'developerDocs',
  users: 'users', plans: 'plans', pricing: 'pricing', revenue: 'revenue',
};
export function translateChromeLabel(label: string, locale: Locale): string {
  // Stored menu/nav labels are not type-guaranteed; an object label must
  // never reach React as a child (that 500s the whole chrome).
  const text = typeof label === 'string' ? label : '';
  if (locale === 'en') return text;
  const lk = text.trim().toLowerCase();
  const key = Object.prototype.hasOwnProperty.call(CHROME_DEFAULTS, lk) ? CHROME_DEFAULTS[lk] : undefined;
  return key ? t(key, locale) : text;
}

export function formatNumber(n: number, locale: Locale = DEFAULT_LOCALE,
  opts?: Intl.NumberFormatOptions): string {
  try { return new Intl.NumberFormat(intlLocale(locale), opts).format(Number(n) || 0); }
  catch { return String(n); }
}

export function formatDate(d: Date | string | number, locale: Locale = DEFAULT_LOCALE,
  opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }): string {
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  try { return new Intl.DateTimeFormat(intlLocale(locale), opts).format(date); }
  catch { return date.toISOString().slice(0, 10); }
}

/**
 * Locale-aware money. Accepts ISO codes and legacy store symbols
 * (Rs/$/€/£); unknown codes fall back to "CODE 1,299". Wrap the result
 * in <bdi> in RTL so prices stay readable (jan batch 19).
 */
export function formatMoneyLocale(amount: number, currency: string,
  locale: Locale = DEFAULT_LOCALE): string {
  const code = ({ Rs: 'PKR', $: 'USD', '€': 'EUR', '£': 'GBP' } as Record<string, string>)[currency]
    || String(currency || 'PKR').toUpperCase();
  try {
    return new Intl.NumberFormat(intlLocale(locale),
      { style: 'currency', currency: code, maximumFractionDigits: code === 'PKR' ? 0 : 2 })
      .format(Number(amount) || 0);
  } catch {
    return `${code} ${formatNumber(amount, locale, { maximumFractionDigits: 2 })}`;
  }
}
