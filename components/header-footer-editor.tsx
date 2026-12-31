'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {useConfirm} from './modal-drawer';
import {SaveStatus} from './save-status';
import {useUnsavedGuard} from './use-unsaved-guard';
import {humanError,NETWORK_ERROR} from '@/lib/human-status';
import {digitsOnly} from '@/lib/text-fold';
import {parseColor,contrastRatio} from '@/lib/theme-editor';
/** Header & footer editor (complete100/050): edits theme.header/theme.footer
 * via POST /api/dashboard/[slug]/header-footer, with live preview. */
type LinkT={label:string;href:string};
export function HeaderFooterEditor({slug:slugRaw,storeName:storeNameRaw,theme:themeRaw,initialHeader,initialFooter,liveState:liveRaw}:{slug:string;storeName:string;theme:any;initialHeader:any;initialFooter:any;liveState?:any}){
 /* Live chrome can override what this page edits (next124): an
    assigned header/footer menu wins over header.nav/footer.columns,
    the Countdown app hides the announcement bar, and the Wishlist
    app adds/strips the Wishlist link. Without this the preview
    showed dead edits as Live and Save said "Live on your store". */
 const liveObj=liveRaw&&typeof liveRaw==='object'&&!Array.isArray(liveRaw)?liveRaw:{};
 const strList=(v:any)=>Array.isArray(v)?v.filter((x:any)=>typeof x==='string'&&x.trim()).map((x:string)=>x.slice(0,60)).slice(0,12):[];
 const menuOf=(v:any)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?{title:typeof v.title==='string'&&v.title.trim()?v.title.slice(0,80):'Menu',items:strList(v.items),
    columns:Array.isArray(v.columns)?v.columns.filter((c:any)=>c&&typeof c==='object')
     .map((c:any)=>({title:typeof c.title==='string'?c.title.slice(0,60):'',links:strList(c.links)})).slice(0,6):[]}:null;
 const live={headerMenu:menuOf(liveObj.headerMenu),footerMenu:menuOf(liveObj.footerMenu),
  countdown:liveObj.countdown===true,wishlist:liveObj.wishlist===true};
 const warn=(text:ReactNode)=><p role="note" style={{background:'#fef3c7',borderRadius:10,padding:'10px 12px',fontSize:13.5,margin:'10px 0'}}>{text}</p>;
 const router=useRouter();const confirmDialog=useConfirm();
 /* Corrupt stored header/footer crashed this page ERROR 500
    (next51 probe: nav "bad", columns null, object text, theme
    null; sticky/showCart "false" read ON). Normalise field by
    field like lib/header-footer's tolerant read, so the editor
    opens and the seller can fix/save instead of a dead page. */
 const txt=(v:any,fb='')=>typeof v==='string'?v
  :typeof v==='number'&&Number.isFinite(v)?String(v):fb;
 const yes=(v:any,fb=false)=>v===true||v===1||(typeof v==='string'&&['true','1'].includes(v.trim().toLowerCase()))
  ?true:v===false||v===0||(typeof v==='string'&&['false','0'].includes(v.trim().toLowerCase()))?false:fb;
 const links=(v:any):LinkT[]=>Array.isArray(v)
  ?v.filter((l:any)=>l&&typeof l==='object'&&!Array.isArray(l))
    .map((l:any)=>({label:txt(l.label),href:txt(l.href,'/')||'/'})):[];
 const obj=(v:any)=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
 const slug=txt(slugRaw).trim();
 const storeName=txt(storeNameRaw).trim()||'Your store';
 const theme={background:'#ffffff',text:'#111827',font:'Inter, system-ui, sans-serif',
  primary:'#111827',accent:'#6d28d9',announcement:'',headerStyle:'classic',...obj(themeRaw)};
 for(const k of ['background','text','font','primary','accent','announcement','headerStyle'])
  if(typeof theme[k]!=='string')theme[k]={background:'#ffffff',text:'#111827',font:'Inter, system-ui, sans-serif',primary:'#111827',accent:'#6d28d9',announcement:'',headerStyle:'classic'}[k];
 const normH=(v:any)=>{const x=obj(v);return{...x,logoText:txt(x.logoText),logoImage:txt(x.logoImage),
  /* Stored 9999 showed raw in the field (preview clamped to 320)
     and then blocked Save with "must be 24-320" for a value the
     seller never typed (next56 probe). Clamp on load like the
     renderer/save path, so field, preview and save agree. */
  logoWidth:typeof x.logoWidth!=='boolean'&&x.logoWidth!=null&&x.logoWidth!==''&&Number.isFinite(Number(x.logoWidth))?Math.min(320,Math.max(24,Math.round(Number(x.logoWidth)))):140,
  sticky:yes(x.sticky,true),showAnnouncement:yes(x.showAnnouncement,true),showCart:yes(x.showCart,true),
  announcementLink:txt(x.announcementLink),background:parseColor(txt(x.background))||'',textColor:parseColor(txt(x.textColor))||'',
  nav:links(x.nav)};};
 const normF=(v:any)=>{const x=obj(v);return{...x,about:txt(x.about),background:parseColor(txt(x.background))||'',
  textColor:parseColor(txt(x.textColor))||'',showContact:yes(x.showContact,true),showSocial:yes(x.showSocial,true),
  showPages:yes(x.showPages,true),showNewsletter:yes(x.showNewsletter),
  showPoweredBy:yes(x.showPoweredBy,true),newsletterTitle:txt(x.newsletterTitle),
  copyright:txt(x.copyright),
  columns:Array.isArray(x.columns)?x.columns.filter((c:any)=>c&&typeof c==='object'&&!Array.isArray(c))
   .map((c:any)=>({title:txt(c.title),links:links(c.links)})):[]};};
 const [h,setH]=useState<any>(()=>normH(initialHeader));
 const [logoWText,setLogoWText]=useState<string|null>(null); // raw text: clearing snapped to 0 (next89)
 const [f,setF]=useState<any>(()=>normF(initialFooter));
 const [msg,setMsg]=useState('');const [err,setErr]=useState('');const [busy,setBusy]=useState(false);
 const [logoBroken,setLogoBroken]=useState(''); // logo URL that failed to load in preview (next75b)
 const [saved,setSaved]=useState(()=>JSON.stringify({header:normH(initialHeader),footer:normF(initialFooter)}));
 const dirty=JSON.stringify({header:h,footer:f})!==saved;
 const curRef=useRef('');curRef.current=JSON.stringify({header:h,footer:f});
 const lockRef=useRef(false); // double-tap must not queue a 2nd confirm/save
 /* Save disables itself (busy, then not-dirty), so keyboard focus
    fell to <body> after a successful save (next56 probe). Land on
    the result line that states what happened. */
 const resultRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(msg||err)setTimeout(()=>resultRef.current?.focus(),60);},[msg,err]);
 // Shared guard: reload/close AND in-app sidebar clicks (beforeunload
 // alone let a sidebar tap discard every header/footer edit silently).
 useUnsavedGuard(dirty,'header & footer changes');
 // Removing a column drops all its links at once; confirm first (glass
 // ModalProvider dialog) when it actually holds links. Removal is local
 // until Save, so say so instead of implying it is already live.
 async function removeColumn(col:any){if(lockRef.current)return;lockRef.current=true;
  try{const n=(col.links||[]).filter((l:LinkT)=>l.label?.trim()).length;
  if(n&&!(await confirmDialog({title:`Remove “${col.title||'Untitled'}” column?`,danger:true,
   description:`Its ${n} link${n===1?'':'s'} will be removed from your footer when you save. Nothing changes on your store until then.`,
   confirmLabel:'Remove column',cancelLabel:'Keep it'})))return;
  setFv('columns',(f.columns||[]).filter((c:any)=>c!==col))}finally{lockRef.current=false}}
 const set=(k:string,v:any)=>{setMsg('');setErr('');setH((p:any)=>({...p,[k]:v}))};const setFv=(k:string,v:any)=>{setMsg('');setErr('');setF((p:any)=>({...p,[k]:v}))};
 const move=(arr:any[],i:number,dir:number)=>{const a=[...arr];const j=i+dir;if(j<0||j>=a.length)return a;[a[i],a[j]]=[a[j],a[i]];return a};
 // Remove unmounts / move-to-edge disables the tapped button: focus
 // fell to <body> (next89). Land on the row's label.
 const focusLink=(ctx:string,i:number)=>setTimeout(()=>document.querySelector<HTMLInputElement>(`input[data-hf-link="${ctx}-${i}"]`)?.focus(),60);
 async function save(){if(lockRef.current)return;setMsg('');setErr('');const sentSnap=curRef.current;
  // Clean before POST: blank rows from "+ Add link/column" would fail the API
  // schema (label/title min 1) with a cryptic error; the API drops them anyway.
  const cleanLinks=(links:LinkT[]=[])=>(links||[]).filter(l=>l.label?.trim()).map(l=>({label:l.label.trim(),href:(l.href||'/').trim()||'/'}));
  const header={...h,logoText:(h.logoText||'').trim(),logoImage:(h.logoImage||'').trim(),
   announcementLink:(h.announcementLink||'').trim(),background:parseColor((h.background||'').trim())||(h.background||'').trim(),textColor:parseColor((h.textColor||'').trim())||(h.textColor||'').trim(),
   logoWidth:Math.min(320,Math.max(24,Number(h.logoWidth)||140)),nav:cleanLinks(h.nav)};
  const footer={...f,about:(f.about||'').trim(),background:parseColor((f.background||'').trim())||(f.background||'').trim(),textColor:parseColor((f.textColor||'').trim())||(f.textColor||'').trim(),
   newsletterTitle:(f.newsletterTitle||'').trim()||'Get offers first',copyright:(f.copyright||'').trim(),
   columns:(f.columns||[]).filter((c:any)=>c.title?.trim()).map((c:any)=>({...c,title:c.title.trim(),links:cleanLinks(c.links)}))};
  // Nothing typed may vanish silently on save: a link address with no
  // label, or a column of links with no title, stops here with a fix.
  const orphan=[...(h.nav||[]),...(f.columns||[]).flatMap((c:any)=>c.links||[])]
   .find((l:LinkT)=>!l.label?.trim()&&(l.href||'').trim()&&(l.href||'').trim()!=='/');
  if(orphan){setErr(`A link to "${orphan.href.trim()}" has no label - add a label, or remove that row, so it isn't dropped.`);return}
  const untitled=(f.columns||[]).find((c:any)=>!c.title?.trim()&&(c.links||[]).some((l:LinkT)=>l.label?.trim()));
  if(untitled){setErr("A footer column has links but no title - add a title, or remove the column, so its links aren't dropped.");return}
  if(h.logoWidth!==undefined&&h.logoWidth!==null&&(Number(h.logoWidth)<24||Number(h.logoWidth)>320)){
   setErr('Logo width must be between 24 and 320 px — type a width, or 140 for the usual size.');return}
  /* //evil.example/phish passed the starts-with-/ check here
     (menus editor fixed next60, this twin was not, next61 probe):
     the server then rejected Save with a confusing error, since
     protocol-relative leaves the store. Name it here instead. */
  const bad=[...header.nav,...footer.columns.flatMap((c:any)=>c.links)].find((l:LinkT)=>!/^(https?:\/\/|mailto:|tel:|#|\/(?![\/\\]))/i.test(l.href));
  if(bad){setErr(`Link “${bad.label}” must start with /, https://, mailto:, tel: or # (e.g. /shop).`);return}
  // Mirror the API schema (lib/header-footer.ts) so these fail here with a
  // named, fixable message instead of the server's raw zod issue text.
  if(header.announcementLink&&!/^(https?:\/\/|mailto:|tel:|#|\/(?![\/\\]))/i.test(header.announcementLink)){
   setErr('Announcement link must start with /, https://, mailto:, tel: or # (e.g. /shop), or be left blank.');return}
  if(header.logoImage&&!/^(https?:\/\/|\/(?![\/\\])|data:image\/)/i.test(header.logoImage)){
   setErr('Logo image URL must be a full https:// address (or left blank for a text logo).');return}
  const badColor=[['Header background',header.background],['Header text',header.textColor],
   ['Footer background',footer.background],['Footer text',footer.textColor]]
   .find(([,v])=>v&&!parseColor(v));
  if(badColor){setErr(`${badColor[0]} colour “${badColor[1]}” is not a hex colour — use one like #111827, or clear it to use the theme colour.`);return}
  lockRef.current=true;setBusy(true);
  try{
   const r=await fetch(`/api/dashboard/${encodeURIComponent(slug)}/header-footer`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({header,footer})});
   const d=await r.json().catch(()=>({}));
   /* 200 {ok:false} read "Live on your store now" (next51 probe
      shape, same as billing) — only a real ok:true is saved;
      ok:"false" passed ok!==false too (next56 billing probe). */
   if(r.ok&&d?.ok===true){setSaved(JSON.stringify({header,footer}));
    // Typing during the save must not be eaten by the sent snapshot,
    // nor marked saved: keep the newer edits, baseline = what was sent.
    // One result line only (was banner + toast saying the same thing).
    if(curRef.current===sentSnap){setH(header);setF(footer);setMsg('Live on your store now.')}
    else setMsg('Saved — your newer edits are not saved yet. Tap Save again.');
    router.refresh()}
   else{setErr(humanError({status:r.status,server:typeof d.error==='string'?d.error:undefined,action:'Save header & footer',dataSafe:'Your live header and footer are unchanged.'}))}
  }catch{setErr(NETWORK_ERROR('Save header & footer'))}
  finally{lockRef.current=false;setBusy(false)}}
 const check=(label:string,v:boolean,on:(v:boolean)=>void)=><label className="row" style={{gap:8,alignItems:'center',minHeight:44,cursor:'pointer'}}>
  <input type="checkbox" checked={!!v} onChange={e=>on(e.target.checked)} style={{width:20,height:20}}/>{label}</label>;
 /* Pasted colours (65a30d, #fff, rgb(...), Urdu digits) read
    invalid here though the theme editor accepts/normalises them
    (next106 probe): picker showed dark #111827 for white #fff
    and for blank, no warning until Save blocked. Same parseColor
    as the editor; blank picker is white, not a chosen dark. */
 const colorField=(label:string,v:string,on:(v:string)=>void)=><div><label>{label} (blank = theme)</label>
  <div className="row"><input type="color" aria-label={`${label} colour picker`} value={parseColor(v||'')||'#ffffff'} onChange={e=>on(e.target.value)} style={{width:52,height:44,border:0,background:'none'}}/>
  <input className="input" style={{flex:1,minWidth:0}} aria-label={`${label} hex colour`} placeholder="#111827" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={v||''} onChange={e=>on(e.target.value)}
   onBlur={e=>{const c=parseColor(e.target.value);if(c&&c!==e.target.value)on(c)}}/>
  {v&&<button type="button" className="btn secondary small" style={{minHeight:44}} aria-label={`Clear ${label}`}
   /* Clear unmounts itself: focus fell to <body>. Land in hex field. */
   onClick={()=>{on('');setTimeout(()=>document.querySelector<HTMLInputElement>(`input[aria-label="${label} hex colour"]`)?.focus(),50)}}>Clear</button>}</div>
  {v&&!parseColor(v)&&<p role="alert" style={{color:'#b91c1c',fontSize:13,margin:'8px 0 0'}}>Use a hex colour like #65a30d — “{v}” will not save as typed.</p>}</div>;
 const linkRows=(links:LinkT[],on:(l:LinkT[])=>void,ctx='Navigation')=><div>
  {links.map((l,i)=><div key={i} className="row" style={{marginBottom:8,flexWrap:'wrap'}}>
   <input className="input" data-hf-link={`${ctx}-${i}`} style={{flex:'1 1 120px',minWidth:0}} aria-label={`${ctx} link ${i+1} label`} placeholder="Label" maxLength={60} value={l.label} onChange={e=>{const a=[...links];a[i]={...a[i],label:e.target.value};on(a)}}/>
   <input className="input" style={{flex:'2 1 160px',minWidth:0}} aria-label={`${ctx} link ${i+1} address`} placeholder="/shop or https://…" maxLength={500} autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url" value={l.href} onChange={e=>{const a=[...links];a[i]={...a[i],href:e.target.value};on(a)}}/>
   <button type="button" className="btn secondary small" style={{minWidth:44,minHeight:44}} aria-label={`Move ${ctx} link ${i+1} up`} title="Move up" disabled={i===0} onClick={()=>{on(move(links,i,-1));focusLink(ctx,i-1)}}>↑</button>
   <button type="button" className="btn secondary small" style={{minWidth:44,minHeight:44}} aria-label={`Move ${ctx} link ${i+1} down`} title="Move down" disabled={i===links.length-1} onClick={()=>{on(move(links,i,1));focusLink(ctx,i+1)}}>↓</button>
   <button type="button" className="btn danger small" style={{minWidth:44,minHeight:44}} aria-label={`Remove ${ctx} link ${i+1}${l.label?` (${l.label})`:''}`} title="Remove link" onClick={()=>{on(links.filter((_,j)=>j!==i));if(links.length>1)focusLink(ctx,Math.min(i,links.length-2))}}>✕</button>
  </div>)}
  <button type="button" className="btn secondary small" style={{minHeight:44}} disabled={links.length>=12} aria-label={`Add link to ${ctx}`}
   title={links.length>=12?'Maximum 12 links here':undefined}
   onClick={()=>{on([...links,{label:'',href:'/'}]);focusLink(ctx,links.length)}}>+ Add link</button>
  {links.length>=12?<span className="muted" role="status" style={{marginLeft:8}}>12/12 - remove a link to add another</span>:links.length>=10&&<span className="muted" style={{marginLeft:8}}>{links.length}/12 links</span>}
 </div>;
 const pairWarn=(fg:any,bg:any,label:string)=>{const f=parseColor(fg),b=parseColor(bg);
  if(!f||!b)return null;const r=contrastRatio(f,b);if(r>=4.5)return null;
  return <p role="alert" style={{color:'#b91c1c',fontSize:13,margin:'8px 0 0'}}>
   Hard to read: {label} is {r}:1 (needs 4.5:1) — shoppers may not see it.</p>;};
 const dark=theme.headerStyle==='dark';
 return <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(340px,100%),1fr))',alignItems:'start',marginTop:20}}>
  <div className="card">
   <h3 style={{marginTop:0}}>Header</h3>
   <label htmlFor="hf-logo-text">Logo text (blank = store name)</label><input id="hf-logo-text" className="input" maxLength={80} value={h.logoText||''} onChange={e=>set('logoText',e.target.value)} placeholder={storeName}/>
   <label htmlFor="hf-logo-img">Logo image URL (blank = text logo)</label><input id="hf-logo-img" className="input" maxLength={2000} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={h.logoImage||''} onChange={e=>set('logoImage',e.target.value)} placeholder="https://…/logo.png"/>
   {/* A dead logo URL saved as "Live on your store now" with an
       empty header for shoppers, and logo text typed beside it
       silently never showed (next75b probe). Name both here. */}
   {h.logoImage&&logoBroken===h.logoImage&&<p role="alert" style={{color:'#b91c1c',fontSize:13,margin:'8px 0 0'}}>That logo image could not load — check the link, or clear it to use your logo text.</p>}
   {h.logoImage&&/^http:\/\//i.test(h.logoImage.trim())&&<p role="alert" style={{color:'#b91c1c',fontSize:13,margin:'8px 0 0'}}>http:// images may be blocked on your secure store — use an https:// link.</p>}
   {h.logoImage&&h.logoText&&logoBroken!==h.logoImage&&<p className="muted" role="status">The logo image is shown — logo text is not used while an image link is set.</p>}
   {/* type=text+inputMode, not type=number: Chrome steps a
       focused number field on wheel, so scrolling this long
       form silently changed logo width 140->137, and even a
       blur-on-wheel guard stepped once (next105 probe). */}
   <label htmlFor="hf-logo-w">Logo width (px, 24-320)</label><input id="hf-logo-w" className="input" type="text" inputMode="numeric" autoComplete="off" value={logoWText??(h.logoWidth??140)} onChange={e=>{/* Urdu digits / pasted "200px" became NaN, then
       silently saved as 140 (next106 probe) — fold like editor. */
   const d=digitsOnly(e.target.value);setLogoWText(d);set('logoWidth',d===''?'':Number(d))}} onBlur={e=>{/* Urdu-keyboard digits can arrive as IME
       composition, so onChange may never fire for them
       (next106 probe: field showed ۲۰۰, save sent 140).
       Fold again on blur — Save tap blurs first. */
       const d=digitsOnly(e.target.value);set('logoWidth',d===''?'':Number(d));setLogoWText(null)}}/>
   <div className="form-grid">{colorField('Header background',h.background,v=>set('background',v))}{colorField('Header text',h.textColor,v=>set('textColor',v))}</div>{pairWarn(h.textColor||(dark?'#ffffff':theme.text),h.background||(dark?theme.primary:theme.background),'header text on header background')}
   <div className="grid" style={{gap:10,margin:'14px 0'}}>
    {check('Sticky header (stays on scroll)',h.sticky,v=>set('sticky',v))}
    {check('Show announcement bar (text set in Theme)',h.showAnnouncement,v=>set('showAnnouncement',v))}
    {check('Show cart button',h.showCart,v=>set('showCart',v))}
   </div>
   <label htmlFor="hf-ann-link">Announcement link (optional)</label><input id="hf-ann-link" className="input" maxLength={500} autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url" value={h.announcementLink||''} onChange={e=>set('announcementLink',e.target.value)} placeholder="/shop"/>
   {live.countdown&&warn(<>Countdown app is on — shoppers see the countdown bar, not this announcement. Manage it in <Link href={`/dashboard/${slug}/apps`} style={{fontWeight:700}}>Apps</Link>.</>)}
   {h.announcementLink&&!h.showAnnouncement&&<p className="muted" role="status">Announcement bar is off above - this link won't show until you turn it on.</p>}
   {/* Bar on but no announcement text in Theme: the link had
       nothing to attach to and silently never showed (next75b). */}
   {h.announcementLink&&h.showAnnouncement&&!String(theme.announcement||'').trim()&&<p className="muted" role="status">Announcement text is empty (set it in Theme) - this link won't show until there is announcement text.</p>}
   <h4>Navigation menu</h4>
   {live.headerMenu&&warn(<>“{live.headerMenu.title}” menu is showing in your header — links below won't show until you unassign it in <Link href={`/dashboard/${slug}/menus`} style={{fontWeight:700}}>Menus</Link>.</>)}
   {!live.wishlist&&[...(h.nav||[]),...(f.columns||[]).flatMap((c:any)=>c.links||[])].some((l:LinkT)=>l.href==='/wishlist')&&warn(<>Wishlist app is off — Wishlist links won't show. Turn it on in <Link href={`/dashboard/${slug}/apps`} style={{fontWeight:700}}>Apps</Link>.</>)}
   <p className="muted">Paths are store-relative: <code>/</code> home, <code>/shop</code>, <code>/blog</code>, <code>/track</code>, <code>/pages/about</code> — or a full https:// link.</p>
   {linkRows(h.nav||[],l=>set('nav',l))}
   <h3 style={{marginTop:28}}>Footer</h3>
   <label htmlFor="hf-about">About text (blank = store description)</label><textarea id="hf-about" className="input" rows={3} maxLength={1000} value={f.about||''} onChange={e=>setFv('about',e.target.value)}/>
   <div className="form-grid">{colorField('Footer background',f.background,v=>setFv('background',v))}{colorField('Footer text',f.textColor,v=>setFv('textColor',v))}</div>{pairWarn(f.textColor||'#ffffff',f.background||theme.primary,'footer text on footer background')}
   <div className="grid" style={{gap:10,margin:'14px 0'}}>
    {check('Show contact details (from Settings)',f.showContact,v=>setFv('showContact',v))}
    {check('Show social links (from Settings)',f.showSocial,v=>setFv('showSocial',v))}
    {check('Show published pages column',f.showPages,v=>setFv('showPages',v))}
    {check('Show newsletter signup (real subscribers)',f.showNewsletter,v=>setFv('showNewsletter',v))}
    {check('Show “Powered by Storvia”',f.showPoweredBy,v=>setFv('showPoweredBy',v))}
   </div>
   {f.showNewsletter&&<><label htmlFor="hf-news-title">Newsletter title</label><input id="hf-news-title" className="input" maxLength={120} value={f.newsletterTitle||''} onChange={e=>setFv('newsletterTitle',e.target.value)}/></>}
   <label htmlFor="hf-copy">Copyright line (blank = © year + store name)</label><input id="hf-copy" className="input" maxLength={300} value={f.copyright||''} onChange={e=>setFv('copyright',e.target.value)}/>
   <h4>Footer columns (max 4)</h4>
   {live.footerMenu&&warn(<>“{live.footerMenu.title}” menu is showing in your footer — columns below won't show until you unassign it in <Link href={`/dashboard/${slug}/menus`} style={{fontWeight:700}}>Menus</Link>.</>)}
   {(f.columns||[]).map((col:any,i:number)=><div key={i} style={{border:'1px solid #eceaf4',borderRadius:12,padding:12,marginBottom:12}}>
    <div className="row" style={{marginBottom:10}}>
     <input className="input" style={{flex:1,minWidth:0}} aria-label={`Footer column ${i+1} title`} placeholder="Column title" maxLength={60} value={col.title}
      onChange={e=>{const a=[...f.columns];a[i]={...a[i],title:e.target.value};setFv('columns',a)}}/>
     <button type="button" className="btn secondary small" style={{minWidth:44,minHeight:44}} aria-label={`Move column ${i+1} up`} title="Move up" disabled={i===0} onClick={()=>setFv('columns',move(f.columns,i,-1))}>↑</button>
     <button type="button" className="btn secondary small" style={{minWidth:44,minHeight:44}} aria-label={`Move column ${i+1} down`} title="Move down" disabled={i===f.columns.length-1} onClick={()=>setFv('columns',move(f.columns,i,1))}>↓</button>
     <button type="button" className="btn danger small" style={{minHeight:44}} aria-label={`Remove column ${i+1}${col.title?` (${col.title})`:''}`} title="Remove column" onClick={()=>removeColumn(col)}>Remove</button>
    </div>
    {linkRows(col.links||[],l=>{const a=[...f.columns];a[i]={...a[i],links:l};setFv('columns',a)},`Footer column ${i+1}`)}
   </div>)}
   {(f.columns||[]).length<4
    ?<button type="button" className="btn secondary small" style={{minHeight:44}}
      onClick={()=>setFv('columns',[...(f.columns||[]),{title:'',links:[]}])}>+ Add column</button>
    :<p className="muted" role="status">4/4 columns - remove one to add another.</p>}
   {/* Result + errors where Save was tapped, not at the top of a long form. */}
   <div aria-live="polite" style={{marginTop:22}}>{msg&&<div ref={resultRef} tabIndex={-1} className="success">{msg}</div>}{err&&<div ref={resultRef} tabIndex={-1} className="error" role="alert">{err}</div>}</div>
   <button className="btn" disabled={busy||!dirty} style={{marginTop:10,width:'100%',justifyContent:'center',minHeight:48}} onClick={save}>{busy?'Saving…':'Save header & footer'}</button>
   <div style={{textAlign:'center'}}><SaveStatus dirty={dirty} busy={busy}/></div>
   <p style={{marginTop:12}}><Link className="btn secondary small" href={`/s/${slug}`} target="_blank" style={{minHeight:44}}>View storefront ↗</Link></p>
  </div>
  <div className="card" style={{padding:0,overflow:'hidden',background:theme.background,color:theme.text,fontFamily:theme.font}}>
   <p className="muted" style={{padding:'12px 16px 0'}}>Live preview</p>
   {live.countdown
    ?<div className="announce" style={{background:theme.accent}}>Countdown app bar — shoppers see this</div>
    :h.showAnnouncement&&theme.announcement&&<div className="announce" style={{background:theme.primary}}>{theme.announcement}</div>}
   <div className="row between" style={{padding:'14px 18px',background:parseColor(h.background)||(dark?theme.primary:'transparent'),color:parseColor(h.textColor)||(dark?'#fff':theme.text),borderBottom:'1px solid #eceaf4',flexWrap:'wrap'}}>
    {h.logoImage?<img src={h.logoImage} alt="" onError={()=>setLogoBroken(h.logoImage)} onLoad={()=>setLogoBroken('')} style={{width:h.logoWidth||140,maxHeight:48,objectFit:'contain'}}/>:<b style={{fontSize:20}}>{h.logoText||storeName}</b>}
    <span className="row" style={{flexWrap:'wrap'}}>{(live.headerMenu?live.headerMenu.items
     :[...(h.nav||[]).filter((l:LinkT)=>l.label&&(live.wishlist||l.href!=='/wishlist')).map((l:LinkT)=>l.label),
       ...(live.wishlist&&!(h.nav||[]).some((l:LinkT)=>l.href==='/wishlist')?['Wishlist']:[])]
     ).map((label:string,i:number)=><span key={i}>{label}</span>)}
     {h.showCart&&<span aria-hidden="true" style={{background:theme.accent,borderRadius:999,padding:'6px 14px',fontWeight:650}}>Cart</span>}</span>
   </div>
   <div style={{padding:'36px 18px',textAlign:'center'}} className="muted">— your store pages —</div>
   <div style={{background:parseColor(f.background)||theme.primary,color:parseColor(f.textColor)||'#d1d5db',padding:'24px 18px'}}>
    <div className="row between" style={{alignItems:'flex-start',flexWrap:'wrap',gap:24}}>
     <div style={{maxWidth:260}}><b style={{color:parseColor(f.textColor)||'#fff',fontSize:20}}>{storeName}</b>
      <p style={{margin:'8px 0'}}>{f.about||'Your store description'}</p>
      {f.showNewsletter&&<p style={{margin:0}}><b style={{color:parseColor(f.textColor)||'#fff'}}>{f.newsletterTitle||'Get offers first'}</b><br/>[ email ] [ Join ]</p>}</div>
     {(live.footerMenu?live.footerMenu.columns
       :(f.columns||[]).map((col:any)=>({title:col.title,links:(col.links||[])
         .filter((l:LinkT)=>l.label&&(live.wishlist||l.href!=='/wishlist')).map((l:LinkT)=>l.label)}))
      ).map((col:any,i:number)=><div key={i}><b style={{color:parseColor(f.textColor)||'#fff'}}>{col.title}</b>
      {col.links.map((label:string,j:number)=><div key={j} style={{marginTop:6}}>{label}</div>)}</div>)}
     {f.showPages&&<div><b style={{color:parseColor(f.textColor)||'#fff'}}>Pages</b><div style={{marginTop:6}} className="muted">your published pages</div></div>}
    </div>
    <p style={{marginTop:20}}>{f.copyright||`© ${new Date().getFullYear()} ${storeName}`}{f.showPoweredBy?' · Powered by Storvia':''}</p>
   </div>
  </div>
 </div>;
}
