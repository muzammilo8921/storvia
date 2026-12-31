/**
 * Storvia markets — business country vs shopper market.
 *
 * Two different "countries", never mixed:
 * - Business country (seller): decides which payment providers they can
 *   legally connect. Stripe is NOT available to Pakistan-registered
 *   businesses; Pakistan sellers lead with Safepay/PayFast + wallets.
 * - Shopper market (per store): currency, shipping fee, free-over
 *   threshold, COD on/off, delivery estimate, offered payment methods.
 *
 * Checkout follows the shopper's selected market and shows the exact
 * total before Place Order. Server computes all money from product IDs,
 * quantities, and market — client-sent prices are ignored.
 */

import {ALL_COUNTRIES,canonicalCountryCode,currencyCodeOf,isValidCurrency} from './countries';
import {parseStrictNumber,badNumericValue,isOffValue,isOnValue} from './validation';

export type ProviderId = "paypal" | "adyen" | "checkoutcom" | "braintree" | "authorize" | "square" | "verifone" | "worldpay" | "mollie" | "klarna" | "razorpay" | "payu" | "ccavenue" | "cashfree" | "instamojo" | "paytm" | "phonepe" | "upi" | "tabby" | "tamara" | "paytabs" | "telr" | "hyperpay" | "network" | "ccavenue_ae" | "flutterwave" | "paystack" | "dlocal" | "mercadopago" | "pagseguro" | "xendit" | "midtrans" | "hitpay" | "fawry" | "paymob" | "yookassa" | "liqpay" | "tbc" | "bog" | "easypaisa" | "jazzcash" | "raast" | "safepay" | "payfast" | "stripe" | "cod" | "bank_transfer" | "applepay" | "googlepay" | "samsungpay" | "alipay" | "wechatpay" | "grabpay" | "gcash" | "maya" | "ovo" | "dana" | "bkash" | "nagad" | "esewa" | "khalti" | "mpesa" | "pix" | "oxxo" | "boleto" | "ideal" | "bancontact" | "blik" | "twint" | "vipps" | "swish" | "mobilepay" | "mbway" | "bizum";

export const PROVIDER_COUNTRIES: Partial<Record<ProviderId,string>> = {
  paypal:'ALL',
  adyen:'ALL',
  checkoutcom:'ALL',
  braintree:'ALL',
  authorize:'US,CA,GB,AU',
  square:'US,CA,GB,AU,JP,IE,FR,ES',
  verifone:'ALL',
  worldpay:'ALL',
  mollie:'NL,BE,DE,FR,GB,AT,CH,IT,ES,PL,PT,SE,DK,NO,FI,IE',
  klarna:'ALL',
  razorpay:'IN,MY,SG',
  payu:'IN,PL,TR,ZA,CO,MX,BR,AR,CL,PE',
  ccavenue:'IN,AE,SA,SG',
  cashfree:'IN',
  instamojo:'IN',
  paytm:'IN',
  phonepe:'IN',
  upi:'IN',
  tabby:'AE,SA,KW,BH,QA,EG',
  tamara:'AE,SA,KW,BH,QA',
  paytabs:'AE,SA,EG,KW,QA,BH,OM,JO,PK',
  telr:'AE,SA,KW,QA,BH,OM,JO,EG,IN,SG',
  hyperpay:'AE,SA,KW,QA,BH,OM,JO,EG,LB',
  network:'AE,SA,EG,JO,KW,QA,BH,OM',
  ccavenue_ae:'AE,SA,KW,QA,BH,OM',
  flutterwave:'NG,GH,KE,ZA,TZ,UG,RW,ZM,CM,SN,CI,EG,GB,US',
  paystack:'NG,GH,ZA,KE,CI,EG,RW',
  dlocal:'BR,MX,AR,CL,CO,PE,UY,NG,ZA,KE,EG,TR,IN,ID',
  mercadopago:'BR,MX,AR,CL,CO,PE,UY',
  pagseguro:'BR',
  xendit:'ID,PH,VN,TH,MY,SG',
  midtrans:'ID',
  hitpay:'SG,MY,PH,TH,ID,VN,AU,US',
  fawry:'EG',
  paymob:'EG,AE,SA,PK,OM,KW',
  yookassa:'RU',
  liqpay:'UA',
  tbc:'GE',
  bog:'GE',
  easypaisa:'PK',
  jazzcash:'PK',
  raast:'PK',
  safepay:'PK',
  payfast:'PK',
  stripe:'STRIPE',
  cod:'ALL',
  bank_transfer:'ALL',
  applepay:'ALL',
  googlepay:'ALL',
  samsungpay:'ALL',
  alipay:'CN,HK,SG,MY',
  wechatpay:'CN,HK',
  grabpay:'SG,MY,PH,TH,ID,VN',
  gcash:'PH',
  maya:'PH',
  ovo:'ID',
  dana:'ID',
  bkash:'BD',
  nagad:'BD',
  esewa:'NP',
  khalti:'NP',
  mpesa:'KE,TZ,GH,UG',
  pix:'BR',
  oxxo:'MX',
  boleto:'BR',
  ideal:'NL',
  bancontact:'BE',
  blik:'PL',
  twint:'CH',
  vipps:'NO',
  swish:'SE',
  mobilepay:'DK,FI',
  mbway:'PT',
  bizum:'ES',
};
/** Providers a seller can connect, by business country. Extend as needed. */
export const PROVIDERS_BY_BUSINESS_COUNTRY: Record<string, ProviderId[]> = {
  PK: ["safepay", "payfast", "jazzcash", "easypaisa", "raast", "cod", "bank_transfer"],
  AE: ["stripe", "cod", "bank_transfer"],
  US: ["stripe", "bank_transfer"],
  GB: ["stripe", "bank_transfer"],
  // Default for unlisted countries: manual methods always work.
  DEFAULT: ["cod", "bank_transfer"],
};

