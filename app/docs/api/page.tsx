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
POST   /api/dashboard/:slug/import-products     product CSV import, preview first (owner/admin)
GET    /api/dashboard/:slug/export-all          full store JSON export (owner/admin, audited)
POST   /api/dashboard/:slug/orders/:id/refund   refund/return (owner/admin)`}</pre>
  <p style={{lineHeight:1.7}}>Auth is an httpOnly JWT cookie after email-OTP verification. Every dashboard query is scoped to the
  store and checked against owner/staff membership. Plain staff handle products/orders/customers only: they cannot change theme, settings, apps, discounts or gift cards, send campaigns, view staff/subscribers, or export CSV (exports are owner/admin and audit-logged). Campaigns are capped per send and per day. Suspended or paused stores take no orders.</p>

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
  (the free plan is a 1-month trial).</p>
  <h2>Product import</h2>
  <p style={{lineHeight:1.7}}><code>POST /api/dashboard/:slug/import-products</code> accepts Storvia CSV
  (same columns as Export) or a Shopify product CSV. Send <code>{`{"csv":"…","preview":true}`}</code> first
  for create/update counts and row errors — nothing is written until you confirm without <code>preview</code>.</p>

  <h2>Security rules for developers</h2>
  <ul style={{lineHeight:2}}>
   <li>Never put secrets in theme/section content — it is public HTML.</li>
   <li>Custom HTML/CSS is sanitized and scoped (see Sections doc).</li>
   <li>Pixel IDs must match each provider&apos;s real format (Meta numbers, TikTok ID, <code>G-</code> GA4, <code>GTM-</code> container) — malformed IDs are rejected on save and never injected.</li>
   <li>All inputs are validated with zod; passwords and OTP codes are hashed; OTPs expire in 10 minutes with attempt limits.</li>
  </ul>
 </DocsShell>
}
