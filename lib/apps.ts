import {parseJSON} from './utils';
export type AppDef={key:string;name:string;desc:string;icon:string;category:string};
export const APP_CATALOG:AppDef[]=[
 {key:'reviews',name:'Product Reviews',desc:'Star ratings and customer reviews on product pages.',icon:'star',category:'Sales'},
 {key:'wishlist',name:'Wishlist',desc:'Customers save favourite products for later.',icon:'gift',category:'Sales'},
 {key:'loyalty',name:'Loyalty Points',desc:'Customers earn points on every order.',icon:'zap',category:'Marketing'},
 {key:'abandoned',name:'Abandoned Cart Email',desc:'Capture checkout emails and send recovery emails.',icon:'mail',category:'Marketing'},
 {key:'freeshipping',name:'Free Shipping Bar',desc:'Progress bar in cart showing free-shipping goal.',icon:'cart',category:'Sales'},
 {key:'recently',name:'Recently Viewed',desc:'Shows products the customer viewed recently.',icon:'layers',category:'Sales'},
 {key:'countdown',name:'Announcement Countdown',desc:'Sale countdown banner on your storefront.',icon:'zap',category:'Marketing'},
 {key:'whatsapp',name:'WhatsApp Chat',desc:'Floating WhatsApp button with greeting card and prefilled message. Set number, label, position and delay in Apps.',icon:'users',category:'Support'},
 {key:'backinstock',name:'Back in Stock',desc:'Notify-me form on sold-out products.',icon:'box',category:'Sales'},
 {key:'quickbuy',name:'Sticky Buy Bar',desc:'Sticky add-to-cart bar on product pages (mobile).',icon:'cart',category:'Sales'},
];
export const APP_KEYS=APP_CATALOG.map(a=>a.key);
export function installedApps(store:{apps?:string|null}):string[]{
 const arr=parseJSON<any>(store?.apps,[]);
 return Array.isArray(arr)?arr.filter((k:any)=>APP_KEYS.includes(k)):[];
}
export function hasApp(store:{apps?:string|null},key:string){return installedApps(store).includes(key)}
