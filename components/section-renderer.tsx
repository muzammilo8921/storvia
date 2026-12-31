import Link from 'next/link';
import {ProductCard} from './product-card';
import {HeroSection} from './hero-section';
import {CategoriesSection} from './categories-section';
import {FeaturedCollectionSection} from './featured-collection';
import {NewsletterSection} from './newsletter-section';
import {TestimonialsSection} from './testimonials-section';
import {CountdownTimer} from './countdown-timer';
import {sanitizeHtml,scopeCss,customSectionClass} from '@/lib/sanitize';
import {applyStoreVars} from '@/lib/custom-theme';
import {setting,sectionLimit,sectionAlign,sectionPadding,sectionBg,
 safeSectionLink,sectionBlocks,videoEmbedUrl,type Section} from '@/lib/sections';
import {isProductListed} from '@/lib/products';

/**
 * ONE renderer for every home-page section, used by the live storefront,
 * the editor live preview and shareable draft preview — so what the seller
 * sees is exactly what publishes (FEATURE-PARITY #11/#24: previously the
 * 7 default section types were skipped and a fixed FullThemeHome with
 * invented testimonials rendered instead, in both places).
 *
 * Live mode renders nothing for empty sections (no products / no reviews /
 * no collections — never invented content). Preview mode shows a labelled
 * placeholder instead so the seller can find and edit the section.
 */
export type RendererProduct={id:string;title:string;price:number;
 compareAt?:number|null;image?:string;stock:number;featured?:boolean;
 collectionSlug?:string;createdAt?:string|Date;[k:string]:any};
export type RendererCollection={id:string;title:string;slug:string;
 description?:string;image?:string;count?:number};

type SectionRendererProps={
 section:Section;storeSlug:string;storeName:string;theme:any;currency:string;
 products:RendererProduct[];collections:RendererCollection[];
 boundProducts?:RendererProduct[];wishlist?:boolean;reviews?:boolean;preview?:boolean};
/**
 * Per-section guard: one malformed stored section (bad shape from an
 * import / AI theme apply / older writer) must degrade to nothing, never
 * 500 the whole storefront home. Inputs are shape-normalised first;
 * any remaining synchronous render error in this section is caught and
 * logged, other sections keep rendering.
 */
export function SectionRenderer(props:SectionRendererProps){
 try{return renderSection(props)}
 catch(e){console.error('[storefront] section render failed:',
  props?.section?.id,props?.section?.type,e instanceof Error?e.message:e);
  return null}
}
/* Customize preview: custom-section merchant HTML kept live links
 (incl. target=_blank), buttons, summary and media controls — Tab
 stops through dead controls, links announced with shopper URLs,
 while every other section renders inert in preview (next140
 probe). Sanitizer output format is fixed (double-quoted escaped
 attrs, no raw < > in values), so tag-scoped attr stripping cannot
 touch text. Same look/text/classes; live HTML untouched. Forms
 and inputs are already dropped by the sanitizer. */
const previewInertCustomHtml=(html:string)=>{
 const strip=(attrs:string,drop:Set<string>)=>{let out='';
  for(const m of attrs.matchAll(/([a-zA-Z][a-zA-Z0-9-]*)(?:="([^"]*)")?/g)){
   if(drop.has(m[1].toLowerCase()))continue;
   out+=m[2]===undefined?` ${m[1]}`:` ${m[1]}="${m[2]}"`;}
  return out;};
 return html
  .replace(/<a\b([^>]*)>/g,(_m,attrs:string)=>
   `<a${strip(attrs,new Set(['href','target','download','rel']))} data-preview-link>`)
  .replace(/<(button|summary)\b([^>]*)>/g,(_m,tag:string,attrs:string)=>
   `<${tag}${attrs} tabindex="-1"${attrs.includes('aria-disabled')?'':' aria-disabled="true"'}>`)
  .replace(/<(video|audio)\b([^>]*)>/g,(_m,tag:string,attrs:string)=>
   `<${tag}${strip(attrs,new Set(['controls']))}>`);};
