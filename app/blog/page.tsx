import Link from 'next/link';
import {DocsShell} from '@/components/docs';
import {buildMetadata} from '@/lib/seo';
// Title omits "Storvia": the root layout template appends "· Storvia"
// (previously rendered "...build a theme for Storvia · Storvia", and the
// page had no description/canonical/OG at all).
export const metadata=buildMetadata({
 title:'Blog — Developer guide: build a theme',
 description:'How to build a theme for Storvia and how products sync into it: settings plus sections, your own sections, coming from Shopify, and apps and pixels.',
 path:'/blog',
 keywords:['Storvia blog','build a theme','theme sections','Shopify theme import','developer guide'],
});
export default function Page(){
 return <DocsShell>
  <span className="badge">Blog · Developer guide</span>
  <h1 style={{fontSize:'clamp(28px,7.5vw,42px)',lineHeight:1.15,letterSpacing:-1.2}}>How to build a theme for Storvia (and how products sync into it)</h1>
  <p className="muted">For developers and store owners who want their own look — without touching server code.</p>

  <h2>1. A Storvia theme is settings + sections</h2>
  <p style={{lineHeight:1.8}}>Unlike Shopify’s Liquid, a Storvia theme never runs code. It is a settings object (colors, fonts,
  header style, card style, hero) plus an ordered list of sections. Pick one of the six built-in themes in
  <b> Dashboard → Theme</b>, then customize every value with a live preview.</p>

  <h2>2. Products sync automatically</h2>
  <p style={{lineHeight:1.8}}>There is no product import into a theme. The storefront reads the same database as the dashboard:
  add a product, change a price, sell out a variant — the theme shows it instantly. Use a <b>featured-collection</b> section
  bound to a collection slug to control exactly which products appear on the home page, and tick “Featured” on products for the
  featured row. Full details: <Link href="/docs" style={{color:'#6d28d9',fontWeight:700}}>Developer Docs</Link>.</p>

  <h2>3. Build your own sections</h2>
  <p style={{lineHeight:1.8}}>Need something unique? Dashboard → Theme → “Build your own section” accepts your HTML and CSS.
  Scripts are stripped and CSS is scoped to your section, so you can design freely without breaking the store.
  Section schema and examples: <Link href="/docs/sections" style={{color:'#6d28d9',fontWeight:700}}>Sections doc</Link>.</p>

  <h2>4. Coming from Shopify?</h2>
  <p style={{lineHeight:1.8}}>Upload your Shopify theme .zip in Dashboard → Theme. Storvia converts its sections, headings,
  colors and fonts into a Storvia theme and reports anything it could not convert (Liquid itself cannot run here).
  Mapping table: <Link href="/docs/themes" style={{color:'#6d28d9',fontWeight:700}}>Themes doc</Link>.</p>

  <h2>5. Apps and pixels</h2>
  <p style={{lineHeight:1.8}}>Reviews, wishlist, loyalty points, abandoned-cart emails and more are one-click apps in
  Dashboard → Apps — installing turns the feature on, uninstalling turns it off. Meta/TikTok/Google pixel IDs go in
  Dashboard → Settings and fire PageView, ViewContent and Purchase events automatically.
  See <Link href="/docs/api" style={{color:'#6d28d9',fontWeight:700}}>API &amp; data</Link>.</p>

  <div className="card" style={{textAlign:'center',padding:36,marginTop:36}}>
   <h2 style={{marginTop:0}}>Ready to build?</h2>
   <p className="muted">Create a free store and open Dashboard → Theme.</p>
   <Link className="btn" href="/signup">Start free</Link>
  </div>
 </DocsShell>
}
