import {z} from 'zod';
import {isPublicHttpUrl,isSafeInternalPath,isSafeActionLink} from './url-guard';
import {strictNumber} from './validation';
import {isImpersonatingStoreName} from './slug-guard'; // dec31-next144
/** Header & footer editor (complete100/050).
 * Stored inside Store.theme JSON as theme.header / theme.footer — no schema
 * change, real DB state. Defaults reproduce the previous hardcoded chrome
 * exactly, so existing stores render unchanged until edited.
 * Link hrefs: store-relative paths ('/' home, '/shop', '/pages/about'),
 * absolute '/s/<slug>/...' paths, https://, mailto:, tel: or '#anchor'. */
// External links must be public http(s): a loopback href probes every
// shopper's own machine and userinfo (https://trusted@evil) phishes;
// '//evil' / '/\\evil' are protocol-relative, not store paths.
export const isSafeNavHref=(raw:string)=>{const v=String(raw||'').trim();
 // dec29-next64: mailto/tel were prefix-only (mailto:?bcc= silent copy,
 // tel:LETTERS) — strict action-link shape; #anchor unchanged.
 return !v||v.startsWith('#')||(/^(mailto:|tel:)/i.test(v)&&isSafeActionLink(v))||isSafeInternalPath(v)||isPublicHttpUrl(v)};
