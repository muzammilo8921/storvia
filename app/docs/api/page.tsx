import {DocsShell} from '@/components/docs';
import {buildMetadata} from '@/lib/seo';
// Title omits "Storvia": root template appends "· Storvia" (was duplicated).
export const metadata=buildMetadata({title:'API & data — Developer Docs',description:'Storvia API reference: public storefront endpoints, dashboard endpoints, app gating and pixel integration for store developers.',path:'/docs/api'});
export default function Page(){
 return <DocsShell>
  <span className="badge">API &amp; data</span>
  <h1 style={{fontSize:'clamp(28px,7.5vw,40px)',lineHeight:1.12,letterSpacing:-1}}>API, apps &amp; pixels</h1>

  <h2>Storefront endpoints (public)</h2>
  <table><thead><tr><th>Endpoint</th><th>What it does</th></tr></thead><tbody>
   <tr><td><code>POST /api/s/:slug/checkout</code></td><td>Place a COD order. Body: name, email, phone, address, city, discountCode, giftCardCode, items[]. Prices/stock are re-checked server-side.</td></tr>
   <tr><td><code>POST /api/s/:slug/track</code></td><td>Order status by order number + email.</td></tr>
   <tr><td><code>POST /api/s/:slug/subscribe</code></td><td>Newsletter / notify-me signup for that store.</td></tr>
   <tr><td><code>POST /api/s/:slug/reviews</code></td><td>Submit a product review (only when the Reviews app is installed).</td></tr>
   <tr><td><code>POST /api/s/:slug/abandoned</code></td><td>Capture checkout email + cart (only when the Abandoned Cart app is installed).</td></tr>
   <tr><td><code>POST /api/newsletter</code></td><td>Platform newsletter signup.</td></tr>
   <tr><td><code>POST /api/s/:slug/discount</code> · <code>gift-card</code></td><td>Validate a discount / gift-card code against the cart (server-computed totals).</td></tr>
   <tr><td><code>POST /api/s/:slug/shipping-quote</code></td><td>Shipping quote for the shopper&apos;s market/country.</td></tr>
   <tr><td><code>GET /api/s/:slug/search</code></td><td>Storefront product search suggestions.</td></tr>
   <tr><td><code>POST /api/s/:slug/account</code></td><td>Customer account sign-in / order history for that store.</td></tr>
   <tr><td><code>POST /api/s/:slug/back-in-stock</code> · <code>loyalty</code> · <code>recently-viewed</code> · <code>recover</code> · <code>unsubscribe</code></td><td>App-gated storefront features (only when the matching app is installed).</td></tr>
   <tr><td><code>POST /api/webhooks/payments/:provider</code></td><td>Signed, idempotent payment webhook. Amount/currency must match the server order total exactly.</td></tr>
  </tbody></table>

  <h2>Dashboard endpoints (owner/staff session)</h2>
  <pre>{`GET    /api/dashboard/:slug/products|collections|orders|customers|
       discounts|giftcards|subscribers|pages|posts|reviews|staff|abandoned|apps
POST   /api/dashboard/:slug/<resource>          create
PATCH  /api/dashboard/:slug/<resource>/:id      update
DELETE /api/dashboard/:slug/<resource>/:id      delete
POST   /api/dashboard/:slug/theme               { theme, sections }
POST   /api/dashboard/:slug/theme-import        multipart Shopify theme .zip
POST   /api/dashboard/:slug/settings            store + shipping/tax + pixel IDs
POST   /api/dashboard/:slug/apps                { key, install }
POST   /api/dashboard/:slug/campaign            newsletter email campaign
GET    /api/dashboard/:slug/export-products     CSV download (owner/admin, audited)
GET    /api/dashboard/:slug/export-orders       CSV download (owner/admin, audited)
POST   /api/dashboard/:slug/import-products     product CSV import/migration, preview first (owner/admin)
POST   /api/dashboard/:slug/import-orders       order CSV import/migration, preview first (owner/admin)
GET    /api/dashboard/:slug/export-customers    CSV download (owner/admin, audited)
POST   /api/dashboard/:slug/export-all[?format=zip]  full store export: JSON, or ZIP of CSVs+JSON+manifest (owner/admin, password reauth, audited)
GET    /api/dashboard/:slug/plan-usage          plan/trial state + usage (no feature limits)
POST   /api/dashboard/:slug/markets|payments|shipping-zones|checkout-settings
POST   /api/dashboard/:slug/email-templates|header-footer|menus|meta-pixel
POST   /api/dashboard/:slug/upload              product image upload (type/size checked)
GET    /api/dashboard/:slug/analytics?range=7|30|90|all[&from&to][&compare=prev|year|none]
GET    /api/dashboard/:slug/analytics-funnel?days=7|30|90[&format=csv]
GET    /api/dashboard/:slug/sales-report?type=summary|daily|products|customers|orders|payments|refusals
POST   /api/dashboard/:slug/orders/:id/refund   refund/return (owner/admin)
GET|POST /api/dashboard/:slug/orders/:id/returns  return cases + line-item refund/exchange (owner/admin write)
GET    /api/dashboard/:slug/returns[?status=]    returns queue + pending payouts + report
POST   /api/dashboard/:slug/returns/:caseId/approve|decline|receive|settle
POST   /api/dashboard/:slug/refunds/:id/mark-paid|cancel   COD/bank payout obligation
POST   /api/s/:slug/returns                     customer return request (order no. + email/phone)
PUT    /api/s/:slug/returns                     customer return status`}</pre>
  <p style={{lineHeight:1.7}}>Auth is an httpOnly JWT cookie after email-OTP verification. Every dashboard query is scoped to the
  store and checked against owner/staff membership. Plain staff handle products/orders/customers only: they cannot change theme, settings, apps, discounts or gift cards, send campaigns, view staff/subscribers, or export CSV (exports are owner/admin and audit-logged). Campaigns are capped per send and per day. Suspended or paused stores take no orders.</p>

  <h2>Developer API keys &amp; webhooks</h2>
  <p style={{lineHeight:1.7}}>Create scoped keys in Dashboard → Settings → Developer (owner/admin). The key is shown once;
  only its hash is stored. Send <code>Authorization: Bearer svk_…</code>. A key works only for its own store (600 req/hour).</p>
  <pre>{`GET   /api/v1/:slug/products|orders|customers?take=50&skip=0   (read:* scopes)
GET   /api/v1/:slug/products|orders|customers/:id
PATCH /api/v1/:slug/orders/:id     { status }        (write:orders; cancel in dashboard)
PATCH /api/v1/:slug/products/:id   { price, stock, status }  (write:products)
POST  /api/v1/:slug/orders         { email, name, phone?, address?, city?, items:[{productId, variantId?, quantity}] }  (write:orders)
POST  /api/v1/:slug/products       { title, price, stock?, sku?, image?, status? }  (write:products)`}</pre>
  <p style={{lineHeight:1.7}}>Every POST must send an <code>Idempotency-Key</code> header (a unique random
  string per request). Retrying with the same key and same body replays the stored response
  (<code>Idempotency-Replayed: true</code>) and never creates a duplicate order or product; the same key
  with a different body is rejected (422), and a key still in flight returns 409 — retry with the same
  key, never a new one for the same order. Keys expire after 24 hours. API orders are priced from the
  catalogue (client prices are ignored), stock is decremented atomically, and the order starts
  <code>pending</code>/<code>pending</code> payment with no shipping, tax or discount applied — collect
  payment and fulfil from the dashboard as usual.</p>
  <p style={{lineHeight:1.7}}>Responses are allowlisted DTOs, never raw database rows: gift-card codes, checkout
  idempotency keys, payment references, internal order timeline/notes/tags and customer notes/wishlist/session
  fields are never returned. <code>read:orders</code>/<code>read:customers</code> do include customer contact and
  delivery details — scope keys narrowly. Order status changes stamp delivery time and the order timeline;
  cancelling, reactivating, refunded/returned and draft orders stay dashboard-only. Products with variants
  price and stock per variant, so API price/stock writes on them are rejected (409) instead of silently doing
  nothing — status changes still work. Product writes obey the paused-plan read-only gate; reads and order
  fulfilment do not. Repeated failed key attempts are rate-limited per IP.</p>
  <p style={{lineHeight:1.7}}>Webhooks (same page) POST JSON for <code>order.created/updated/refunded</code>, <code>return.requested/updated</code>, <code>refund.created/paid</code>,
  <code>product.created/updated/deleted</code> and <code>customer.created</code>, signed with
  <code>X-Storvia-Signature: t=&lt;unix&gt;,v1=HMAC_SHA256(secret, &quot;t.body&quot;)</code>.
  Verify in constant time and reject timestamps older than 5 minutes. Non-2xx deliveries retry with
  backoff (6 attempts) and appear in the delivery log; endpoints failing 25 times are disabled.</p>

  <h2>Apps gating</h2>
  <p style={{lineHeight:1.7}}>Installed apps are stored per store. Features check the install state before rendering or accepting data —
  uninstalling an app turns the feature off everywhere instantly:</p>
  <table><thead><tr><th>App key</th><th>Gates</th></tr></thead><tbody>
   {[
    ['reviews','Review list/form on product pages + review API'],
    ['wishlist','Wishlist button, nav link and /wishlist page'],
    ['loyalty','Points badge + points earned at checkout (1 pt per Rs 100)'],
    ['abandoned','Checkout email capture + recovery emails in Dashboard → Apps'],
    ['freeshipping','Free-shipping progress bar in header, cart, drawer and checkout'],
    ['recently','Recently-viewed row on product pages'],
    ['countdown','Sale banner on storefront'],
    ['whatsapp','Floating WhatsApp button (store phone)'],
    ['backinstock','Notify-me form on sold-out products'],
    ['quickbuy','Sticky buy bar on product pages'],
   ].map(([a,b])=><tr key={a}><td><code>{a}</code></td><td>{b}</td></tr>)}
  </tbody></table>

  <h2>Pixels</h2>
  <p style={{lineHeight:1.7}}>Sellers paste Meta Pixel, TikTok Pixel, GA4 and GTM IDs in Dashboard → Settings.
  IDs are validated, injected only on that store’s storefront, and events fire automatically:
  <code>PageView</code> on load and SPA navigation, <code>ViewContent</code> on product pages,
  <code>AddToCart</code>, <code>InitiateCheckout</code>, and <code>Purchase</code> /
  <code>CompletePayment</code> / GA4 <code>purchase</code> once on the order-confirmation page with value + currency.
  Add GA4 in one place only — the GA4 field or inside GTM, not both. Apps and pixels are included on every plan
  (first month free, then Growth Rs 1,499/month or Pro Rs 3,499/month).</p>
  <h2>Payments — what is live</h2>
  <p style={{lineHeight:1.7}}>Checkout payment methods are resolved server-side; a method the store has not
  enabled is rejected, never silently switched. <b>Live today:</b> Cash on Delivery, bank transfer, Safepay and
  PayFast hosted checkout when the seller connects complete merchant keys (Pakistan), and Stripe hosted checkout
  when the seller connects their own Stripe account (Stripe-supported countries only — not Pakistan-registered
  businesses). Direct JazzCash/Easypaisa/Raast connections are keys-saved only: shoppers are never offered a
  method that cannot take payment. Sellers buy their Storvia plan (Growth Rs 1,499/month or Pro Rs 3,499/month,
  same features, after the free first month) in <b>Settings → Billing</b> — the only billing route. Plan payment from Pakistan is not confirmed yet. Each account owns one store.</p>

  <h2>CSV import / export / migration</h2>
  <p style={{lineHeight:1.7}}>Products, customers and orders each export to a CSV that re-imports
  losslessly (one row per variant / line item), and each import accepts Storvia, Shopify and
  WooCommerce files. Send <code>{`{"csv":"…","preview":true}`}</code> first: the preview reports the
  detected source, create/update/skip counts, variant/image/item counts, a sample, per-row errors and
  warnings for source data Storvia has no field for (e.g. cost, HS code) — nothing is written until you
  confirm without <code>preview</code>. <code>duplicatePolicy</code> is <code>update</code> or <code>skip</code>;
  product imports also accept <code>partial:true</code> (only columns present are written).
  Shopify variant/image rows are grouped by handle and WooCommerce variations by parent SKU, so no
  variant or image is silently dropped. Order imports dedupe by order number, keep the original date,
  link/create the customer, and never reduce stock unless <code>decrementStock:true</code> is sent.
  Customer import is <code>POST /api/dashboard/:slug/crm</code> with <code>action:"import-preview"</code> /
  <code>action:"import"</code>. All imports/exports are owner/admin and audit-logged.</p>

  <h2>Security rules for developers</h2>
  <ul style={{lineHeight:2}}>
   <li>Never put secrets in theme/section content — it is public HTML.</li>
   <li>Custom HTML/CSS is sanitized and scoped (see Sections doc).</li>
   <li>Pixel IDs must match each provider&apos;s real format (Meta numbers, TikTok ID, <code>G-</code> GA4, <code>GTM-</code> container) — malformed IDs are rejected on save and never injected.</li>
   <li>All inputs are validated with zod; passwords and OTP codes are hashed; OTPs expire in 10 minutes with attempt limits.</li>
  </ul>
 </DocsShell>
}
