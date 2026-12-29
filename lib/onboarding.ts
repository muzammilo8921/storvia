import {allCurrencies} from './countries';
import {STORE_CATEGORY_OPTIONS} from './store-categories';
import {THEME_PRESETS} from './themes';
import {defaultTheme,slugify,type Theme} from './utils';
import {isImpersonatingSlug} from './slug-guard';

/** Create-store onboarding: shared (client+server) catalogue & helpers.
 *  No prisma imports here so the wizard component can import it safely. */

export {RESERVED_SLUGS} from './slug-guard';
import {RESERVED_SLUGS} from './slug-guard';

export interface StarterProduct{title:string;price:number;compareAt?:number;stock:number;featured:boolean;image:string;description:string}
export interface StoreCategory{key:string;label:string;blurb:string;icon:string;suggestedTheme:string;collection:string;products:StarterProduct[]}

/* Starter product photos are LOCAL files in public/products/ (downloaded
 * once, 2026-12-22). Hotlinking Unsplash broke storefront cards whenever
 * the external host was unreachable, and one seed URL had died (404). */
const img=(name:string)=>`/products/${name}.webp`;
const BASE_CATEGORIES:Omit<StoreCategory,'icon'>[]=[
 {key:'Clothing',label:'Clothing',blurb:'Fashion, apparel & accessories',suggestedTheme:'minimal',collection:'New Arrivals',products:[
  {title:'Classic T-Shirt',price:1499,compareAt:1999,stock:50,featured:true,image:img('classic-t-shirt'),description:'Soft cotton, everyday fit.'},
  {title:'Denim Jacket',price:4499,compareAt:5999,stock:25,featured:true,image:img('denim-jacket'),description:'Timeless denim, all-season layer.'},
  {title:'Running Shoes',price:5999,compareAt:7499,stock:30,featured:false,image:img('running-shoes'),description:'Light and comfortable.'},
  {title:'Leather Wallet',price:2499,stock:40,featured:false,image:img('leather-wallet'),description:'Premium finish, many pockets.'}]},
 {key:'Electronics',label:'Electronics',blurb:'Gadgets, audio & accessories',suggestedTheme:'bold',collection:'Best Sellers',products:[
  {title:'Wireless Headphones',price:7999,compareAt:9999,stock:20,featured:true,image:img('wireless-headphones'),description:'Deep bass, long battery.'},
  {title:'Smart Watch',price:6499,compareAt:8999,stock:35,featured:true,image:img('smart-watch'),description:'Fitness, calls and notifications.'},
  {title:'Bluetooth Speaker',price:3999,stock:45,featured:false,image:img('bluetooth-speaker'),description:'Room-filling sound, portable size.'},
  {title:'USB-C Fast Charger',price:1299,compareAt:1799,stock:100,featured:false,image:img('usb-c-charger'),description:'65W fast charging, braided cable.'}]},
 {key:'Beauty',label:'Beauty',blurb:'Skincare, makeup & fragrance',suggestedTheme:'rose',collection:'Glow Picks',products:[
  {title:'Vitamin C Serum',price:1899,compareAt:2499,stock:60,featured:true,image:img('vitamin-c-serum'),description:'Brightening daily serum.'},
  {title:'Matte Lipstick',price:999,stock:80,featured:true,image:img('matte-lipstick'),description:'Long-wear matte colour.'},
  {title:'Hydrating Moisturiser',price:1499,compareAt:1999,stock:55,featured:false,image:img('hydrating-moisturiser'),description:'48-hour moisture, all skin types.'},
  {title:'Luxury Perfume 50ml',price:4999,stock:20,featured:false,image:img('luxury-perfume'),description:'Warm, long-lasting fragrance.'}]},
 {key:'Food',label:'Food',blurb:'Snacks, groceries & gourmet',suggestedTheme:'fresh',collection:'Fresh Favourites',products:[
  {title:'Organic Honey 500g',price:1199,compareAt:1499,stock:70,featured:true,image:img('organic-honey'),description:'Raw, unfiltered honey.'},
  {title:'Roasted Coffee Beans 250g',price:1699,stock:50,featured:true,image:img('coffee-beans'),description:'Freshly roasted, medium blend.'},
  {title:'Mixed Dry Fruits 500g',price:2199,compareAt:2799,stock:40,featured:false,image:img('mixed-dry-fruits'),description:'Almonds, cashews and raisins.'},
  {title:'Artisan Chocolate Box',price:1499,stock:45,featured:false,image:img('chocolate-box'),description:'Handmade assorted chocolates.'}]},
 {key:'Home',label:'Home',blurb:'Decor, furniture & living',suggestedTheme:'elegant',collection:'Home Essentials',products:[
  {title:'Ceramic Vase Set',price:2799,compareAt:3599,stock:30,featured:true,image:img('ceramic-vase-set'),description:'Hand-finished matte ceramic.'},
  {title:'Scented Candle',price:899,stock:90,featured:true,image:img('scented-candle'),description:'Soy wax, 40-hour burn.'},
  {title:'Cotton Throw Blanket',price:2299,compareAt:2999,stock:35,featured:false,image:img('cotton-throw-blanket'),description:'Soft woven cotton throw.'},
  {title:'LED Table Lamp',price:3299,stock:25,featured:false,image:img('led-table-lamp'),description:'Warm-to-cool dimmable light.'}]},
 {key:'Sports',label:'Sports',blurb:'Fitness, outdoor & gear',suggestedTheme:'fresh',collection:'Gear Up',products:[
  {title:'Adjustable Dumbbell 10kg',price:5499,compareAt:6999,stock:20,featured:true,image:img('adjustable-dumbbell'),description:'Space-saving home workout.'},
  {title:'Yoga Mat Pro',price:1999,stock:60,featured:true,image:img('yoga-mat'),description:'6mm non-slip cushioning.'},
  {title:'Insulated Sports Bottle',price:1299,compareAt:1699,stock:80,featured:false,image:img('sports-bottle'),description:'Keeps drinks cold 24 hours.'},
  {title:'Resistance Bands Set',price:1499,stock:70,featured:false,image:img('resistance-bands'),description:'Five levels, carry bag included.'}]},
 {key:'General',label:'General',blurb:'A bit of everything',suggestedTheme:'minimal',collection:'Featured',products:[
  {title:'Classic T-Shirt',price:1499,compareAt:1999,stock:50,featured:true,image:img('classic-t-shirt'),description:'Soft cotton, everyday fit.'},
  {title:'Wireless Headphones',price:7999,compareAt:9999,stock:20,featured:true,image:img('wireless-headphones'),description:'Deep bass, long battery.'},
  {title:'Leather Wallet',price:2499,stock:40,featured:false,image:img('leather-wallet'),description:'Premium finish, many pockets.'},
  {title:'Scented Candle',price:899,stock:90,featured:false,image:img('scented-candle'),description:'Soy wax, 40-hour burn.'}]},
];

