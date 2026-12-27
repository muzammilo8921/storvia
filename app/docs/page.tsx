import Link from 'next/link';
import {DocsShell} from '@/components/docs';
import {buildMetadata} from '@/lib/seo';
// Title omits "Storvia": root template appends "· Storvia" (was duplicated).
export const dynamic='force-static';
export const metadata=buildMetadata({title:'Developer Docs',description:'Build themes and sections for Storvia stores: theme settings, section types, storefront and dashboard APIs, apps and pixels.',path:'/docs'});
export default function Page(){
 return <DocsShell>
  {/* dec27-silent zohaib4: footer "Developer docs" landed unlabelled;
      name the page + give sellers an exit (mirrors /blog signpost).
      zohaib5: exit goes to pricing — header already shows the one
      Start free month CTA on this screen, no duplicate. */}
  <p style={{fontSize:12,fontWeight:800,letterSpacing:2,textTransform:'uppercase',color:'#4d7c0f',margin:'0 0 8px'}}>Developer docs</p>
  <h1 style={{fontSize:'clamp(30px,8vw,44px)',lineHeight:1.1,letterSpacing:-1.5}}>Build themes &amp; sections for Storvia</h1>
  <p style={{fontSize:18,lineHeight:1.7}}>A theme is <b>settings + sections</b> — never server code. Products, prices and stock come live from your dashboard; the theme only decides how they look.</p>
  <p className="muted">Selling instead? <Link href="/#pricing" style={{color:'#4d7c0f',fontWeight:700,display:'inline-block',padding:'11px 2px',margin:'-11px -2px'}}>See pricing →</Link></p>


  <h2>How a storefront is assembled</h2>
  <pre>{`Store (dashboard)
 ├─ theme       colors, fonts, hero
 ├─ sections[]  ordered home sections
 ├─ products[]  title, price, stock…
 ├─ collections[] title, slug
 └─ settings    shipping, COD, pixels
        ↓ live at /s/<store-slug>`}</pre>

  <h2>Data available to a theme</h2>
  <table><thead><tr><th>Variable</th><th>Fields</th></tr></thead><tbody>
   <tr><td><code>store</code></td><td>name, slug, category, description</td></tr>
   <tr><td><code>theme</code></td><td>primary, accent, background, text, font, announcement, heroTitle, heroText, heroImage, currency, preset, headerStyle, cardStyle, radius</td></tr>
   <tr><td><code>product</code></td><td>id, title, slug, description, price, compareAt, image, stock, sku, featured, variants[], collection</td></tr>
   <tr><td><code>collection</code></td><td>title, slug, description, image</td></tr>
   <tr><td><code>cart</code></td><td>items (productId, variantId, title, price, quantity), subtotal</td></tr>
   <tr><td><code>settings</code></td><td>shippingFee, freeShippingOver, taxPercent, codEnabled, currency, metaPixelId, tiktokPixelId, gaId, gtmId</td></tr>
  </tbody></table>

  <h2>Product sync, step by step</h2>
  <ol style={{lineHeight:2}}>
   <li>Seller adds/edits a product in <b>Dashboard → Products</b> (price, stock, variants, collection, featured flag).</li>
   <li>Sections of type <code>products</code> show the newest active products; <code>featured</code> shows products ticked “Featured”.</li>
   <li>A <code>featured-collection</code> section binds to one collection by <code>collectionSlug</code> — every product the seller puts in that collection appears automatically.</li>
   <li>Draft products never appear. Stock changes at checkout are reflected immediately (sold-out state, variant stock).</li>
  </ol>

  <h2>Platform features (all plans)</h2>
  <p style={{lineHeight:1.7}}>Every feature is included on every plan. Your <b>first month is free</b> —
  after that, Growth is <b>Rs 1,499/month</b> or Pro is <b>Rs 3,499/month</b> (same features — Growth costs less), bought in
  <b> Settings → Billing</b> (the only billing route). Plan payment from Pakistan is not confirmed yet.
  Each account owns <b>one store</b>.</p>
  <ul style={{lineHeight:2}}>
   <li><b>Selling:</b> products with variants, collections, discounts, gift cards, inventory, orders + refunds, customers, CSV import/export.</li>
   <li><b>Checkout &amp; payments:</b> Cash on Delivery and bank transfer work today. Safepay and PayFast hosted checkout work when the seller connects complete merchant keys (Pakistan; cards plus JazzCash/Easypaisa/Raast on their hosted pages when the merchant account enables them). Stripe hosted checkout works for supported-country sellers (not Pakistan). Direct JazzCash/Easypaisa/Raast connections are keys-saved only — shoppers are never offered a method that cannot take payment, and orders are marked paid only by signed provider webhooks.</li>
   <li><b>Markets:</b> per-country currency, shipping and payment options (Dashboard → Settings → Markets / Payments / Shipping / Taxes), plus custom domains (Settings → Domains).</li>
   <li><b>Storefront:</b> themes + section editor, header/footer and menu editors, pages, blog, policies, search, wishlist, customer accounts, order tracking, newsletter + campaigns, email templates.</li>
   <li><b>Growth:</b> analytics (sales, funnel, cohorts), apps marketplace, Meta/TikTok/GA4/GTM pixels, staff roles, support tickets.</li>
  </ul>
  <h2>Honest limits</h2>
  <ul style={{lineHeight:2}}>
   <li>Shopify themes are <b>converted</b>, not run — Liquid and theme JavaScript never execute; custom sections are sanitized HTML/CSS only.</li>
   <li>Draft themes and the saved-custom-sections library live in the store database (per store, any device); only publishing changes the live storefront.</li>
   <li>Shopify/WooCommerce CSV imports group variant and image rows by handle/SKU and preview create/update/skip counts, per-row errors and warnings for fields Storvia has no equivalent for (e.g. cost, HS code) before anything is written — check the preview, then the imported products, before selling.</li>
   <li>Digital downloads, bundles, subscriptions (manual renewal — buyer pays each cycle, no automatic card charge), pre-orders and memberships are in Dashboard → Digital &amp; subscriptions.</li>
  </ul>

  <h2>Start here</h2>
  <div className="grid grid3">
   <Link className="card" href="/docs/themes"><h3>Themes</h3><p className="muted">Presets, settings schema, importing a Shopify theme zip.</p></Link>
   <Link className="card" href="/docs/sections"><h3>Sections</h3><p className="muted">Built-in section types, custom HTML/CSS sections, section schema.</p></Link>
   <Link className="card" href="/docs/api"><h3>API &amp; data</h3><p className="muted">Endpoints, apps gating, pixels, security rules.</p></Link>
  </div>
 </DocsShell>
}