export function providersForBusinessCountry(country: string): ProviderId[] {
  const c=canonicalCountryCode(country)||''; // unknown country: manual methods only (fail closed)
  // Only methods with a live checkout (or manual COD/bank) are offered for
  // connection. A provider that merely operates in the country but has no
  // Storvia integration (PayPal, Razorpay, JazzCash direct, ...) must not
  // appear as connectable — that would be a fake payment claim.
  return (Object.keys(PROVIDER_COUNTRIES) as ProviderId[]).filter(p=>{
    if(!PROVIDER_META[p]?.liveCheckout)return false;
    const v=PROVIDER_COUNTRIES[p]||'';
    if(v==='ALL')return true;
    if(v==='STRIPE')return STRIPE_COUNTRIES.includes(c);
    return v.split(',').includes(c);
  });
}

/** Does this provider operate for businesses in `businessCountry` at all?
 *  Country eligibility only — says nothing about a live Storvia checkout. */
export function providerInBusinessCountry(provider: ProviderId, businessCountry: string): boolean {
  const c=canonicalCountryCode(businessCountry)||'';
  // dec30-next78: PROVIDER_COUNTRIES['constructor'] is a function and
  // v.split crashed; an unknown provider operates nowhere (fail closed).
  const v=(Object.prototype.hasOwnProperty.call(PROVIDER_COUNTRIES,provider)?PROVIDER_COUNTRIES[provider]:'')??'';
  if(v==='ALL')return true;
  if(v==='STRIPE')return STRIPE_COUNTRIES.includes(c);
  return v.split(',').includes(c);
}

/** Reason keys cannot be saved for this provider. Null = keys may be saved
 *  ("keys-ready"): the seller can store credentials now, but a provider
 *  without liveCheckout still never appears at checkout. */
export function providerKeysUnavailableReason(provider: ProviderId, businessCountry: string): string | null {
  if (providerInBusinessCountry(provider, businessCountry)) return null;
  if (provider === "stripe") return "Stripe isn't available for businesses in your country yet.";
  return "Not available in your country yet.";
}

/** Plain, minimal reason a provider cannot take money at checkout today.
 *  Null = live at checkout. Keys-ready providers are unavailable HERE even
 *  though their keys may be saved (providerKeysUnavailableReason). */
export function providerUnavailableReason(provider: ProviderId, businessCountry: string): string | null {
  if (providersForBusinessCountry(businessCountry).includes(provider)) return null;
  const meta=Object.prototype.hasOwnProperty.call(PROVIDER_META,provider)?PROVIDER_META[provider]:undefined;
  if (meta && !meta.liveCheckout && providerInBusinessCountry(provider, businessCountry)) {
    // Pakistan wallets are real, but only on the Safepay/PayFast hosted
    // pages — there is no direct JazzCash/Easypaisa/Raast integration.
    if (businessCountry.toUpperCase()==="PK" && ["jazzcash","easypaisa","raast"].includes(provider))
      return "Available on Safepay/PayFast hosted checkout, not as a direct connection.";
    return "Keys ready — direct checkout not live yet.";
  }
  if (provider === "stripe") return "Stripe isn't available for businesses in your country yet.";
  return "Not available in your country yet.";
}

