/** Per-theme starter products: every theme has its OWN distinct starter
 * set. Added at store creation only when the seller explicitly opts in
 * (off by default; no demo store), so a new store's homepage need not look
 * empty; switching themes later does not add or replace products. Titles
 * are clearly starter ("Starter · …") so sellers can edit/delete them.
 * Images are the existing local public/products/*.webp files. */
export interface DemoProduct{title:string;price:number;compareAt?:number;stock:number;featured:boolean;image:string;description:string}
const img=(n:string)=>`/products/${n}.webp`;
const d=(title:string,price:number,image:string,description:string,compareAt?:number):DemoProduct=>
 ({title:`Starter · ${title}`,price,compareAt,stock:40,featured:true,image:img(image),description});

export const THEME_DEMO_PRODUCTS:Record<string,DemoProduct[]> = {
 minimal:[
  d('Classic T-Shirt',1499,'classic-t-shirt','Soft cotton, everyday fit.',1999),
  d('Leather Wallet',2499,'leather-wallet','Premium finish, many pockets.'),
  d('Two-Seat Sofa',34999,'ceramic-vase-set','Compact fabric sofa for living rooms.',44999),
  d('Bedroom Throw Set',3299,'cotton-throw-blanket','Soft bedding throw, calm colours.',4299),
  d('LED Table Lamp',3299,'led-table-lamp','Warm-to-cool dimmable light.'),
  d('Scented Candle',899,'scented-candle','Soy wax, 40-hour burn.'),
 ],
 bold:[
  d('Denim Jacket',4499,'denim-jacket','Heavy denim, boxy street fit.',5999),
  d('Running Shoes',5999,'running-shoes','Light and comfortable.',7499),
  d('Classic T-Shirt',1299,'classic-t-shirt','Heavy cotton, bold print fit.',1799),
  d('Sports Bottle',999,'sports-bottle','Steel bottle, gym-ready.',1399),
  d('Yoga Mat Pro',1799,'yoga-mat','6mm non-slip cushioning.',2399),
  d('Leather Wallet',1999,'leather-wallet','Slim street wallet.',2799),
 ],
 elegant:[
  d('Luxury Perfume 50ml',4999,'luxury-perfume','Warm, long-lasting fragrance.'),
  d('Atelier Sofa',54999,'ceramic-vase-set','Tailored fabric, atelier finish.',69999),
  d('Scented Candle',1499,'scented-candle','Hand-poured soy wax.'),
  d('Bedroom Throw Set',4299,'cotton-throw-blanket','Woven natural cotton bedding.',5299),
  d('Leather Wallet',3999,'leather-wallet','Full-grain leather finish.'),
  d('LED Table Lamp',4499,'led-table-lamp','Sculptural warm light.'),
 ],
 fresh:[
  d('Fresh Watermelon',499,'organic-honey','Sweet, ripe, ready to slice.',699),
  d('Coffee Beans 250g',1699,'coffee-beans','Freshly roasted medium blend.'),
  d('Assorted Chocolates',1499,'mixed-dry-fruits','Handmade chocolate assortment.',1999),
  d('Chocolate Box',1499,'chocolate-box','Handmade assorted chocolates.'),
  d('Yoga Mat Pro',1999,'yoga-mat','6mm non-slip cushioning.',2599),
  d('Sports Bottle',1299,'sports-bottle','Cold for 24 hours.',1699),
 ],
 luxe:[
  d('Luxury Perfume 50ml',8999,'luxury-perfume','Noir edition fragrance.',11999),
  d('Leather Wallet',5999,'leather-wallet','Champagne-stitched leather.'),
  d('Smart Watch',12999,'smart-watch','Gold-case smart watch.',15999),
  d('Wireless Headphones',14999,'wireless-headphones','Studio sound, matte black.',18999),
  d('Scented Candle',2499,'scented-candle','Black amber soy candle.'),
  d('Gallery Sofa',74999,'ceramic-vase-set','Statement sofa, gallery finish.',89999),
 ],
 rose:[
  d('Body Lotion',1299,'vitamin-c-serum','Soft daily moisture.',1699),
  d('Matte Lipstick',999,'matte-lipstick','Long-wear matte colour.'),
  d('Hydrating Moisturiser',1499,'hydrating-moisturiser','48-hour moisture.',1999),
  d('Luxury Perfume 50ml',4999,'luxury-perfume','Soft floral fragrance.'),
  d('Scented Candle',1199,'scented-candle','Rose soy candle.'),
  d('Bedroom Throw Set',3499,'cotton-throw-blanket','Blush bedding throw set.',4499),
 ],
 zero:[
  d('Wireless Headphones',8999,'wireless-headphones','ANC over-ear, 40-hour battery.',11999),
  d('Smart Watch',7499,'smart-watch','AMOLED display, calls + fitness.',9999),
  d('Bluetooth Speaker',4599,'bluetooth-speaker','Portable speaker, deep bass.',5999),
  d('USB-C Fast Charger',1499,'usb-c-charger','65W GaN fast charging.',1999),
  d('Core Workout Mat',2499,'adjustable-dumbbell','Cushioned mat for core training.',3299),
  d('Spin Bike',49999,'resistance-bands','Studio spin bike, smooth ride.',64999),
 ],
 market:[
  d('Wireless Headphones',4999,'wireless-headphones','Deal of the day.',7999),
  d('Classic T-Shirt',999,'classic-t-shirt','Soft cotton, everyday fit.',1499),
  d('Fresh Watermelon',399,'organic-honey','Deal of the day.',599),
  d('Running Shoes',3999,'running-shoes','Light and comfortable.',5999),
  d('Smart Watch',4499,'smart-watch','Fitness, calls, notifications.',6499),
  d('Two-Seat Sofa',27999,'ceramic-vase-set','Compact fabric sofa.',37999),
 ],
 studio:[
  d('LED Table Lamp',2899,'led-table-lamp','Dimmable desk + bedside light.',3799),
  d('Studio Sofa',29999,'ceramic-vase-set','Small-space studio sofa.',39999),
  d('Bedroom Throw Set',2799,'cotton-throw-blanket','Soft bedding throw set.',3599),
  d('Scented Candle',749,'scented-candle','Soy wax, calm evening scent.',999),
  d('Coffee Beans 250g',1399,'coffee-beans','Medium roast, whole bean.',1799),
  d('Chocolate Box',1199,'chocolate-box','Assorted chocolates for guests.',1599),
 ],
};
export const demoProductsForTheme=(key?:string|null)=>
  (key&&Object.prototype.hasOwnProperty.call(THEME_DEMO_PRODUCTS,key)?THEME_DEMO_PRODUCTS[key]:THEME_DEMO_PRODUCTS.minimal);
