import Link from 'next/link';
import {DocsShell} from '@/components/docs';
import {buildMetadata} from '@/lib/seo';
import {prisma} from '@/lib/prisma';
export const revalidate=3600;
// Title omits "Storvia": the root layout template appends "· Storvia"
// (previously rendered "...build a theme for Storvia · Storvia", and the
// page had no description/canonical/OG at all).
export const metadata=buildMetadata({
 title:'Blog — Developer guide: build a theme',
 description:'How to build a theme for Storvia and how products sync into it: settings plus sections, your own sections, coming from Shopify, and apps and pixels.',
 path:'/blog',
 keywords:['Storvia blog','build a theme','theme sections','Shopify theme import','developer guide'],
});
export default async function Page(){
 const posts=(await (prisma as any).platformPost?.findMany({where:{published:true},orderBy:{createdAt:'desc'},take:30})?.catch(()=>[]))??[];
 return <DocsShell>
  {posts.length>0&&<><p style={{fontSize:'clamp(28px,7vw,40px)',fontWeight:800,letterSpacing:-1.2,margin:'0 0 6px'}}>Latest posts</p>
  <div className="grid" style={{gridTemplateColumns:'repeat(auto-fill,minmax(min(260px,100%),1fr))',margin:'18px 0 36px'}}>
   {posts.map((post:any)=><Link key={post.id} href={`/blog/${post.slug}`} className="card" style={{padding:0,overflow:'hidden',display:'block'}}>
    {post.image&&<img src={post.image} alt={post.title} loading="lazy" style={{width:'100%',height:150,objectFit:'cover',display:'block'}}/>}
    <div style={{padding:18}}><b style={{fontSize:17,lineHeight:1.35}}>{post.title}</b>
    {post.excerpt&&<p className="muted" style={{margin:'8px 0 0',lineHeight:1.6}}>{post.excerpt}</p>}
    <p className="muted" style={{fontSize:13,marginTop:10}}>{post.createdAt.toLocaleDateString()}{post.tags?` · ${post.tags}`:''}</p></div>
   </Link>)}
  </div></>}
  {/* dec27-silent4: footer "Blog" landed on an unlabelled developer
      guide; name the page so visitors know where they are. */}
  <p style={{fontSize:12,fontWeight:800,letterSpacing:2,textTransform:'uppercase',color:'#4d7c0f',margin:'0 0 8px'}}>Blog · Developer guide</p>
  <h1 style={{fontSize:'clamp(28px,7.5vw,42px)',lineHeight:1.15,letterSpacing:-1.2}}>Build a theme for Storvia</h1>
  {/* dec27-silent7: header already carries Start free month on this
      screen — signpost goes to pricing, not a second identical CTA. */}
  <p className="muted">For theme builders: your own look, no server code — products sync into it automatically. Selling instead? <Link href="/#pricing" style={{color:'#4d7c0f',fontWeight:700,whiteSpace:'nowrap',display:'inline-block',padding:'11px 2px',margin:'-11px -2px'}}>See pricing →</Link></p>

  <h2>1. A Storvia theme is settings + sections</h2>
  <p style={{lineHeight:1.8}}>Unlike Shopify’s Liquid, a Storvia theme never runs code. It is a settings object (colors, fonts,
  header style, card style, hero) plus an ordered list of sections. Pick one of the nine built-in themes in
  <b> Dashboard → Theme</b>, then customize every value with a live preview.</p>

  <h2>2. Products sync automatically</h2>
  <p style={{lineHeight:1.8}}>There is no product import into a theme. The storefront reads the same database as the dashboard:
  add a product, change a price, sell out a variant — the theme shows it instantly. Use a <b>featured-collection</b> section
  bound to a collection slug to control exactly which products appear on the home page, and tick “Featured” on products for the
  featured row. Full details: <Link href="/docs" style={{color:'#4d7c0f',fontWeight:700,display:'inline-block',padding:'11px 2px',margin:'-11px -2px'}}>Developer Docs</Link>.</p>

  <h2>3. Build your own sections</h2>
  <p style={{lineHeight:1.8}}>Need something unique? Dashboard → Theme → “Build your own section” accepts your HTML and CSS.
  Scripts are stripped and CSS is scoped to your section, so you can design freely without breaking the store.
  Section schema and examples: <Link href="/docs/sections" style={{color:'#4d7c0f',fontWeight:700,display:'inline-block',padding:'11px 2px',margin:'-11px -2px'}}>Sections doc</Link>.</p>

  <h2>4. Coming from Shopify?</h2>
  <p style={{lineHeight:1.8}}>Upload your Shopify theme .zip in Dashboard → Theme. Storvia converts its sections, headings,
  colors and fonts into a Storvia draft and reports the sections and files it could not convert (Liquid, theme CSS/JS, header/footer and non-home templates do not convert).
  Mapping table: <Link href="/docs/themes" style={{color:'#4d7c0f',fontWeight:700,display:'inline-block',padding:'11px 2px',margin:'-11px -2px'}}>Themes doc</Link>.</p>

  <h2>5. Apps and pixels</h2>
  <p style={{lineHeight:1.8}}>Reviews, wishlist, loyalty points, abandoned-cart emails and more are one-click apps in
  Dashboard → Apps — installing turns the feature on, uninstalling turns it off. Meta/TikTok/Google pixel IDs go in
  Dashboard → Settings and fire PageView, ViewContent and Purchase events automatically.
  See <Link href="/docs/api" style={{color:'#4d7c0f',fontWeight:700,display:'inline-block',padding:'11px 2px',margin:'-11px -2px'}}>API &amp; data</Link>.</p>

  <div className="card" style={{textAlign:'center',padding:36,marginTop:36}}>
   <h2 style={{marginTop:0}}>Ready to build?</h2>
   <p className="muted">Start your free month, then open Dashboard → Theme.</p>
   <Link className="btn" href="/signup">Start free month</Link>
  </div>
 </DocsShell>
}