export interface Market {
  /** ISO country code shoppers in this market are in, e.g. "PK". */
  country: string;
  currency: string; // ISO, e.g. "PKR"
  shippingFeeMinor: number;
  freeShippingOverMinor: number | null;
  codEnabled: boolean;
  deliveryEstimate: string; // e.g. "2-4 working days"
  /** Connected provider ids offered in this market. */
  paymentMethods: ProviderId[];
  isDefault: boolean;
  /** Market-currency units per 1 base-currency unit (seller-set; 1 = same). */
  exchangeRate?: number;
  /** Tax % override for this market; null/undefined = store tax settings. */
  taxPercent?: number | null;
  /** Prices include tax in this market; null/undefined = store setting. */
  taxInclusive?: boolean | null;
  active?: boolean;
}

/**
 * Default market for existing COD-only stores: nothing breaks, no reset.
 * Pass the store's CURRENT shipping behaviour so backfill never silently
 * changes what shoppers pay.
 */
export function defaultPakistanMarket(current?: {
  shippingFeeMinor: number;
  freeShippingOverMinor: number | null;
}): Market {
  return {
    country: "PK",
    currency: "PKR",
    shippingFeeMinor: current?.shippingFeeMinor ?? 0,
    freeShippingOverMinor: current?.freeShippingOverMinor ?? null,
    codEnabled: true,
    deliveryEstimate: "2-4 working days",
    paymentMethods: ["cod"],
    isDefault: true,
  };
}

export interface CartLine {
  productId: string;
  variantId?: string;
  quantity: number;
  /** Server-looked-up unit price in market currency, minor units. */
  unitPriceMinor: number;
}

export interface CheckoutTotals {
  currency: string;
  subtotalMinor: number;
  shippingMinor: number;
  discountMinor: number;
  totalMinor: number;
  freeShipping: boolean;
  /** Exact cash/card amount the shopper commits to. Always shown pre-order. */
  displayTotal: string;
}

export function computeTotals(args: {
  market: Market;
  lines: CartLine[];
  discountMinor?: number;
}): CheckoutTotals {
  // Defensive: server money code never trusts caller validation.
  for (const l of args.lines) {
    if (!Number.isInteger(l.quantity) || l.quantity <= 0) throw new Error("Invalid quantity");
    if (!Number.isInteger(l.unitPriceMinor) || l.unitPriceMinor < 0) throw new Error("Invalid price");
  }
  const subtotal = args.lines.reduce((sum, l) => sum + l.unitPriceMinor * l.quantity, 0);
  const discount = Math.max(0, Math.min(args.discountMinor ?? 0, subtotal));
  // Rule: free-shipping threshold is checked AFTER discount.
  // Document this in Settings so sellers are not surprised.
  const freeShipping =
    args.market.freeShippingOverMinor !== null &&
    subtotal - discount >= args.market.freeShippingOverMinor;
  const shipping = args.lines.length === 0 || freeShipping ? 0 : args.market.shippingFeeMinor;
  const total = subtotal - discount + shipping;
  return {
    currency: args.market.currency,
    subtotalMinor: subtotal,
    shippingMinor: shipping,
    discountMinor: discount,
    totalMinor: total,
    freeShipping,
    displayTotal: formatMoney(total, args.market.currency),
  };
}

/** Minor-unit exponent per currency. JPY/KRW have none; KWD/BHD/OMR have 3. */
export const CURRENCY_EXPONENT: Record<string, number> = {
  BIF:0,CLP:0,DJF:0,GNF:0,ISK:0,JPY:0,KMF:0,KRW:0,PYG:0,RWF:0,UGX:0,VND:0,VUV:0,XAF:0,XOF:0,XPF:0,
  BHD:3,IQD:3,JOD:3,KWD:3,LYD:3,OMR:3,TND:3,
};
export function currencyExponent(currency: string): number {
  // Canonical first: 'clp' and legacy CLF are zero-decimal CLP, SVC is USD.
  return CURRENCY_EXPONENT[currencyCodeOf(currency)] ?? 2;
}
/** Seller exchange rate bounds: above 0, sane ceiling. Invalid = reject on
 *  save, never silently reset to 1 (that reprices every product 1:1). */