// Full category catalogue for the "What will you sell?" dropdown: every
// option from lib/store-categories, seeded with its base starter products.
export const STORE_CATEGORIES:StoreCategory[]=STORE_CATEGORY_OPTIONS.map(o=>{
 const base=BASE_CATEGORIES.find(c=>c.key===o.base)||BASE_CATEGORIES[BASE_CATEGORIES.length-1];
 return {key:o.key,label:o.label,blurb:o.blurb,icon:o.icon,suggestedTheme:o.suggestedTheme,collection:o.collection,products:base.products};
});
export const categoryByKey=(key?:string|null)=>STORE_CATEGORIES.find(c=>c.key===key)||STORE_CATEGORIES.find(c=>c.key==='General')!;
export const isValidCategory=(key?:string|null)=>STORE_CATEGORIES.some(c=>c.key===key);

/** Normalised, non-reserved slug candidate for a name/requested slug. */
export function onboardingSlug(name:string,requested?:string){
 let base=slugify(requested||name);
 if(isImpersonatingSlug(base))base='my-store'; // same typosquat guard as rename
 else if(RESERVED_SLUGS.has(base)||base.length<3||/^\d+$/.test(base))base=`${base}-store`;
 // One length everywhere (create/check-slug/rename): cap at the rename
 // limit so the wizard never promises an address rename would refuse.
 let out=base.slice(0,40).replace(/-+$/,'')||'my-store';
 // Post-truncation recheck (batch65 punctuation/derive): slicing a
 // derived name at 40 could land on numbers-only ('123…a' -> '123…')
 // or a reserved word, which create then 409'd for a name-derived
 // slug the seller never typed. Derive a valid suffix instead.
 if(RESERVED_SLUGS.has(out)||isImpersonatingSlug(out)||/^\d+$/.test(out)||out.length<3)
  out=`${out.slice(0,34).replace(/-+$/,'')}-store`;
 return out;
}

/** Full store theme JSON object for the chosen preset (distinct per preset). */
export function themeForStore(themeKey:string|undefined,storeName:string,description:string,currency:string):Theme{
 const preset=THEME_PRESETS.find(t=>t.key===themeKey)||THEME_PRESETS[0];
 return {...defaultTheme,...preset.theme,preset:preset.key,
  heroTitle:`Welcome to ${storeName}`,
  heroText:description.trim()||defaultTheme.heroText,
  currency:currency||defaultTheme.currency};
}

export const CURRENCIES=[...allCurrencies().map(c=>c.code),'Rs','$','€','£'];

/** Post-create checklist shown on the success screen / dashboard. */
export function onboardingChecklist(slug:string){
 return [
  {label:'Apni live store dekhein',href:`/s/${slug}`},
  {label:'Starter products theek karein ya badlein',href:`/dashboard/${slug}/products`},
  {label:'Theme aur sections apni marzi ke karein (Customize)',href:`/dashboard/${slug}/theme`},
  {label:'Delivery, phone aur payment settings lagayein',href:`/dashboard/${slug}/settings`},
  {label:'Store ka link customers ko bhejein',href:`/s/${slug}`},
 ];
}
