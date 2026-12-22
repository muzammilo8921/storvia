/**
 * Agent 109 — Urdu / English labels (minimal i18n).
 * No dependency, no DB change. English is the source of truth; Urdu (ur)
 * covers the core chrome labels only (nav, auth, owner, storefront,
 * checkout, common actions/status). Anything missing falls back to English,
 * so pages can adopt keys one by one without breaking.
 * Usage (server or client):  import {t} from '@/lib/i18n'; t('orders', locale)
 * Client toggle + hook: components/language-toggle.tsx (persists choice in
 * localStorage + `storvia-locale` cookie, sets <html lang/dir>).
 */
export type Locale = 'en' | 'ur';
export const LOCALES: Locale[] = ['en', 'ur'];
export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_COOKIE = 'storvia-locale';
export const localeDir = (l: Locale): 'ltr' | 'rtl' => (l === 'ur' ? 'rtl' : 'ltr');
export const localeName: Record<Locale, string> = { en: 'English', ur: 'اردو' };

export function resolveLocale(v: string | null | undefined): Locale {
  return v === 'ur' ? 'ur' : 'en';
}

const en = {
  // common actions
  save: 'Save', cancel: 'Cancel', delete: 'Delete', edit: 'Edit', add: 'Add',
  search: 'Search', back: 'Back', next: 'Next', close: 'Close', loading: 'Loading…',
  view: 'View', create: 'Create', update: 'Update', confirm: 'Confirm', yes: 'Yes', no: 'No',
  // auth / account
  login: 'Log in', signup: 'Sign up', logout: 'Log out', email: 'Email',
  password: 'Password', name: 'Name', forgotPassword: 'Forgot password?',
  createAccount: 'Create account', welcomeBack: 'Welcome back',
  // seller dashboard nav
  overview: 'Overview', analytics: 'Analytics', products: 'Products',
  collections: 'Collections', inventory: 'Inventory', orders: 'Orders',
  customers: 'Customers', discounts: 'Discounts', giftCards: 'Gift cards',
  newsletter: 'Newsletter', apps: 'Apps', themes: 'Themes', settings: 'Settings',
  yourStores: 'Your stores', newStore: 'New store', support: 'Support',
  // owner panel
  ownerPortal: 'Owner portal', allStores: 'All stores', users: 'Users',
  plans: 'Plans', pricing: 'Pricing', assignPlan: 'Assign plan', revenue: 'Revenue',
  // storefront / checkout
  home: 'Home', shop: 'Shop', cart: 'Cart', checkout: 'Checkout',
  addToCart: 'Add to cart', buyNow: 'Buy now', placeOrder: 'Place order',
  orderPlaced: 'Order placed', cashOnDelivery: 'Cash on delivery',
  price: 'Price', quantity: 'Quantity', total: 'Total', subtotal: 'Subtotal',
  shipping: 'Shipping', address: 'Address', phone: 'Phone', city: 'City',
  // order status
  pending: 'Pending', confirmed: 'Confirmed', shipped: 'Shipped',
  delivered: 'Delivered', cancelled: 'Cancelled',
} as const;

export type LabelKey = keyof typeof en;

const ur: Partial<Record<LabelKey, string>> = {
  save: 'محفوظ کریں', cancel: 'منسوخ کریں', delete: 'حذف کریں', edit: 'ترمیم کریں', add: 'شامل کریں',
  search: 'تلاش کریں', back: 'واپس', next: 'اگلا', close: 'بند کریں', loading: 'لوڈ ہو رہا ہے…',
  view: 'دیکھیں', create: 'بنائیں', update: 'اپ ڈیٹ کریں', confirm: 'تصدیق کریں', yes: 'ہاں', no: 'نہیں',
  login: 'لاگ ان کریں', signup: 'سائن اپ کریں', logout: 'لاگ آؤٹ کریں', email: 'ای میل',
  password: 'پاس ورڈ', name: 'نام', forgotPassword: 'پاس ورڈ بھول گئے؟',
  createAccount: 'اکاؤنٹ بنائیں', welcomeBack: 'خوش آمدید',
  overview: 'جائزہ', analytics: 'تجزیات', products: 'مصنوعات',
  collections: 'کلیکشنز', inventory: 'انوینٹری', orders: 'آرڈرز',
  customers: 'گاہک', discounts: 'رعایتیں', giftCards: 'گفٹ کارڈز',
  newsletter: 'نیوز لیٹر', apps: 'ایپس', themes: 'تھیمز', settings: 'ترتیبات',
  yourStores: 'آپ کی دکانیں', newStore: 'نئی دکان', support: 'سپورٹ',
  ownerPortal: 'مالک کا پورٹل', allStores: 'تمام دکانیں', users: 'صارفین',
  plans: 'پلانز', pricing: 'قیمتیں', assignPlan: 'پلان تفویض کریں', revenue: 'آمدنی',
  home: 'ہوم', shop: 'دکان', cart: 'ٹوکری', checkout: 'چیک آؤٹ',
  addToCart: 'ٹوکری میں شامل کریں', buyNow: 'ابھی خریدیں', placeOrder: 'آرڈر کریں',
  orderPlaced: 'آرڈر ہو گیا', cashOnDelivery: 'ڈیلیوری پر نقد ادائیگی',
  price: 'قیمت', quantity: 'مقدار', total: 'کل', subtotal: 'ذیلی کل',
  shipping: 'ترسیل', address: 'پتہ', phone: 'فون', city: 'شہر',
  pending: 'زیر التوا', confirmed: 'تصدیق شدہ', shipped: 'بھیج دیا گیا',
  delivered: 'ڈیلیور ہو گیا', cancelled: 'منسوخ',
};

const dict: Record<Locale, Partial<Record<LabelKey, string>>> = { en, ur };

/** Translate a label; falls back to English, then to the key itself. */
export function t(key: LabelKey, locale: Locale = DEFAULT_LOCALE): string {
  return dict[locale][key] ?? en[key] ?? key;
}