const href=z.string().max(500).refine(isSafeNavHref,{message:'Link must start with /, https://, mailto:, tel: or #.'});
const color=z.string().max(50).refine(v=>!v||/^#[0-9a-f]{3,8}$/i.test(v.trim()),{message:'Use a hex colour like #111827, or leave blank for the theme colour.'});
export const navLinkSchema=z.object({label:z.string().min(1).max(60),href});
/* Stored "false"/0/'0' failed z.boolean, so ONE bad flag discarded
   the WHOLE header/footer to defaults — custom nav, logo and every
   other setting vanished (next50 probe). Recognised variants count;
   anything else still fails the field (write path stays strict). */
const boolField=(d:boolean)=>z.preprocess(v=>
 v===true||v===1||(typeof v==='string'&&['true','1'].includes(v.trim().toLowerCase()))?true
 :v===false||v===0||(typeof v==='string'&&['false','0'].includes(v.trim().toLowerCase()))?false
 :v,z.boolean().default(d));
export const headerSchema=z.object({
 // dec31-next144: logo text IS the store identity in the header — an
 // impersonating one ("Storvia Official") bypassed the store-name
 // guard. Refused at save (editor + theme publish share this schema);
 // normalizeHeaderFooter drops a legacy stored one to '' (store name).
 logoText:z.string().max(80).refine(v=>!isImpersonatingStoreName(v),
  {message:'Logo text cannot claim to be Storvia or an official/security/billing team.'}).default(''), // blank = store name
 logoImage:z.string().max(2000).default(''),        // blank = text logo
 logoWidth:strictNumber(z.number().int().min(24).max(320).default(140)), /* z.coerce turned true/''/null into 1/0/0 */
 sticky:boolField(true),
 showAnnouncement:boolField(true),
 announcementLink:href.default(''),
 showCart:boolField(true),
 background:color.default(''),                      // blank = theme/headerStyle
 textColor:color.default(''),
 nav:z.array(navLinkSchema).max(12).default([]),
});
export const footerSchema=z.object({
 about:z.string().max(1000).default(''),            // blank = store description/category
 background:color.default(''),                      // blank = theme primary
 textColor:color.default(''),
 showContact:boolField(true),
 showSocial:boolField(true),
 showPages:boolField(true),               // published CMS pages column
 showNewsletter:boolField(false),
 newsletterTitle:z.string().max(120).default('Get offers first'),
 copyright:z.string().max(300).default(''),         // blank = © year store name
 showPoweredBy:boolField(true),
 columns:z.array(z.object({title:z.string().min(1).max(60),links:z.array(navLinkSchema).max(12)})).max(4).default([]),
});
export const headerFooterSchema=z.object({header:headerSchema,footer:footerSchema});
export type HeaderConfig=z.infer<typeof headerSchema>;
export type FooterConfig=z.infer<typeof footerSchema>;
export const defaultNav=[{label:'Home',href:'/'},{label:'Shop',href:'/shop'},{label:'Blog',href:'/blog'},{label:'Track',href:'/track'}];
export const defaultFooterColumns=[{title:'Help',links:[{label:'Blog',href:'/blog'},{label:'Track order',href:'/track'}]}];
/** Tolerant read: any malformed stored value falls back field-by-field to defaults. */
export function normalizeHeaderFooter(theme:any):{header:HeaderConfig;footer:FooterConfig}{
 // Legacy stored hrefs that the stricter guard now rejects must drop to
 // '/' link-by-link, not fail the whole header/footer back to defaults.
 const cleanLinks=(links:any)=>Array.isArray(links)
  ?links.map((l:any)=>l&&typeof l==='object'&&!isSafeNavHref(String(l.href||''))?{...l,href:'/'}:l):links;
 const rawHeader=theme?.header&&typeof theme.header==='object'
  ?{...theme.header,nav:cleanLinks(theme.header.nav),
    announcementLink:isSafeNavHref(String(theme.header.announcementLink||''))?theme.header.announcementLink:''}:{};
 const rawFooter=theme?.footer&&typeof theme.footer==='object'
  ?{...theme.footer,columns:Array.isArray(theme.footer.columns)
    ?theme.footer.columns.map((c:any)=>c&&typeof c==='object'?{...c,links:cleanLinks(c.links)}:c)
    :theme.footer.columns}:{};
 /* Field-by-field, as the docstring always claimed: one corrupt
    field (bad colour, logoWidth "abc", one broken nav link) used
    to reset every other header/footer setting to defaults. */
 const fieldwise=(schema:any,raw:any)=>{
  const out:any={};
  for(const k of Object.keys(schema.shape)){
   const v=raw?.[k];
   if(Array.isArray(v)&&(k==='nav'||k==='columns')){
    const itemSchema=k==='nav'?navLinkSchema
     :z.object({title:z.string().min(1).max(60),links:z.array(navLinkSchema).max(12)});
    out[k]=v.map((it:any)=>{
     if(k==='columns'&&it&&typeof it==='object'&&Array.isArray(it.links))
      it={...it,links:it.links.filter((l:any)=>navLinkSchema.safeParse(l).success)};
     const r=itemSchema.safeParse(it);return r.success?r.data:null;})
     .filter(Boolean).slice(0,k==='nav'?12:4);
    continue;}
   const r=schema.shape[k].safeParse(v);
   out[k]=r.success?r.data:schema.shape[k].parse(undefined);}
  return out;};
 const header=fieldwise(headerSchema,rawHeader) as HeaderConfig;
 const footer=fieldwise(footerSchema,rawFooter) as FooterConfig;
 // Stored logo URLs predate any guard and render as <img src> to every
 // shopper: drop loopback/userinfo/protocol-relative values to the text
 // logo instead of failing the whole header back to defaults.
 const logo=String(header.logoImage||'').trim();
 if(logo&&!/^data:image\/(png|jpe?g|gif|webp|avif);/i.test(logo)
  &&!isSafeInternalPath(logo)&&!isPublicHttpUrl(logo))header.logoImage='';
 if(!header.nav.length)header.nav=[...defaultNav];
 if(!footer.columns.length)footer.columns=JSON.parse(JSON.stringify(defaultFooterColumns));
 return{header,footer};
}
/** Resolve a stored href against the storefront base; blocks javascript:/data: etc. */
export function resolveHref(slug:string,raw:string):string{
 const v=String(raw||'').trim();
 if(!v||v==='/')return `/s/${slug}`;
 if(v.startsWith('#'))return v;
 if(/^(mailto:|tel:)/i.test(v))return isSafeActionLink(v)?v:`/s/${slug}`; // stored bcc/header-injection mailto falls home
 // Stored rows are re-filtered at render: loopback/userinfo external
 // hrefs and protocol-relative paths fall back to the store home.
 if(/^https?:\/\//i.test(v))return isPublicHttpUrl(v)?v:`/s/${slug}`;
 if(!isSafeInternalPath(v))return `/s/${slug}`;
 if(v.startsWith('/s/'))return v;
 return `/s/${slug}${v}`;
}
export const isExternal=(raw:string)=>/^https?:\/\//i.test(String(raw||'').trim());
