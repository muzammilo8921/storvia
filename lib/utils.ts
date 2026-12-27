import {currencySymbol} from './countries';
export const slugify=(s:string)=>s.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60).replace(/-+$/,'')||'store';
export const money=(n:number,currency='Rs')=>`${currencySymbol(currency)} ${Number(n||0).toLocaleString(undefined,{maximumFractionDigits:2})}`;
export const parseJSON=<T,>(s:string|null|undefined,fallback:T):T=>{try{return s?JSON.parse(s):fallback}catch{return fallback}};
export type Theme={primary:string;accent:string;background:string;text:string;font:string;headingFont?:string;buttonText?:string;surface?:string;muted?:string;bodySize?:number;headingSize?:number;headingWeight?:number;announcement:string;heroTitle:string;heroText:string;heroImage:string;currency:string;preset?:string;headerStyle?:string;cardStyle?:string;radius?:number;announcementOn?:boolean;announcementLink?:string;announcementBg?:string;announcementFg?:string};
export const defaultTheme:Theme={primary:'#111827',accent:'#6d28d9',background:'#ffffff',text:'#111827',font:'Inter, system-ui, sans-serif',announcement:'Free delivery on orders over Rs 5,000',heroTitle:'Welcome to our store',heroText:'Quality products, honest prices, fast delivery.',heroImage:'/themes/minimal.webp',currency:'Rs',headingFont:'Inter, system-ui, sans-serif',buttonText:'#ffffff',surface:'#ffffff',muted:'#6b7280',bodySize:16,headingSize:34,headingWeight:800,preset:'minimal',headerStyle:'minimal',cardStyle:'flat',radius:0};
export type SectionBlock={id:string;title:string;text:string;image?:string;link?:string;enabled:boolean};
export type Section={id:string;type:string;title:string;text:string;enabled:boolean;html?:string;css?:string;image?:string;collectionSlug?:string;settings?:Record<string,string>;blocks?:SectionBlock[]};
export const defaultSections:Section[]=[
 {id:'hero',type:'hero',title:'Hero',text:'',enabled:true},
 {id:'featured',type:'featured',title:'Featured',text:'Our best picks',enabled:true},
 {id:'collections',type:'collections',title:'Collections',text:'Shop by collection',enabled:true},
 {id:'products',type:'products',title:'Products',text:'Latest arrivals',enabled:true},
 {id:'testimonials',type:'testimonials',title:'Loved by customers',text:'',enabled:true},
 {id:'newsletter',type:'newsletter',title:'Get offers first',text:'One email a week. No spam.',enabled:true},
];
export const defaultSettings={email:'',phone:'',address:'',shippingFee:250,freeShippingOver:5000,taxPercent:0,codEnabled:true,currency:'Rs',metaPixelId:'',tiktokPixelId:'',gaId:'',gtmId:''};
export const escapeHtml=(s:string)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] as string));