export const MAX_EXCHANGE_RATE=1_000_000;
export const isValidExchangeRate=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=MAX_EXCHANGE_RATE;
export function formatMoney(amountMinor: number, rawCurrency: string): string {
  if (!Number.isFinite(amountMinor)) throw new Error("Invalid amount");
  const currency = currencyCodeOf(rawCurrency)||'PKR';
  const exp = currencyExponent(currency);
  const major = amountMinor / 10 ** exp;
  if (currency === "PKR") {
    // Whole rupees when exact; paisa shown when present so an exact
    // checkout total never rounds.
    if (amountMinor % 100 === 0) return `Rs ${major.toLocaleString("en-PK")}`;
    return `Rs ${major.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${currency} ${major.toFixed(exp)}`;
}

/** Validate a market before save. Returns plain errors, minimal text. */
export function validateMarket(m: Market, connectedProviders: ProviderId[]): string[] {
  const errors: string[] = [];
  if (!canonicalCountryCode(m.country)) errors.push("Pick a country.");
  if (!isValidCurrency(m.currency)) errors.push("Pick a currency.");
  if (m.exchangeRate!=null && !isValidExchangeRate(m.exchangeRate))
    errors.push("Exchange rate must be above 0.");
  if (!Number.isInteger(m.shippingFeeMinor) || m.shippingFeeMinor < 0) errors.push("Shipping fee can't be negative.");
  if (m.freeShippingOverMinor !== null && (!Number.isInteger(m.freeShippingOverMinor) || m.freeShippingOverMinor < 0)) {
    errors.push("Free-shipping amount can't be negative.");
  }
  if (m.paymentMethods.length === 0) errors.push("Pick at least one payment method.");
  for (const method of m.paymentMethods) {
    const meta=Object.prototype.hasOwnProperty.call(PROVIDER_META,method)?PROVIDER_META[method]:undefined;
    if (!meta?.liveCheckout) {
      errors.push(`${meta?.label||method} checkout is not live yet — keys can be saved, but it can't be offered in a market yet.`);
    } else if (method !== "cod" && method !== "bank_transfer" && !connectedProviders.includes(method)) {
      errors.push(`Connect ${meta?.label||method} with live keys before offering it.`);
    }
    if (method === "payfast" && m.currency !== "PKR") errors.push("PayFast takes PKR only.");
    if (method === "safepay" && !["PKR","USD"].includes(m.currency)) errors.push("Safepay takes PKR or USD only.");
  }
  if (m.codEnabled && !m.paymentMethods.includes("cod")) {
    errors.push("COD is on but not in payment methods.");
  }
  if (!m.codEnabled && m.paymentMethods.includes("cod")) {
    errors.push("COD is off but still in payment methods.");
  }
  if (new Set(m.paymentMethods).size !== m.paymentMethods.length) {
    errors.push("Duplicate payment methods.");
  }
  return errors;
}

// --- Settings integration (seller markets + payments) ---------------------
export const PROVIDER_META: Record<ProviderId, {label:string; kind:'online'|'manual'; oauth:boolean; liveCheckout:boolean}> = {
  paypal:{label:'PayPal',kind:'online',oauth:false,liveCheckout:false},
  adyen:{label:'Adyen',kind:'online',oauth:false,liveCheckout:false},
  checkoutcom:{label:'Checkout.com',kind:'online',oauth:false,liveCheckout:false},
  braintree:{label:'Braintree',kind:'online',oauth:false,liveCheckout:false},
  authorize:{label:'Authorize.Net',kind:'online',oauth:false,liveCheckout:false},
  square:{label:'Square',kind:'online',oauth:false,liveCheckout:false},
  verifone:{label:'Verifone / 2Checkout',kind:'online',oauth:false,liveCheckout:false},
  worldpay:{label:'Worldpay',kind:'online',oauth:false,liveCheckout:false},
  mollie:{label:'Mollie',kind:'online',oauth:false,liveCheckout:false},
  klarna:{label:'Klarna',kind:'online',oauth:false,liveCheckout:false},
  razorpay:{label:'Razorpay',kind:'online',oauth:false,liveCheckout:false},
  payu:{label:'PayU',kind:'online',oauth:false,liveCheckout:false},
  ccavenue:{label:'CCAvenue',kind:'online',oauth:false,liveCheckout:false},
  cashfree:{label:'Cashfree',kind:'online',oauth:false,liveCheckout:false},
  instamojo:{label:'Instamojo',kind:'online',oauth:false,liveCheckout:false},
  paytm:{label:'Paytm',kind:'online',oauth:false,liveCheckout:false},
  phonepe:{label:'PhonePe',kind:'online',oauth:false,liveCheckout:false},
  upi:{label:'UPI',kind:'online',oauth:false,liveCheckout:false},
  tabby:{label:'Tabby',kind:'online',oauth:false,liveCheckout:false},
  tamara:{label:'Tamara',kind:'online',oauth:false,liveCheckout:false},
  paytabs:{label:'PayTabs',kind:'online',oauth:false,liveCheckout:false},
  telr:{label:'Telr',kind:'online',oauth:false,liveCheckout:false},
  hyperpay:{label:'HyperPay',kind:'online',oauth:false,liveCheckout:false},
  network:{label:'Network International',kind:'online',oauth:false,liveCheckout:false},
  ccavenue_ae:{label:'CCAvenue Gulf',kind:'online',oauth:false,liveCheckout:false},
  flutterwave:{label:'Flutterwave',kind:'online',oauth:false,liveCheckout:false},
  paystack:{label:'Paystack',kind:'online',oauth:false,liveCheckout:false},
  dlocal:{label:'dLocal',kind:'online',oauth:false,liveCheckout:false},
  mercadopago:{label:'Mercado Pago',kind:'online',oauth:false,liveCheckout:false},
  pagseguro:{label:'PagSeguro',kind:'online',oauth:false,liveCheckout:false},
  xendit:{label:'Xendit',kind:'online',oauth:false,liveCheckout:false},
  midtrans:{label:'Midtrans',kind:'online',oauth:false,liveCheckout:false},
  hitpay:{label:'HitPay',kind:'online',oauth:false,liveCheckout:false},
  fawry:{label:'Fawry',kind:'online',oauth:false,liveCheckout:false},
  paymob:{label:'Paymob',kind:'online',oauth:false,liveCheckout:false},
  yookassa:{label:'YooKassa',kind:'online',oauth:false,liveCheckout:false},
  liqpay:{label:'LiqPay',kind:'online',oauth:false,liveCheckout:false},
  tbc:{label:'TBC Pay',kind:'online',oauth:false,liveCheckout:false},
  bog:{label:'Bank of Georgia Pay',kind:'online',oauth:false,liveCheckout:false},
  easypaisa:{label:'Easypaisa',kind:'online',oauth:false,liveCheckout:false},
  jazzcash:{label:'JazzCash',kind:'online',oauth:false,liveCheckout:false},
  raast:{label:'Raast',kind:'online',oauth:false,liveCheckout:false},
  safepay:{label:'Safepay',kind:'online',oauth:false,liveCheckout:true},
  payfast:{label:'PayFast',kind:'online',oauth:false,liveCheckout:true},
  stripe:{label:'Stripe',kind:'online',oauth:false,liveCheckout:true},
  cod:{label:'Cash on Delivery',kind:'manual',oauth:false,liveCheckout:true},
  bank_transfer:{label:'Bank transfer',kind:'manual',oauth:false,liveCheckout:true},
  applepay:{label:'Apple Pay',kind:'online',oauth:false,liveCheckout:false},
  googlepay:{label:'Google Pay',kind:'online',oauth:false,liveCheckout:false},
  samsungpay:{label:'Samsung Pay',kind:'online',oauth:false,liveCheckout:false},
  alipay:{label:'Alipay',kind:'online',oauth:false,liveCheckout:false},
  wechatpay:{label:'WeChat Pay',kind:'online',oauth:false,liveCheckout:false},
  grabpay:{label:'GrabPay',kind:'online',oauth:false,liveCheckout:false},
  gcash:{label:'GCash',kind:'online',oauth:false,liveCheckout:false},
  maya:{label:'Maya',kind:'online',oauth:false,liveCheckout:false},
  ovo:{label:'OVO',kind:'online',oauth:false,liveCheckout:false},
  dana:{label:'DANA',kind:'online',oauth:false,liveCheckout:false},
  bkash:{label:'bKash',kind:'online',oauth:false,liveCheckout:false},
  nagad:{label:'Nagad',kind:'online',oauth:false,liveCheckout:false},
  esewa:{label:'eSewa',kind:'online',oauth:false,liveCheckout:false},
  khalti:{label:'Khalti',kind:'online',oauth:false,liveCheckout:false},
  mpesa:{label:'M-Pesa',kind:'online',oauth:false,liveCheckout:false},
  pix:{label:'Pix',kind:'online',oauth:false,liveCheckout:false},
  oxxo:{label:'OXXO',kind:'online',oauth:false,liveCheckout:false},
  boleto:{label:'Boleto',kind:'online',oauth:false,liveCheckout:false},
  ideal:{label:'iDEAL',kind:'online',oauth:false,liveCheckout:false},
  bancontact:{label:'Bancontact',kind:'online',oauth:false,liveCheckout:false},
  blik:{label:'BLIK',kind:'online',oauth:false,liveCheckout:false},
  twint:{label:'TWINT',kind:'online',oauth:false,liveCheckout:false},
  vipps:{label:'Vipps',kind:'online',oauth:false,liveCheckout:false},
  swish:{label:'Swish',kind:'online',oauth:false,liveCheckout:false},
  mobilepay:{label:'MobilePay',kind:'online',oauth:false,liveCheckout:false},
  mbway:{label:'MB WAY',kind:'online',oauth:false,liveCheckout:false},
  bizum:{label:'Bizum',kind:'online',oauth:false,liveCheckout:false},
};
export const ALL_PROVIDERS = Object.keys(PROVIDER_META) as ProviderId[];

export const COUNTRIES: {code:string;name:string;currency:string}[] =
 ALL_COUNTRIES.map(c=>({code:c.code,name:c.name,currency:c.currency}));
export const countryName=(code:string)=>{const raw=typeof code==='string'?code:'';const iso=canonicalCountryCode(raw);return COUNTRIES.find(c=>c.code===iso)?.name||raw};
/** Stripe-supported business countries (subset offered in COUNTRIES). */
export const STRIPE_COUNTRIES=['AE','GB','US','CA','AU','SG','DE','FR','NL','JP','AT','BE','BG','HR','CY','CZ','DK','EE','FI','GR','HU','IE','IT','LV','LT','LU','MT','PL','PT','RO','SK','SI','ES','SE','CH','NO','NZ','MX','HK','MY','TH'];
// Extend provider map for listed countries.
for(const c of COUNTRIES){
  if(PROVIDERS_BY_BUSINESS_COUNTRY[c.code])continue;
  PROVIDERS_BY_BUSINESS_COUNTRY[c.code]=STRIPE_COUNTRIES.includes(c.code)
    ?['stripe','cod','bank_transfer']:['cod','bank_transfer'];
}

const isProvider=(v:any):v is ProviderId=>ALL_PROVIDERS.includes(v);
// Strict (next51): shippingFeeMinor:[] free, freeShippingOverMinor:[100]
// free-over-Rs-1, exchangeRate:[2] repriced the market — arrays passed
// the boolean/NaN guard (Number([])=0, Number([2])=2).
const minor=(v:any,max=100_000_000_00)=>{const p=parseStrictNumber(v);return p!==null?Math.min(max,Math.max(0,Math.round(p))):0};

/** Normalize one stored market; returns null for unusable rows. */
export function normalizeMarket(raw:any):Market|null{
  if(!raw||typeof raw!=='object')return null;
  // Name/alias -> ISO canonical; unknown country or currency = unusable
  // row (null), never a guessed market.
  const country=canonicalCountryCode(String(raw.country||''));
  const currency=currencyCodeOf(String(raw.currency||''));
  if(!country||!isValidCurrency(currency))return null;
  const methods=[...new Set((Array.isArray(raw.paymentMethods)?raw.paymentMethods:[]).filter(isProvider))] as ProviderId[];
  const cod=isOnValue(raw.codEnabled);
  // Present-but-invalid money/tax fields: minor()/clamp read them as 0
  // (free shipping / free-over-0 / tax-free override). Inactive market
  // instead — seller re-saves; absent fields keep legacy defaults.
  // dec29-next61: minor units are integers (validateMarket); 0.4 rounded
  // to 0 = free shipping / free-over-0 on every order. A present-invalid
  // exchangeRate (0/negative/huge/wrong-type) likewise stayed active and
  // toMarketMinor repriced 1:1. Both = inactive market, seller re-saves;
  // absent rate keeps legacy 1, fractional rate/taxPercent stay legit.
  const fracMinor=(v:any)=>{const p=parseStrictNumber(v);return p!==null&&!Number.isInteger(p)};
  const corrupt=badNumericValue(raw.shippingFeeMinor)||badNumericValue(raw.freeShippingOverMinor)||badNumericValue(raw.taxPercent)
    ||fracMinor(raw.shippingFeeMinor)||fracMinor(raw.freeShippingOverMinor)
    ||(raw.exchangeRate!=null&&raw.exchangeRate!==''&&!isValidExchangeRate(parseStrictNumber(raw.exchangeRate)));
  const rate=parseStrictNumber(raw.exchangeRate) ?? NaN; // invalid preserved for validateMarket to reject
  return {country,currency,
    shippingFeeMinor:minor(raw.shippingFeeMinor),
    freeShippingOverMinor:raw.freeShippingOverMinor==null?null:minor(raw.freeShippingOverMinor),
    codEnabled:cod,
    deliveryEstimate:String(raw.deliveryEstimate||'').slice(0,80),
    // Only an ABSENT paymentMethods key gets the legacy default; a
    // present empty/corrupt list means no methods, never bank/COD
    // resurrected (validateMarket rejects empty on save).
    paymentMethods:methods.length?methods:(raw.paymentMethods===undefined?(cod?['cod']:['bank_transfer']):[]),
    isDefault:raw.isDefault===true,
    // Preserve an explicitly-sent invalid rate so validateMarket/route can
    // reject it; only a missing rate (legacy rows) defaults to 1.
    exchangeRate:raw.exchangeRate==null?1:rate,
    taxPercent:raw.taxPercent==null?null:Math.min(100,Math.max(0,parseStrictNumber(raw.taxPercent)||0)),
    taxInclusive:typeof raw.taxInclusive==='boolean'?raw.taxInclusive:isOnValue(raw.taxInclusive)?true:isOffValue(raw.taxInclusive)?false:null,
    active:!corrupt&&!isOffValue(raw.active)}; // " FALSE "/"off" market stays off
}

export interface MarketsConfig{businessCountry:string;markets:Market[];configured:boolean}
/**
 * Read markets from the Store.settings blob. Legacy stores (no markets key)
 * get one default market mirroring their current shipping/COD/bank setup,
 * so checkout totals never change until the seller saves markets.
 */
export function marketsFromSettings(settings:any):MarketsConfig{
  const s=settings&&typeof settings==='object'?settings:{};
  const biz=canonicalCountryCode(s.businessCountry)||canonicalCountryCode(s.country)||'PK';
  const stored=(Array.isArray(s.markets)?s.markets:[]).map(normalizeMarket).filter(Boolean) as Market[];
  // Present-but-corrupt markets (non-array, empty, or every entry
  // unusable) must not fabricate the legacy default market below —
  // that re-enabled COD + flat shipping on a configured store.
  if(s.markets!==undefined&&!stored.length){
    const cur=currencyCodeOf(String(s.currency||'Rs'));
    return{businessCountry:biz,configured:true,markets:[{country:biz,
      currency:isValidCurrency(cur)?cur:'PKR',shippingFeeMinor:0,
      freeShippingOverMinor:null,codEnabled:false,deliveryEstimate:'',
      paymentMethods:[],isDefault:true,exchangeRate:1,taxPercent:null,
      taxInclusive:null,active:false}]};
  }
  if(stored.length){
    if(!stored.some(m=>m.isDefault))stored[0].isDefault=true;
    return{businessCountry:biz,markets:stored,configured:true};
  }
  const cur=currencyCodeOf(String(s.currency||'Rs'));const currency=isValidCurrency(cur)?cur:'PKR';
  const methods:ProviderId[]=[];
  // Wrong-type booleans: codEnabled:"false" is OFF (absent = legacy on);
  // bank only on an explicit true.
  if(s.codEnabled===undefined||isOnValue(s.codEnabled))methods.push('cod');
  if(isOnValue(s.bankTransferEnabled))methods.push('bank_transfer');
  // Legacy COD-off + bank-off stays off: no method is offered (checkout
  // closed) until the seller enables one — never silently re-enable COD.
  const feeParsed=s.shippingFee==null?250:parseStrictNumber(s.shippingFee);
  const fee=feeParsed!==null&&feeParsed>=0?feeParsed:250; // invalid stored fee (incl. []/-250 dec29-next59): default, never free
  const freeOver=Math.max(0,parseStrictNumber(s.freeShippingOver)||0); // true/[1] must not become free-over-Rs-1
  return{businessCountry:biz,configured:false,markets:[{
    country:biz,currency,
    shippingFeeMinor:Math.round(fee*10**currencyExponent(currency)),
    freeShippingOverMinor:freeOver>0?Math.round(freeOver*10**currencyExponent(currency)):null,
    codEnabled:methods.includes('cod'),
    deliveryEstimate:String(s.deliveryEstimate||'2-4 business days').slice(0,80),
    paymentMethods:methods,isDefault:true,exchangeRate:1,taxPercent:null,taxInclusive:null,active:true}]};
}
export function marketForCountry(cfg:MarketsConfig,country?:string):Market{
  const all=Array.isArray(cfg?.markets)?cfg.markets.filter(m=>m&&typeof m==='object'):[];
  const active=all.filter(m=>m.active!==false);
  // All markets inactive = seller paused every market; resurrecting
  // them (list=all) kept selling. Return the default/first market
  // inert: no methods, COD off — checkout closes, nothing reprices.
  if(all.length&&!active.length){
    const base=all.find(m=>m.isDefault)||all[0];
    return{...base,active:false,codEnabled:false,paymentMethods:[]};
  }
  const list=active;
  const wanted=canonicalCountryCode(country);
  return (wanted?list.find(m=>m.country===wanted):undefined)
    ||list.find(m=>m.isDefault)||list[0];
}
/** dec30-next102: pricing identity (currency/rate, tax, shipping zone,
 *  COD/payment availability, country-scoped discounts) follows the
 *  chosen market, so a supplied delivery-address country must BE that
 *  market's country when the seller configured markets — otherwise an
 *  API caller picks one country's pricing and delivers to another
 *  (the storefront always sends country = the market's name). Unknown
 *  country fails closed. Empty country (market is the delivery
 *  country) and legacy unconfigured stores are unchanged. */
export function deliveryCountryMismatch(cfg:MarketsConfig,market:Market,country?:string|null):boolean{
  if(!cfg?.configured)return false;
  const raw=String(country||'').trim();
  if(!raw)return false;
  return canonicalCountryCode(raw)!==market.country;
}
/** Base-currency major amount -> market minor units (seller exchange rate). */
export function toMarketMinor(baseMajor:number,market:Market):number{
  // Invalid stored rate (pre-validation legacy) must not zero/negate prices.
  const rate=isValidExchangeRate(market.exchangeRate)?market.exchangeRate!:1;
  return Math.round(Math.max(0,Number(baseMajor)||0)*rate*10**currencyExponent(market.currency));
}
export function minorToMajor(amountMinor:number,currency:string):number{
  return amountMinor/10**currencyExponent(currency);
}
export interface MethodAvailability{provider:ProviderId;label:string;available:boolean;reason:string|null}
/**
 * Every provider, with greyed reason. `connected` = providers with saved
 * credentials (server-verified ids only). Online providers without a live
 * hosted-checkout integration stay unavailable — never a fake pay button.
 */
export function methodAvailability(args:{businessCountry:string;market:Market;connected:ProviderId[];bankReady:boolean}):MethodAvailability[]{
  return ALL_PROVIDERS.map(provider=>{
    const meta=PROVIDER_META[provider];
    let reason:string|null=null;
    const countryReason=providerUnavailableReason(provider,args.businessCountry);
    if(countryReason)reason=countryReason;
    else if(!meta.liveCheckout)reason='Keys ready — direct checkout not live yet.';
    else if(!args.market.paymentMethods.includes(provider))reason=`Not offered in ${countryName(args.market.country)}.`;
    else if(provider==='cod'&&!args.market.codEnabled)reason='COD is off in this market.';
    else if(provider==='bank_transfer'&&!args.bankReady)reason='Bank details not added yet.';
    else if(provider==='payfast'&&args.market.currency!=='PKR')reason='PayFast takes PKR only.';
    else if(provider==='safepay'&&!['PKR','USD'].includes(args.market.currency))reason='Safepay takes PKR or USD only.';
    else if(meta.kind==='online'&&!args.connected.includes(provider))reason='Not connected yet.';
    // Shopper-facing label: hosted pages take cards + local wallets, so
    // say so instead of a bare gateway name shoppers may not recognise.
    const label=provider==='safepay'?'Safepay (card / wallet)'
      :provider==='payfast'?'PayFast (card / wallet)'
      :provider==='stripe'?'Card (Stripe)':meta.label;
    return{provider,label,available:!reason,reason};
  });
}
