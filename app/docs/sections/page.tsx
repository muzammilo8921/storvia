import {DocsShell} from '@/components/docs';
import {buildMetadata} from '@/lib/seo';
// Title omits "Storvia": root template appends "· Storvia" (was duplicated).
export const metadata=buildMetadata({title:'Sections — Developer Docs',description:'Storvia section development: the ordered home-page section types, their settings, and how to combine built-ins or write a custom section.',path:'/docs/sections'});
export default function Page(){
 return <DocsShell>
  <span className="badge">Sections</span>
  <h1 style={{fontSize:'clamp(28px,7.5vw,40px)',lineHeight:1.12,letterSpacing:-1}}>Section development</h1>
  <p style={{lineHeight:1.7}}>The home page is an ordered array of sections. Sellers add, remove, reorder, enable/disable and edit them in
  Dashboard → Theme. Developers ship new looks by combining built-in types or writing a custom section.</p>

  <h2>Section schema</h2>
  <pre>{`{
  "id": "hero",                 // unique within the store
  "type": "hero",               // see types below
  "title": "Hero",
  "text": "Supporting text",
  "enabled": true,
  "image": "https://…",         // banner / slideshow
  "collectionSlug": "shoes",    // featured-collection binding
  "html": "<h2>Hi</h2>",        // custom sections only
  "css": "h2{color:#65a30d}",   // custom sections only, auto-scoped
  "settings": { }               // free-form string settings
}`}</pre>

  <h2>Built-in section types</h2>
  <table><thead><tr><th>Type</th><th>Renders</th><th>Settings used</th></tr></thead><tbody>
   {[
    ['hero','Full-width banner with theme hero title/text/image','theme hero fields'],
    ['banner / slideshow','Image banner with title, text, Shop button','title, text, image'],
    ['featured','Featured products (falls back to newest)','title, text'],
    ['products','Newest active products + View all','title, text'],
    ['featured-collection','Products of one collection, live-synced','title, text, collectionSlug'],
    ['collections','Collection cards linking to filtered shop','title, text'],
    ['richtext / text','Centered heading + paragraph','title, text'],
    ['multicolumn','3-column feature cards, one “Heading — text” per line','title, text lines'],
    ['testimonials','Review-style cards, one “Name — quote” per line','title, text lines'],
    ['faq','Accordion, one “Question — answer” per line','title, text lines'],
    ['countdown','Sale banner','title, text'],
    ['logo-list','Brand/partner logo row, one “Name | image URL” per line','title, text lines'],
    ['newsletter','Email subscribe form (saved to subscribers)','title, text'],
    ['video','YouTube or Vimeo video with heading','title, settings.videoUrl'],
    ['image-with-text','Image beside heading, text and button','title, text, image'],
    ['gallery','Photo grid, one image per block','title, blocks'],
    ['collapsible','Expandable rows (shipping, returns, size guide)','title, text lines / blocks'],
    ['featured-product','One product, big','title, settings product'],
    ['custom','Your own HTML + scoped CSS','html, css'],
   ].map(([a,b,c])=><tr key={a}><td><code>{a}</code></td><td>{b}</td><td>{c}</td></tr>)}
  </tbody></table>

  <h2>Custom sections (build your own)</h2>
  <p style={{lineHeight:1.7}}>In Dashboard → Theme → “Build your own section”, a seller (or you, for a client) writes HTML and CSS:</p>
  <pre>{`HTML:  <div class="promo"><h2>Ramadan Sale</h2><p>Up to 40% off</p>
       <a href="/s/my-store/shop">Shop now</a></div>
CSS:   .promo{background:#111827;color:#fff;padding:48px;border-radius:20px;text-align:center}
       .promo a{color:#fbbf24;font-weight:700}`}</pre>

  <h2>Custom sections from any AI</h2>
  <p style={{lineHeight:1.7}}>Sellers do not need a developer: Dashboard → Theme → Add section →
  <b> Custom section (AI / code)</b>. The section settings include a <b>Copy AI prompt</b> button —
  paste that prompt into ChatGPT, Claude or any AI, describe the section, then paste the HTML it
  returns (or upload an <b>.html</b> file). It previews live, can be named, dragged, hidden,
  duplicated and deleted like any section, and renders on the storefront after Save/Publish.
  <b> Save to My custom sections</b> keeps it in a reusable library in the Add-section picker
  (stored in your store database, available on any device).</p>
  <ul style={{lineHeight:2}}>
   <li>Ask the AI for ONE self-contained HTML block with inline <code>style="…"</code> attributes —
    no JavaScript, no external files. A pasted <code>&lt;style&gt;</code> block is moved into the
    section&apos;s CSS box automatically; scripts/iframes are removed and the editor says so.</li>
   <li>Variables replaced at render (editor preview and storefront):
    <code>{' {{store.name}} '}</code> = store name, <code>{' {{store.currency}} '}</code> = currency symbol.</li>
   <li>Mobile-friendly markup (flex/grid with wrap, max-width container) looks right on phones and desktop.</li>
  </ul>

  <h3>Security rules (enforced server-side)</h3>
  <ul style={{lineHeight:2}}>
   <li><code>&lt;script&gt;</code>, <code>&lt;iframe&gt;</code>, forms, embeds and SVG are removed.</li>
   <li>Event handlers (<code>onclick</code>…) and <code>javascript:</code> URLs are stripped.</li>
   <li>CSS is automatically scoped to the section (selectors are prefixed), <code>@import</code> is removed — your styles cannot break the rest of the store.</li>
   <li>Custom sections are re-sanitized on save <i>and</i> on render.</li>
  </ul>
  <p style={{lineHeight:1.7}}>Link to products/collections with normal URLs: <code>/s/&lt;slug&gt;/shop</code>,
  <code>/s/&lt;slug&gt;/collections/shoes</code>, <code>/s/&lt;slug&gt;/product/&lt;id&gt;</code>.</p>
 </DocsShell>
}