const str=(v:any)=>typeof v==='string'?v:'';
const safeImg=(v:any)=>{const u=str(v).trim();
 return /^https:\/\//i.test(u)||/^\/(?!\/)/.test(u)||/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(u)?u:''}; // dec30-next82: javascript://evil/data:text photo
function renderSection({section:rawSection,storeSlug:rawSlug,storeName,theme:rawTheme,currency,
 products:rawProducts,collections:rawCollections,boundProducts:rawBound,wishlist,reviews,preview}:SectionRendererProps){
 // dec30-next82: object title/text JSX child ban kar poora storefront
 // gira deta tha (try/catch JSX render ko nahi pakarta) — string hi.
 const s:Section=(rawSection&&typeof rawSection==='object')
  ?{...rawSection,title:str(rawSection.title),text:str(rawSection.text),
    image:safeImg(rawSection.image),collectionSlug:str(rawSection.collectionSlug)}
  :{id:'section',type:'text',title:'',text:'',enabled:true};
 const storeSlug=encodeURIComponent(str(rawSlug));
 const themeRaw=(rawTheme&&typeof rawTheme==='object')?rawTheme:{};
 const theme={...themeRaw,accent:str(themeRaw.accent)||undefined,
  primary:str(themeRaw.primary)||undefined,buttonText:str(themeRaw.buttonText)||undefined};
 /* Hidden / unlisted / scheduled / members-only products occupied
    section slots here while ProductCard hid each card: the editor
    preview (fed status:'active' rows) showed empty Featured /
    Featured-product / Featured-collection sections with no word,
    while shoppers saw other products or no section (next118
    probe). Filter to what shoppers can see BEFORE slicing /
    fallback / bound checks — same guard ProductCard applies
    (absent status keeps legacy rows showing). */
 const listed=(p:any)=>p&&typeof p==='object'&&(!p.status||isProductListed(p));
 const products=(Array.isArray(rawProducts)?rawProducts:[]).filter(listed);
 const collections=(Array.isArray(rawCollections)?rawCollections:[])
  .filter(c=>c&&typeof c==='object');
 const boundProducts=Array.isArray(rawBound)
  ?rawBound.filter(listed):undefined;
 const featured=products.filter(p=>p.featured);
 /* One unbroken word/email/URL in a title, FAQ row or column ran
    past the phone edge and was clipped mid-word (next112 probe:
    logo name to x799 on a 390 screen, button 576 wide in a 348
    box) — overflow-wrap inherits, so set it once here. A cleared section
    title also left an empty <h2> gap (probe emptyH2=2) — headings
    below render only when the seller wrote one. */
 const wrap:React.CSSProperties={marginBottom:44,textAlign:sectionAlign(s),
  overflowWrap:'anywhere',minWidth:0,
  background:sectionBg(s)||undefined,
  color:/^#[0-9a-fA-F]{3,8}$/.test(setting(s,'textColor'))?setting(s,'textColor'):undefined,
  padding:sectionPadding(s)?`${sectionPadding(s)}px 20px`:undefined,
  borderRadius:sectionBg(s)?18:undefined};
 const btnText=setting(s,'buttonText');
 const btnLink=safeSectionLink(setting(s,'buttonLink'),`/s/${storeSlug}/shop`);
 const btnStyle:React.CSSProperties={background:theme.accent,color:theme.buttonText||'#fff',
  maxWidth:'100%',overflowWrap:'anywhere',textAlign:'center'};
 const btn=btnText?<div style={{textAlign:sectionAlign(s),marginTop:18}}>
  {preview
   ?<span className="btn" style={btnStyle}>{btnText}</span>
   :<Link className="btn" href={btnLink} style={btnStyle}>{btnText}</Link>}
 </div>:null;
 const placeholder=(title:string,text:string)=>preview
  ?<div style={{border:'1.5px dashed rgba(132,204,22,.65)',background:'rgba(247,254,231,.7)',
     borderRadius:16,padding:'30px 22px',textAlign:'center',color:'#4d621f',marginBottom:44}}>
     <b style={{display:'block',fontSize:16,marginBottom:8}}>{title}</b>
     <p style={{margin:0,fontSize:13,lineHeight:1.6}}>{text}</p></div>
  :null;
 const img=s.image?<img src={s.image} alt="" loading="lazy"
  style={{width:'100%',maxHeight:340,objectFit:'cover',borderRadius:18,marginBottom:20}}/>:null;

 if(s.type==='hero'||s.type==='banner')return <HeroSection section={s} theme={theme} storeSlug={storeSlug} preview={preview}/>;
 if(s.type==='slideshow'){
  const slides=sectionBlocks(s).map(b=>({...b,image:safeImg(b.image)})).filter(b=>b.image||b.title);
  if(!slides.length)return <HeroSection section={s} theme={theme} storeSlug={storeSlug} preview={preview}/>;
  return <section style={{...wrap,marginBottom:44}} aria-label={s.title||'Slideshow'}>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(420px,100%),1fr))',
     gap:16,paddingBottom:8}}>
    {slides.map((b,i)=><div key={i} style={{position:'relative',minWidth:0,
      borderRadius:18,overflow:'hidden',minHeight:300,background:theme.primary}}>
     {b.image&&<img src={b.image} alt={b.title||''} loading={i?'lazy':'eager'}
       style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover'}}/>}
     <div style={{position:'relative',padding:'28px',color:'#fff',display:'flex',
       flexDirection:'column',justifyContent:'flex-end',minHeight:300,
       background:'linear-gradient(transparent 40%,rgba(0,0,0,.55))'}}>
      {b.title&&<h2 style={{margin:'0 0 6px'}}>{b.title}</h2>}
      {b.text&&<p style={{margin:0}}>{b.text}</p>}
      {/* Preview showed NO slide button at all though shoppers
        get one — inert pill like other section buttons
        (next139 probe). */}
      {b.link&&(preview
        ?<span className="btn" data-preview-link style={{background:theme.accent,marginTop:14,alignSelf:'flex-start'}}>Abhi shopping karein</span>
        :<Link className="btn" style={{background:theme.accent,marginTop:14,alignSelf:'flex-start'}}
        href={safeSectionLink(b.link,`/s/${storeSlug}/shop`)}>Abhi shopping karein</Link>)}
     </div></div>)}
   </div></section>;
 }
 if(s.type==='featured'||s.type==='products'){
  const list=(s.type==='featured'&&featured.length?featured:products)
   .slice(0,sectionLimit(s,s.type==='featured'?4:8));
  if(!list.length)return placeholder(s.title||'Products',
   'No active products yet — add products and they appear here automatically. This section stays hidden on your live store until then.');
  return <section style={wrap}><div className="row between"><div>{s.title&&<h2>{s.title}</h2>}
   {s.text&&<p className="muted">{s.text}</p>}</div>
   {preview?<span className="btn secondary" style={{minHeight:52,alignItems:'center'}}>Sab dekhein</span>
    :<Link className="btn secondary" style={{minHeight:52,alignItems:'center'}} href={`/s/${storeSlug}/shop`}>Sab dekhein</Link>}</div>
   <div className="grid grid4">{list.map(p=>
    <ProductCard key={p.id} slug={storeSlug} product={p} currency={currency}
     accent={theme.accent} wishlist={wishlist} reviews={reviews} quickView={!preview} preview={preview}/>)}
   </div></section>;
 }
 if(s.type==='featured-product'){
  const pid=setting(s,'productId');
  const p=products.find(x=>x.id===pid)||featured[0]||products[0];
  if(!p)return placeholder(s.title||'Featured product',
   'Pick a product in the section settings. Hidden on your live store until you do.');
  return <section style={wrap}>{s.title&&<h2 style={{textAlign:'center'}}>{s.title}</h2>}
   {s.text&&<p className="muted" style={{textAlign:'center'}}>{s.text}</p>}
   <div style={{maxWidth:380,margin:'18px auto 0'}}>
    <ProductCard slug={storeSlug} product={p} currency={currency}
     accent={theme.accent} wishlist={wishlist} reviews={reviews} quickView={!preview} preview={preview}/></div></section>;
 }
 if(s.type==='collections'){
  if(!collections.length)return placeholder(s.title||'Collections',
   'No collections yet — create one in the dashboard and it will show here. Hidden on your live store until then.');
  return <CategoriesSection title={s.title} text={s.text} storeSlug={storeSlug}
   style={wrap} limit={sectionLimit(s,24)} collections={collections} preview={preview}/>;
 }
 if(s.type==='featured-collection'){
  const bound=boundProducts??products.filter(p=>p.collectionSlug&&p.collectionSlug===s.collectionSlug);
  if(s.collectionSlug&&!bound.length)return placeholder(s.title||'Collection',
   'This collection has no active products yet. Pick another collection in the section settings, or add products to it. Hidden on your live store until it has products.');
  if(!products.length)return placeholder(s.title||'Collection',
   'Add products and bind a collection to see them here. Hidden on your live store until then.');
  return <FeaturedCollectionSection section={s} storeSlug={storeSlug} currency={currency}
   accent={theme.accent} style={wrap} boundProducts={bound}
   fallbackProducts={featured.length?featured:products}
   collection={collections.find(c=>c.slug===s.collectionSlug)} wishlist={wishlist} reviews={reviews} preview={preview}/>;
 }
 if(s.type==='newsletter'){
  if(preview){
   const st=(s.settings&&typeof s.settings==='object'&&!Array.isArray(s.settings))?s.settings:{};const style=st.style||'card';
   return <section className={style==='card'?'card':undefined} style={{...wrap,textAlign:'center',
    padding:44,borderRadius:20,...(style==='gradient'
     ?{color:'#fff',background:`linear-gradient(135deg,${theme.accent||'#6d28d9'},#111827)`}:{})}}>
    <h2 style={{marginTop:0}}>{!s.title||s.title==='Newsletter'?'Khabrein email par paayein':s.title}</h2>
    {s.text&&<p className={style==='gradient'?undefined:'muted'}>{s.text}</p>}
    <div className="row" style={{justifyContent:'center',maxWidth:520,margin:'0 auto'}}>
     {/* tabIndex -1: readOnly preview box was a Tab dead end;
         tap still selects the section (next141). */}
     <input className="input" style={{flex:1,minWidth:200,minHeight:52,fontSize:16}} placeholder={!st.placeholder||st.placeholder==='Your email'?'Aap ka email':st.placeholder}
      aria-label="Aap ka email (preview)" readOnly tabIndex={-1}/>
     <span className="btn" style={style!=='gradient'?{background:theme.accent}:undefined}>
      {!st.buttonText||st.buttonText==='Subscribe'?'Subscribe karein':st.buttonText}</span></div>
    <p style={{fontSize:13,opacity:.75}}>{!st.note||st.note==='No spam — offers and new arrivals only.'?'Spam nahi — sirf offers aur nayi cheezein.':st.note}</p>
   </section>;
  }
  return <NewsletterSection storeSlug={storeSlug} title={s.title} text={s.text}
   settings={s.settings} accent={theme.accent}/>;
 }
 if(s.type==='custom'){
  const cls=customSectionClass(s.id);
  const html=typeof s.html==='string'&&s.html?sanitizeHtml(applyStoreVars(s.html,{name:storeName,currency})):'';
  if(!html)return placeholder('Custom section (AI / code)','Paste HTML in the section settings.');
  return <section className={`custom-section ${cls}`} style={wrap}>
   {typeof s.css==='string'&&s.css&&<style dangerouslySetInnerHTML={{__html:scopeCss(s.css,cls)}}/>}
   <div dangerouslySetInnerHTML={{__html:preview?previewInertCustomHtml(html):html}}/></section>;
 }
 if(s.type==='testimonials'){
  const blocks=sectionBlocks(s).filter(b=>b.text||b.title);
  const text=Array.isArray(s.blocks)&&s.blocks.length
   ?blocks.map(b=>`${b.title} — ${b.text}`).join('\n'):s.text;
  if(!String(text||'').trim())return placeholder(s.title||'What customers say',
   'Add only reviews real customers gave you — one block per review. Hidden on your live store until then.');
  return <div style={{...wrap,marginBottom:0}}>
   <TestimonialsSection section={{...s,text}} accent={theme.accent}/>{btn}</div>;
 }
 if(s.type==='multicolumn'){
  /* Image-only column was dropped though the seller picked a photo
   (next111 probe) — it shows like a gallery card. */
  const cols=sectionBlocks(s).map(b=>({...b,image:safeImg(b.image)})).filter(b=>b.title||b.text||b.image);
  if(!cols.length)return placeholder('Multi-column','Add one block per column in the section settings.');
  return <section style={wrap}>{img}{s.title&&<h2 style={{textAlign:'center'}}>{s.title}</h2>}
   <div className="grid grid3">{cols.map((c,i)=>
    <div className="card" key={i} style={{textAlign:'center'}}>
     {c.image&&<img src={c.image} alt="" loading="lazy"
       style={{width:'100%',height:140,objectFit:'cover',borderRadius:12,marginBottom:12}}/>}
     {c.title&&<h3>{c.title}</h3>}{c.text&&<p className="muted">{c.text}</p>}</div>)}</div>{btn}</section>;
 }
 if(s.type==='faq'||s.type==='collapsible'){
  /* Answer-only row rendered a blank clickable summary (next111
     probe) — no heading, no row; the editor warns the seller. */
  const rows=sectionBlocks(s).filter(b=>b.title.trim());
  if(!rows.length)return placeholder(s.title||'FAQ','Add one block per question in the section settings.');
  return <section className="card" style={wrap}>{s.title&&<h2>{s.title}</h2>}
   {rows.map((c,i)=><details key={i} style={{borderTop:'1px solid rgba(0,0,0,.07)',padding:'14px 0'}}>
    <summary style={{fontWeight:700,cursor:'pointer',minHeight:52,display:'flex',alignItems:'center'}}>{c.title}</summary>
    <p className="muted" style={{whiteSpace:'pre-line'}}>{c.text}</p></details>)}{btn}</section>;
 }
 if(s.type==='countdown'){
  // dec31-next146: blank endsAt invented an evergreen midnight timer
  // resetting daily — "sale ends soon" that never ends. No real
  // deadline = no section live (placeholder in preview); a past
  // deadline shows only the expired text, no sale claim/button.
  const endsAt=setting(s,'endsAt');
  const t=endsAt?new Date(endsAt).getTime():NaN;
  if(!Number.isFinite(t))return placeholder(s.title||'Countdown',
   'Set the real date and time your sale ends. This section stays hidden on your live store until then — no timer is invented.');
  const expired=t<=Date.now();
  return <section className="card" style={{textAlign:'center',padding:44,marginBottom:44,
   background:sectionBg(s)||theme.primary,color:/^#[0-9a-fA-F]{3,8}$/.test(setting(s,'textColor'))?setting(s,'textColor'):'#fff'}}>
   {!expired&&<><h2>{!s.title||s.title==='Sale ends soon!'?'Sale jald khatam ho rahi hai!':s.title}</h2><p>{!s.text||s.text==='Limited time offer — order today!'?'Thoday waqt ki offer — aaj hi order karein!':s.text}</p></>}
   <CountdownTimer endsAt={endsAt} evergreen={false}
    expiredText={setting(s,'expiredText','Offer khatam ho gayi hai')}/>
   {!expired&&(preview?<span className="btn" style={{background:theme.accent,minHeight:52,alignItems:'center'}}>{!btnText||btnText==='Shop the sale'?'Sale wali cheezein dekhein':btnText}</span>
    :<Link className="btn" href={btnLink} style={{background:theme.accent,minHeight:52,alignItems:'center'}}>{!btnText||btnText==='Shop the sale'?'Sale wali cheezein dekhein':btnText}</Link>)}
  </section>;}
 if(s.type==='logo-list'){
  /* Uploaded/path logos (/uploads/…) never showed — only https was
     accepted here though every other section takes safeImg, and a
     nameless path logo left an empty span (next111 probe). */
  const logos=sectionBlocks(s).map(b=>({...b,image:safeImg(b.image)}))
   .filter(b=>b.title.trim()||b.image).slice(0,12);
  if(!logos.length)return placeholder(s.title||'As featured in','Add one block per brand in the section settings.');
  return <section style={{...wrap,textAlign:'center'}}>{s.title&&<h2>{s.title}</h2>}
   <div style={{display:'flex',flexWrap:'wrap',gap:18,justifyContent:'center',
     alignItems:'center',marginTop:18}}>
    {logos.map((l,i)=>l.image
     ?<img key={i} src={l.image} alt={l.title||'Logo'} loading="lazy"
       style={{height:44,maxWidth:160,objectFit:'contain',filter:'grayscale(1)',opacity:.75}}/>
     :<span key={i} style={{fontWeight:800,fontSize:20,letterSpacing:1,opacity:.55,
       textTransform:'uppercase',maxWidth:'100%',overflowWrap:'anywhere'}}>{l.title}</span>)}
   </div>{btn}</section>;
 }
 if(s.type==='video'){
  const embed=videoEmbedUrl(setting(s,'videoUrl'));
  if(!embed)return placeholder(s.title||'Video',
   'Paste a YouTube or Vimeo link in the section settings. Hidden on your live store until then.');
  return <section style={wrap}>{s.title&&<h2 style={{textAlign:'center'}}>{s.title}</h2>}
   {s.text&&<p className="muted" style={{textAlign:'center'}}>{s.text}</p>}
   <div style={{position:'relative',paddingTop:'56.25%',borderRadius:18,overflow:'hidden',background:'#000'}}>
    <iframe src={embed} title={s.title||'Video'} loading="lazy" allowFullScreen
     allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
     style={{position:'absolute',inset:0,width:'100%',height:'100%',border:0}}/></div>{btn}</section>;
 }
 if(s.type==='gallery'){
  const photos=sectionBlocks(s).map(b=>({...b,image:safeImg(b.image)})).filter(b=>b.image); // dec30-next82: //evil gallery photo
  if(!photos.length)return placeholder(s.title||'Gallery','Add one block per photo (image URL) in the section settings.');
  return <section style={wrap}>{s.title&&<h2 style={{textAlign:'center'}}>{s.title}</h2>}
   {s.text&&<p className="muted" style={{textAlign:'center'}}>{s.text}</p>}
   <div className="grid grid3" style={{marginTop:18}}>{photos.map((b,i)=>
    <figure key={i} style={{margin:0}}>
     <img src={b.image} alt={b.title||''} loading="lazy"
      style={{width:'100%',height:240,objectFit:'cover',borderRadius:16,display:'block'}}/>
     {b.title&&<figcaption className="muted" style={{textAlign:'center',marginTop:8,fontSize:13}}>{b.title}</figcaption>}
    </figure>)}</div>{btn}</section>;
 }
 if(s.type==='image-with-text'){
  const flip=setting(s,'imageSide')==='right';
  return <section style={{...wrap,display:'grid',gap:28,alignItems:'center',
   gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,300px),1fr))'}}>
   <div style={{order:flip?2:1}}>{s.image
    ?<img src={s.image} alt="" loading="lazy"
      style={{width:'100%',height:'100%',maxHeight:420,objectFit:'cover',borderRadius:18,display:'block'}}/>
    :placeholder('Image','Add an image URL in the section settings.')}</div>
   <div style={{order:flip?1:2}}>{s.title&&<h2>{s.title}</h2>}
    <p className="muted" style={{lineHeight:1.8,whiteSpace:'pre-line'}}>{s.text}</p>{btn}</div>
  </section>;
 }
 /* richtext / text / fallback */
 return <section style={{...wrap,
  textAlign:sectionAlign(s)==='left'?'center':sectionAlign(s),
  maxWidth:760,marginLeft:'auto',marginRight:'auto'}}>
  {img}{s.title&&<h2>{s.title}</h2>}
  {s.text&&<p className="muted" style={{lineHeight:1.8,whiteSpace:'pre-line'}}>{s.text}</p>}{btn}</section>;
}
