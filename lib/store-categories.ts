// Shared store-category catalogue: signup "What will you sell?" dropdown
// and Dashboard → Settings → Category use this one list, so a category
// picked at signup is always valid (and editable) later in settings.
// `base` = which starter-product set seeds the store (see lib/onboarding).
export interface StoreCategoryOption{
 key:string;label:string;blurb:string;icon:string;
 suggestedTheme:string;collection:string;base:string;
}
export const STORE_CATEGORY_OPTIONS:StoreCategoryOption[]=[
 {key:'Clothing',label:'Clothing & Fashion',blurb:'Fashion, apparel & accessories',icon:'👕',suggestedTheme:'minimal',collection:'New Arrivals',base:'Clothing'},
 {key:'Shoes',label:'Shoes & Footwear',blurb:'Sneakers, sandals & formal shoes',icon:'👟',suggestedTheme:'bold',collection:'Best Sellers',base:'Clothing'},
 {key:'Jewelry',label:'Jewelry',blurb:'Rings, necklaces & earrings',icon:'💍',suggestedTheme:'luxe',collection:'Signature Pieces',base:'Beauty'},
 {key:'Watches',label:'Watches',blurb:'Luxury, smart & everyday watches',icon:'⌚',suggestedTheme:'luxe',collection:'Timepieces',base:'Electronics'},
 {key:'Bags',label:'Bags & Wallets',blurb:'Handbags, backpacks & wallets',icon:'👜',suggestedTheme:'elegant',collection:'New Arrivals',base:'Clothing'},
 {key:'Eyewear',label:'Eyewear & Sunglasses',blurb:'Sunglasses & optical frames',icon:'🕶️',suggestedTheme:'minimal',collection:'New Arrivals',base:'Clothing'},
 {key:'Electronics',label:'Electronics & Gadgets',blurb:'Gadgets, audio & accessories',icon:'🎧',suggestedTheme:'bold',collection:'Best Sellers',base:'Electronics'},
 {key:'Mobile Accessories',label:'Mobile Accessories',blurb:'Cases, chargers & earbuds',icon:'📱',suggestedTheme:'bold',collection:'Best Sellers',base:'Electronics'},
 {key:'Computers',label:'Computers & Laptops',blurb:'PCs, laptops & peripherals',icon:'💻',suggestedTheme:'minimal',collection:'Best Sellers',base:'Electronics'},
 {key:'Gaming',label:'Gaming',blurb:'Consoles, games & gear',icon:'🎮',suggestedTheme:'bold',collection:'Best Sellers',base:'Electronics'},
 {key:'Beauty',label:'Beauty & Makeup',blurb:'Skincare, makeup & fragrance',icon:'💄',suggestedTheme:'rose',collection:'Glow Picks',base:'Beauty'},
 {key:'Skincare',label:'Skincare',blurb:'Serums, creams & cleansers',icon:'🧴',suggestedTheme:'rose',collection:'Glow Picks',base:'Beauty'},
 {key:'Hair Care',label:'Hair Care',blurb:'Oils, shampoos & styling',icon:'💇',suggestedTheme:'rose',collection:'Glow Picks',base:'Beauty'},
 {key:'Fragrance',label:'Perfumes & Fragrance',blurb:'Perfumes, attars & body sprays',icon:'🌸',suggestedTheme:'luxe',collection:'Signature Scents',base:'Beauty'},
 {key:'Food',label:'Food & Snacks',blurb:'Snacks, groceries & gourmet',icon:'🍯',suggestedTheme:'fresh',collection:'Fresh Favourites',base:'Food'},
 {key:'Grocery',label:'Grocery & Kiryana',blurb:'Daily essentials & pantry',icon:'🛒',suggestedTheme:'fresh',collection:'Fresh Favourites',base:'Food'},
 {key:'Bakery',label:'Bakery & Sweets',blurb:'Cakes, biscuits & mithaas',icon:'🍰',suggestedTheme:'rose',collection:'Fresh Favourites',base:'Food'},
 {key:'Coffee & Tea',label:'Coffee & Tea',blurb:'Beans, blends & brewing',icon:'☕',suggestedTheme:'elegant',collection:'Fresh Favourites',base:'Food'},
 {key:'Home',label:'Home & Living',blurb:'Decor, furniture & living',icon:'🏠',suggestedTheme:'elegant',collection:'Home Essentials',base:'Home'},
 {key:'Furniture',label:'Furniture',blurb:'Sofas, beds, tables & chairs',icon:'🛋️',suggestedTheme:'elegant',collection:'Home Essentials',base:'Home'},
 {key:'Kitchen',label:'Kitchen & Dining',blurb:'Cookware, crockery & tools',icon:'🍳',suggestedTheme:'fresh',collection:'Home Essentials',base:'Home'},
 {key:'Appliances',label:'Home Appliances',blurb:'Kitchen & home machines',icon:'🔌',suggestedTheme:'minimal',collection:'Best Sellers',base:'Electronics'},
 {key:'Sports',label:'Sports & Fitness',blurb:'Fitness, outdoor & gear',icon:'🏋️',suggestedTheme:'fresh',collection:'Gear Up',base:'Sports'},
 {key:'Health',label:'Health & Wellness',blurb:'Vitamins, care & wellness',icon:'💊',suggestedTheme:'fresh',collection:'Glow Picks',base:'Beauty'},
 {key:'Baby',label:'Baby & Mother',blurb:'Baby care, clothes & feeding',icon:'👶',suggestedTheme:'rose',collection:'New Arrivals',base:'Clothing'},
 {key:'Kids',label:'Kids & Toys',blurb:'Kids fashion, toys & games',icon:'🧸',suggestedTheme:'fresh',collection:'New Arrivals',base:'Clothing'},
 {key:'Books',label:'Books & Stationery',blurb:'Books, notebooks & supplies',icon:'📚',suggestedTheme:'elegant',collection:'Featured',base:'General'},
 {key:'Art & Craft',label:'Art & Handmade',blurb:'Handmade, art & crafts',icon:'🎨',suggestedTheme:'elegant',collection:'Featured',base:'Home'},
 {key:'Automotive',label:'Automotive & Parts',blurb:'Car & bike accessories',icon:'🚗',suggestedTheme:'bold',collection:'Best Sellers',base:'Electronics'},
 {key:'Pets',label:'Pet Supplies',blurb:'Pet food, toys & care',icon:'🐾',suggestedTheme:'fresh',collection:'Featured',base:'General'},
 {key:'Garden',label:'Garden & Plants',blurb:'Plants, seeds & tools',icon:'🌱',suggestedTheme:'fresh',collection:'Home Essentials',base:'Home'},
 {key:'Tools',label:'Tools & Hardware',blurb:'Tools, hardware & DIY',icon:'🛠️',suggestedTheme:'bold',collection:'Best Sellers',base:'Electronics'},
 {key:'Islamic',label:'Islamic Products',blurb:'Quran, prayer & modest wear',icon:'🕌',suggestedTheme:'elegant',collection:'Featured',base:'General'},
 {key:'Wedding',label:'Wedding & Events',blurb:'Bridal, decor & party supplies',icon:'💐',suggestedTheme:'rose',collection:'Signature Pieces',base:'Beauty'},
 {key:'Digital',label:'Digital Products',blurb:'Ebooks, courses & downloads',icon:'💾',suggestedTheme:'minimal',collection:'Featured',base:'General'},
 {key:'Services',label:'Services',blurb:'Bookings, repairs & services',icon:'🧰',suggestedTheme:'minimal',collection:'Featured',base:'General'},
 {key:'General',label:'General Store',blurb:'A bit of everything',icon:'🏪',suggestedTheme:'minimal',collection:'Featured',base:'General'},
 {key:'Other',label:'Other',blurb:'Something else entirely',icon:'✨',suggestedTheme:'minimal',collection:'Featured',base:'General'},
];
export const STORE_CATEGORY_KEYS=STORE_CATEGORY_OPTIONS.map(c=>c.key);
// Legacy values older stores may already carry — still accepted in settings.
export const LEGACY_STORE_CATEGORIES=['Fashion','Home & Living','Food & Grocery','Digital Products'];
