/** Per-theme demo products (Dec 22 2026): every theme has its OWN distinct
 * demo set. Auto-added when a theme is applied/selected and the store has
 * no products yet, so the full theme homepage never looks empty. Titles are
 * clearly demo ("Demo · …") so sellers can edit/delete them. Images are the
 * existing local public/products/*.webp files — no broken images. */
export interface DemoProduct{title:string;price:number;compareAt?:number;stock:number;featured:boolean;image:string;description:string}
const img=(n:string)=>`/products/${n}.webp`;
const d=(title:string,price:number,image:string,description:string,compareAt?:number):DemoProduct=>
 ({title:`Demo · ${title}`,price,compareAt,stock:40,featured:true,image:img(image),description});

export const THEME_DEMO_PRODUCTS:Record<string,DemoProduct[]> = {
 minimal:[
  d('Classic T-Shirt',1499,'classic-t-shirt','Soft cotton, everyday fit.',1999),
  d('Leather Wallet',2499,'leather-wallet','Premium finish, many pockets.'),
  d('Ceramic Vase Set',2799,'ceramic-vase-set','Hand-finished matte ceramic.',3599),
  d('Cotton Throw',2299,'cotton-throw-blanket','Soft woven cotton.',2999),
  d('LED Table Lamp',3299,'led-table-lamp','Warm-to-cool dimmable light.'),
  d('Scented Candle',899,'scented-candle','Soy wax, 40-hour burn.'),
 ],
 bold:[
  d('Wireless Headphones',7999,'wireless-headphones','Deep bass, long battery.',9999),
  d('Smart Watch',6499,'smart-watch','Fitness, calls, notifications.',8999),
  d('Bluetooth Speaker',3999,'bluetooth-speaker','Room-filling portable sound.'),
  d('Running Shoes',5999,'running-shoes','Light and comfortable.',7499),
  d('Denim Jacket',4499,'denim-jacket','Timeless all-season denim.',5999),
  d('USB-C Fast Charger',1299,'usb-c-charger','65W fast charging.',1799),
 ],
 elegant:[
  d('Luxury Perfume 50ml',4999,'luxury-perfume','Warm, long-lasting fragrance.'),
  d('Ceramic Vase Set',3499,'ceramic-vase-set','Atelier matte ceramic.',4299),
  d('Scented Candle',1499,'scented-candle','Hand-poured soy wax.'),
  d('Cotton Throw',3299,'cotton-throw-blanket','Woven natural cotton.',3999),
  d('Leather Wallet',3999,'leather-wallet','Full-grain leather finish.'),
  d('LED Table Lamp',4499,'led-table-lamp','Sculptural warm light.'),
 ],
 fresh:[
  d('Organic Honey 500g',1199,'organic-honey','Raw, unfiltered honey.',1499),
  d('Coffee Beans 250g',1699,'coffee-beans','Freshly roasted medium blend.'),
  d('Mixed Dry Fruits 500g',2199,'mixed-dry-fruits','Almonds, cashews, raisins.',2799),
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
  d('Ceramic Vase Set',5499,'ceramic-vase-set','Gallery matte ceramic.',6999),
 ],
 rose:[
  d('Vitamin C Serum',1899,'vitamin-c-serum','Brightening daily serum.',2499),
  d('Matte Lipstick',999,'matte-lipstick','Long-wear matte colour.'),
  d('Hydrating Moisturiser',1499,'hydrating-moisturiser','48-hour moisture.',1999),
  d('Luxury Perfume 50ml',4999,'luxury-perfume','Soft floral fragrance.'),
  d('Scented Candle',1199,'scented-candle','Rose soy candle.'),
  d('Cotton Throw',2499,'cotton-throw-blanket','Blush woven throw.',3199),
 ],
 zero:[
  d('Wireless Headphones',7999,'wireless-headphones','Deep bass, long battery.',9999),
  d('Smart Watch',6499,'smart-watch','Fitness, calls, notifications.',8999),
  d('Bluetooth Speaker',3999,'bluetooth-speaker','Room-filling portable sound.',4999),
  d('USB-C Fast Charger',1299,'usb-c-charger','65W fast charging.',1799),
  d('Running Shoes',5999,'running-shoes','Light and comfortable.',7499),
  d('Leather Wallet',2499,'leather-wallet','Premium finish, many pockets.'),
 ],
 market:[
  d('Wireless Headphones',4999,'wireless-headphones','Deal of the day.',7999),
  d('Classic T-Shirt',999,'classic-t-shirt','Soft cotton, everyday fit.',1499),
  d('Organic Honey 500g',899,'organic-honey','Raw, unfiltered honey.',1199),
  d('Running Shoes',3999,'running-shoes','Light and comfortable.',5999),
  d('Smart Watch',4499,'smart-watch','Fitness, calls, notifications.',6499),
  d('Ceramic Vase Set',1999,'ceramic-vase-set','Hand-finished matte ceramic.',2799),
 ],
 studio:[
  d('Ceramic Vase Set',2799,'ceramic-vase-set','Hand-finished matte ceramic.',3599),
  d('LED Table Lamp',3299,'led-table-lamp','Warm-to-cool dimmable light.',3999),
  d('Cotton Throw',2299,'cotton-throw-blanket','Soft woven cotton.',2999),
  d('Scented Candle',899,'scented-candle','Soy wax, 40-hour burn.',1199),
  d('Leather Wallet',2499,'leather-wallet','Premium finish, many pockets.'),
  d('Classic T-Shirt',1499,'classic-t-shirt','Soft cotton, everyday fit.',1999),
 ],
};
export const demoProductsForTheme=(key?:string|null)=>THEME_DEMO_PRODUCTS[key||'']||THEME_DEMO_PRODUCTS.minimal;
