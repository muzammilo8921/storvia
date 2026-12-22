import {z} from 'zod';
/** Header & footer editor (complete100/050).
 * Stored inside Store.theme JSON as theme.header / theme.footer — no schema
 * change, real DB state. Defaults reproduce the previous hardcoded chrome
 * exactly, so existing stores render unchanged until edited.
 * Link hrefs: store-relative paths ('/' home, '/shop', '/pages/about'),
 * absolute '/s/<slug>/...' paths, https://, mailto:, tel: or '#anchor'. */
const href=z.string().max(500).refine(v=>!v||/^(https?:\/\/|mailto:|tel:|#|\/)/i.test(v.trim()),{message:'Link must start with /, https://, mailto:, tel: or #.'});
const color=z.string().max(50).refine(v=>!v||/^#[0-9a-f]{3,8}$/i.test(v.trim()),{message:'Use a hex colour like #111827, or leave blank for the theme colour.'});
export const navLinkSchema=z.object({label:z.string().min(1).max(60),href});
export const headerSchema=z.object({
 logoText:z.string().max(80).default(''),           // blank = store name
 logoImage:z.string().max(2000).default(''),        // blank = text logo
 logoWidth:z.coerce.number().int().min(24).max(320).default(140),
 sticky:z.boolean().default(true),
 showAnnouncement:z.boolean().default(true),
 announcementLink:href.default(''),
 showCart:z.boolean().default(true),
 background:color.default(''),                      // blank = theme/headerStyle
 textColor:color.default(''),
 nav:z.array(navLinkSchema).max(12).default([]),
});
export const footerSchema=z.object({
 about:z.string().max(1000).default(''),            // blank = store description/category
 background:color.default(''),                      // blank = theme primary
 textColor:color.default(''),
 showContact:z.boolean().default(true),
 showSocial:z.boolean().default(true),
 showPages:z.boolean().default(true),               // published CMS pages column
 showNewsletter:z.boolean().default(false),
 newsletterTitle:z.string().max(120).default('Get offers first'),
 copyright:z.string().max(300).default(''),         // blank = © year store name
 showPoweredBy:z.boolean().default(true),
 columns:z.array(z.object({title:z.string().min(1).max(60),links:z.array(navLinkSchema).max(12)})).max(4).default([]),
});
export const headerFooterSchema=z.object({header:headerSchema,footer:footerSchema});
export type HeaderConfig=z.infer<typeof headerSchema>;
export type FooterConfig=z.infer<typeof footerSchema>;
export const defaultNav=[{label:'Home',href:'/'},{label:'Shop',href:'/shop'},{label:'Blog',href:'/blog'},{label:'Track',href:'/track'}];
export const defaultFooterColumns=[{title:'Help',links:[{label:'Blog',href:'/blog'},{label:'Track order',href:'/track'}]}];
/** Tolerant read: any malformed stored value falls back field-by-field to defaults. */
export function normalizeHeaderFooter(theme:any):{header:HeaderConfig;footer:FooterConfig}{
 const h=headerSchema.safeParse(theme?.header||{});
 const f=footerSchema.safeParse(theme?.footer||{});
 const header=h.success?h.data:headerSchema.parse({});
 const footer=f.success?f.data:footerSchema.parse({});
 if(!header.nav.length)header.nav=[...defaultNav];
 if(!footer.columns.length)footer.columns=JSON.parse(JSON.stringify(defaultFooterColumns));
 return{header,footer};
}
/** Resolve a stored href against the storefront base; blocks javascript:/data: etc. */
export function resolveHref(slug:string,raw:string):string{
 const v=String(raw||'').trim();
 if(!v||v==='/')return `/s/${slug}`;
 if(/^(https?:\/\/|mailto:|tel:|#)/i.test(v))return v;
 if(v.startsWith('/s/'))return v;
 if(v.startsWith('/'))return `/s/${slug}${v}`;
 return `/s/${slug}`;
}
export const isExternal=(raw:string)=>/^https?:\/\//i.test(String(raw||'').trim());
