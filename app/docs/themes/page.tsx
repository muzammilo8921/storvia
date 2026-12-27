import {DocsShell} from '@/components/docs';
import {buildMetadata} from '@/lib/seo';
// Title omits "Storvia": root template appends "· Storvia" (was duplicated).
export const metadata=buildMetadata({title:'Themes — Developer Docs',description:'Storvia theme structure and settings: colors, fonts, header style, product-card style, corner radius and the nine built-in presets.',path:'/docs/themes'});
export default function Page(){
 return <DocsShell>
  <span className="badge">Themes</span>
  <h1 style={{fontSize:'clamp(28px,7.5vw,40px)',lineHeight:1.12,letterSpacing:-1}}>Theme structure &amp; settings</h1>
  <p style={{lineHeight:1.7}}>Every store has one theme settings object. Nine full presets ship with Storvia
  (Minimal, Bold, Elegant, Fresh, Dark Luxe, Rose, Pulse, Market, Studio) — each sets colors, font, header style, product-card style and corner radius together.
  Sellers then customize any value in <b>Dashboard → Theme</b> with a live preview.</p>

  <h2>Theme settings schema</h2>
  <pre>{`{
  "preset": "zero | minimal | bold | elegant | fresh | luxe | rose | market | studio | custom",
  "primary": "#111827",        // header/footer/announcement
  "accent": "#65a30d",         // buttons, prices, links
  "background": "#ffffff",
  "text": "#111827",
  "font": "Inter, system-ui, sans-serif",
  "headerStyle": "classic | dark | centered | minimal",
  "cardStyle": "soft | sharp | round | flat",
  "radius": 18,                // product-card corner radius (px)
  "announcement": "Free delivery over Rs 5,000",
  "heroTitle": "Welcome to our store",
  "heroText": "Quality products, honest prices.",
  "heroImage": "https://…",
  "currency": "Rs"
}`}</pre>
  <p style={{lineHeight:1.7}}>Themes are <b>server drafts</b>: edits autosave to a draft
  (<code>GET/POST /api/dashboard/:slug/themes</code>, <code>PATCH /themes/:id</code> with
  <code> baseVersion</code> for conflict protection) and the live store is untouched until
  <code> POST /themes/:id/publish</code> applies theme + sections + header/footer atomically,
  backing up the previous live theme (restore from Themes → Backups). The legacy
  <code> POST /api/dashboard/:slug/theme</code> now also saves a draft and returns its id.
  Drafts can be shared with a 7-day preview link (<code>POST /themes/:id/preview-link</code>);
  saving the draft again revokes it. Caps: 20 drafts, 40 sections, 50 blocks per section,
  512 KB per theme document — same on every plan.</p>


  <h2>Theme library, drafts &amp; theme JSON</h2>
  <p style={{lineHeight:1.7}}>In Dashboard → Theme → <b>Themes</b> a seller sees the current
  (published) theme plus draft themes, and can Preview, Publish, Duplicate, Rename, Delete and
  Export each one. Anyone can add a theme there: upload a <b>.zip</b>, upload/paste <b>theme JSON</b>,
  create a blank theme, or copy the built-in <b>AI prompt</b> and let any AI (ChatGPT, Claude…)
  generate the JSON. Imported JSON is validated, saved as a draft and loaded into the editor for
  preview — nothing goes live until Publish. Drafts and the saved-custom-sections library live
  in the store database, so they work on any device.</p>
  <p style={{lineHeight:1.7}}>A Storvia theme file is one JSON object — this is also the
  <code> theme.json</code> expected inside a Storvia theme <b>.zip</b> (a Shopify theme zip is
  converted instead, see below):</p>
  <pre>{`{
  "format": "storvia-theme", "version": 1,
  "name": "My Theme",
  "theme": { ...theme settings schema above... },
  "sections": [
    { "type": "hero", "title": "Welcome", "text": "…", "enabled": true,
      "image": "", "settings": { "buttonText": "Shop now", "buttonLink": "/s/&lt;your-store-slug&gt;/shop" } },
    { "type": "custom", "title": "AI section", "enabled": true,
      "html": "<div style=\"padding:40px\">Welcome to {{store.name}}</div>", "css": "" },
    { "type": "newsletter", "title": "Newsletter", "text": "Get offers first", "enabled": true }
  ],
  "header": { },   // optional, from an exported theme
  "footer": { }    // optional, from an exported theme
}`}</pre>
  <ul style={{lineHeight:2}}>
   <li>Colors must be hex (<code>#65a30d</code>); <code>headerStyle</code> is classic|dark|centered|minimal,
    <code> cardStyle</code> soft|sharp|round|flat, <code>radius</code> 0–40.</li>
   <li>Section <code>type</code> must be a built-in type (see <a href="/docs/sections" style={{display:'inline-flex',alignItems:'center',minHeight:44,padding:'0 4px'}}>Sections</a>); max 40 sections.
    Unknown types or bad colors are rejected with a clear error — the draft is not created.</li>
   <li>Export downloads exactly this format, so an exported theme can be re-imported into any store,
    zipped as <code>theme.json</code>, or handed to an AI/developer to modify.</li>
  </ul>

  <p style={{lineHeight:1.7}}>Button links must be full storefront paths (<code>/s/&lt;your-store-slug&gt;/shop</code>) or
  <code> https://</code> URLs — a bare <code>/shop</code> is not a Storvia route and will 404. Header, footer and
  menus are edited separately in Dashboard → Header &amp; footer / Menus and are not part of the theme JSON.</p>

  <h2>Importing a Shopify theme</h2>
  <p style={{lineHeight:1.7}}>Sellers can upload a Shopify theme <b>.zip</b> in Dashboard → Theme → <b>Themes</b> → “Upload theme .zip”. Both Storvia and Shopify zips become a <b>draft</b> for preview — the live theme never changes until Publish. Zips are capped (25 MB, 2000 files, 50 MB unpacked); unsafe paths and links are rejected, and a theme with no convertible sections imports nothing.
  Storvia is not Shopify and cannot execute Liquid, so the importer is a <b>converter</b>:</p>
  <ol style={{lineHeight:2}}>
   <li>Reads <code>config/settings_data.json</code>, <code>config/settings_schema.json</code> and <code>templates/index.json</code> from the zip.</li>
   <li>Maps each home section to a Storvia section (table below), carrying over headings, text, URL images, collection handles and button labels/links. Other section settings (layout, spacing, per-section colours), hidden blocks, Shopify-hosted image references, other templates, and all Liquid/CSS/JS/locale files are not carried over — the import report lists the skips.</li>
   <li>Applies theme colours and a serif/sans font guess found in the settings (reported separately).</li>
   <li>Reports which sections were mapped, which could not be converted, and notes on everything else that was skipped or needs re-adding (images, featured product, collection slug match).</li>
  </ol>
  <table><thead><tr><th>Shopify section</th><th>Storvia section</th></tr></thead><tbody>
   {[
    ['image-banner','hero'],['slideshow','slideshow'],['banner','banner'],['video','video'],
    ['featured-collection','featured-collection (bound by collection slug)'],
    ['featured-product','featured-product (pick the product again — only the Shopify handle is kept)'],
    ['main-product','products'],['collection-list','collections'],['gallery','gallery'],
    ['rich-text','richtext'],['image-with-text','image-with-text'],
    ['multicolumn','multicolumn'],['logo-list','logo-list'],['newsletter','newsletter'],
    ['collapsible-content','collapsible'],['faq','faq'],['testimonials','testimonials'],
    ['countdown','countdown'],
    ['custom-liquid / custom-html / html','custom (sanitized HTML, Liquid stripped)'],
    ['header / footer / announcement-bar','NOT converted — the draft keeps your current Storvia header/footer/announcement'],
   ].map(([a,b])=><tr key={a}><td><code>{a}</code></td><td>{b}</td></tr>)}
  </tbody></table>
  <p style={{lineHeight:1.7}}>Tip for theme authors: if you design a Shopify theme with these section types and keep headings/text in section
  settings (not hard-coded in Liquid), it will convert cleanly to Storvia.</p>
 </DocsShell>
}
