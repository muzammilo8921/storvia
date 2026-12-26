// CSV import/export/migration tests (FEATURE-PARITY E1–E7, orders #11,
// customers A15). Run: node scripts/test-csv-migration.mjs
// Imports the TS libs directly (Node type-stripping); fixtures are
// Shopify/WooCommerce-shaped, no store data is touched.
import assert from 'node:assert';
import { createJiti } from 'jiti';
const jiti = createJiti(import.meta.url);
const { parseProductCsv, productsExportCsv } = await jiti.import('../lib/product-csv.ts');
const { parseOrderCsv, ordersExportCsv } = await jiti.import('../lib/order-csv.ts');
const { parseCustomerCsv, customersExportCsv } = await jiti.import('../lib/customer-csv.ts');

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

// --- Shopify products: variant + image rows grouped, nothing dropped ---
const shopifyProducts = [
  'Handle,Title,Body (HTML),Vendor,Type,Tags,Published,Option1 Name,Option1 Value,Option2 Name,Option2 Value,Variant SKU,Variant Grams,Variant Inventory Tracker,Variant Inventory Qty,Variant Inventory Policy,Variant Fulfillment Service,Variant Price,Variant Compare At Price,Variant Requires Shipping,Variant Taxable,Variant Barcode,Image Src,Image Position,Image Alt Text,Variant Image,SEO Title,SEO Description,Status',
  'shirt,Shirt,<p>Soft</p>,Acme,Shirts,"cotton, summer",TRUE,Size,M,Colour,Red,SH-M-R,300,shopify,10,continue,manual,1999,2499,TRUE,TRUE,123456,https://img.example/1.jpg,1,Front,https://img.example/red.jpg,Shirt SEO,Buy shirt,active',
  'shirt,,,,,,,Size,L,Colour,Red,SH-L-R,320,shopify,5,deny,manual,2199,,TRUE,TRUE,123457,https://img.example/2.jpg,2,Back,, , ,',
  'shirt,,,,,,,,,,,,,,,,,,,,https://img.example/3.jpg,3,Detail,,,,',
  'mug,Mug,<p>Cup</p>,Acme,Mugs,,FALSE,Title,Default Title,,,MUG-1,200,,20,deny,manual,999,,TRUE,TRUE,,https://img.example/mug.jpg,1,Mug,,,draft',
  'bad,Bad,,,,,,,Size,M,,,BAD-1,0,shopify,-1,deny,manual,-5,,TRUE,TRUE,,,,,,,,active',
].join('\n');
const sp = parseProductCsv(shopifyProducts);
ok(sp.ok && sp.source === 'shopify', 'shopify detected');
ok(sp.rows.length === 2, `2 products (bad row reported) got ${sp.rows.length}`);
const shirt = sp.rows.find(r => r.slug === 'shirt');
ok(shirt.variants.length === 2 && shirt.variants[0].title === 'M / Red', 'both variants kept');
ok(shirt.variants[0].backorder === 'allow' && shirt.variants[0].weightKg === 0.3, 'policy+grams mapped');
ok(shirt.media.length === 4, `3 gallery + variant image, got ${shirt.media.length}`);
ok(shirt.options.length === 2 && shirt.tags.includes('cotton'), 'options+tags');
ok(shirt.descriptionHtml.includes('<p>'), 'HTML kept');
ok(sp.rows.find(r => r.slug === 'mug').status === 'draft', 'unpublished = draft');
ok(sp.errors.some(e => e.includes('Line 6')), 'bad row line-numbered');
ok(shirt.variants[0].barcode === '123456' && shirt.variants[1].barcode === '123457', 'shopify variant barcode imported');
ok(!sp.warnings.some(w => w.includes('Barcode')), 'barcode no longer warned as unsupported');

// --- WooCommerce products: variable + variations by parent SKU ---
const wooProducts = [
  'ID,Type,SKU,Name,Published,Is featured?,Visibility in catalog,Short description,Description,Regular price,Sale price,Categories,Tags,Images,Parent,Weight,Manage stock?,Stock,Backorders allowed?,Virtual,Attribute 1 name,Attribute 1 value(s)',
  '10,variable,SHIRT,Shirt,1,1,visible,Short,<p>Long</p>,,,"Clothing > Shirts, Sale",cotton,"https://img.example/a.jpg, https://img.example/b.jpg",,0.3,yes,,no,no,Size,"M | L"',
  '11,variation,SH-M,Shirt - M,1,0,visible,,,2499,1999,,,https://img.example/m.jpg,SHIRT,0.3,yes,7,yes,no,Size,M',
  '12,variation,SH-L,Shirt - L,1,0,visible,,,2499,,,,,SHIRT,0.32,yes,3,no,no,Size,L',
  '13,simple,MUG,Mug,0,0,hidden,,,999,,Kitchen,,https://img.example/mug.jpg,,0.2,no,20,no,yes,,',
  '14,variation,ORPHAN,Orphan,1,0,visible,,,100,,,,,NOPE,,yes,1,no,no,Size,M',
].join('\n');
const wp = parseProductCsv(wooProducts);
ok(wp.ok && wp.source === 'woocommerce', 'woo detected');
ok(wp.rows.length === 2, 'woo 2 products');
const wshirt = wp.rows[0];
ok(wshirt.variants.length === 2 && wshirt.variants[0].price === 1999 && wshirt.variants[0].compareAt === 2499, 'sale/regular mapped');
ok(wshirt.collection === 'Shirts' && wshirt.media.length === 2, 'category leaf + images');
ok(wshirt.options[0].values.length === 2, 'attribute axis');
ok(wp.rows[1].status === 'draft' && wp.rows[1].visibility === 'hidden' && wp.rows[1].requiresShipping === false, 'draft/hidden/virtual');
ok(wp.errors.some(e => e.includes('parent')), 'orphan variation reported');

// --- Storvia product round-trip: export -> import identical shape ---
const exported = productsExportCsv([{
  title: '=Formula Shirt', slug: 'shirt', description: 'Soft', descriptionHtml: '<p>Soft</p>',
  shortDescription: '', tags: 'cotton', vendor: 'Acme', productType: 'Shirts', visibility: 'visible',
  publishAt: null, seoTitle: '', seoDescription: '', price: 1999, compareAt: 2499, stock: 15,
  sku: 'SH-M', status: 'active', featured: true, image: 'https://img.example/1.jpg',
  weightKg: 0.3, requiresShipping: true, collection: { title: 'Clothing' },
  options: JSON.stringify([{ name: 'Size', values: [{ value: 'M' }, { value: 'L' }] }]),
  media: JSON.stringify([
    { kind: 'image', url: 'https://img.example/1.jpg', alt: 'Front' },
    { kind: 'image', url: 'https://img.example/2.jpg', alt: 'Back' },
    { kind: 'image', url: 'https://img.example/3.jpg', alt: 'Detail' },
  ]),
  variants: [
    { title: 'M', price: 1999, compareAt: 2499, stock: 10, sku: 'SH-M', barcode: '5901234123457', image: '', weightKg: 0.3, trackStock: true, backorder: 'allow', requiresShipping: true, active: true, isDefault: true, position: 0, optionValues: '{"Size":"M"}' },
    { title: 'L', price: 2199, compareAt: null, stock: 5, sku: 'SH-L', image: '', weightKg: 0.32, trackStock: true, backorder: 'deny', requiresShipping: true, active: true, isDefault: false, position: 1, optionValues: '{"Size":"L"}' },
  ],
}]);
ok(exported.includes("'=Formula Shirt") || exported.includes('"\'=Formula Shirt"'), 'formula-safe export');
const rt = parseProductCsv(exported);
ok(rt.ok && rt.source === 'storvia' && rt.rows.length === 1, 'round-trip 1 product');
ok(rt.rows[0].variants.length === 2 && rt.rows[0].variants[1].sku === 'SH-L', 'round-trip variants');
ok(rt.rows[0].variants[0].barcode === '5901234123457', 'round-trip variant barcode');
ok(rt.rows[0].media.length === 3 && rt.rows[0].collection === 'Clothing', 'round-trip media+collection');
ok(rt.rows[0].stock === 15 && rt.rows[0].price === 1999, 'round-trip totals');
// Legacy one-row file still works, variants not explicit.
const legacy = parseProductCsv('title,description,price,compareAt,stock,sku,status,featured,image,slug\nOld,Desc,500,,3,OLD-1,active,false,,old\n');
ok(legacy.ok && legacy.rows[0].variantsExplicit === false && legacy.rows[0].variants[0].title === 'Default', 'legacy CSV');

// --- Shopify orders: line items grouped by Name ---
const shopifyOrders = [
  'Name,Email,Financial Status,Fulfillment Status,Currency,Subtotal,Shipping,Taxes,Total,Discount Code,Discount Amount,Created at,Lineitem quantity,Lineitem name,Lineitem price,Lineitem sku,Billing Name,Billing Street,Billing City,Billing Zip,Billing Province,Billing Phone,Tags,Notes,Gateway',
  '#1001,ayesha@example.com,paid,fulfilled,PKR,3998,250,0,4248,,,2026-01-15 10:00:00 +0500,1,Shirt - M,1999,SH-M,Ayesha Khan,"House 1, Street 2",Lahore,54000,Punjab,03001234567,vip,,Cash on Delivery (COD)',
  '#1001,ayesha@example.com,paid,fulfilled,PKR,3998,250,0,4248,,,2026-01-15 10:00:00 +0500,1,Shirt - L,1999,SH-L,,,,,,,,,,',
  '#1002,bad-email,pending,unfulfilled,PKR,999,0,0,999,,,2026-01-16 10:00:00 +0500,1,Mug,999,MUG-1,Bad,,,,,,,,,',
].join('\n');
const so = parseOrderCsv(shopifyOrders);
ok(so.ok && so.source === 'shopify' && so.rows.length === 1, 'shopify orders grouped, bad email reported');
ok(so.rows[0].items.length === 2 && so.rows[0].status === 'shipped' && so.rows[0].paymentStatus === 'paid', 'items+status');
ok(so.errors.some(e => e.includes('invalid email')), 'order error line');

// --- WooCommerce orders ---
const wooOrders = [
  'order_number,order_date,status,billing_first_name,billing_last_name,billing_email,billing_phone,billing_address_1,billing_city,billing_state,billing_postcode,payment_method_title,order_currency,cart_discount,order_shipping,order_tax,order_total,line_items',
  '2001,2026-01-20 12:00:00,wc-completed,Ayesha,Khan,ayesha@example.com,0300,House 1,Lahore,Punjab,54000,Cash on delivery,PKR,0,250,0,2249,"name:Shirt|quantity:1|total:1999|sku:SH-M"',
  '2002,2026-01-21 12:00:00,wc-on-hold,Ali,Raza,ali@example.com,0301,House 2,Karachi,Sindh,75000,Bank,PKR,100,0,0,899,"name:Mug|quantity:1|total:999"',
].join('\n');
const wo = parseOrderCsv(wooOrders);
ok(wo.ok && wo.source === 'woocommerce' && wo.rows.length === 2, 'woo orders');
ok(wo.rows[0].status === 'delivered' && wo.rows[0].items[0].sku === 'SH-M', 'woo completed+line_items');
ok(wo.rows[1].status === 'pending', 'woo on-hold = pending');

// --- Order round-trip ---
const orderCsv = ordersExportCsv([{
  number: 'SV-TEST1', name: 'Ayesha Khan', email: 'ayesha@example.com', phone: '0300',
  address: 'House 1', city: 'Lahore', province: 'Punjab', postalCode: '54000',
  status: 'delivered', paymentMethod: 'cod', paymentStatus: 'paid', currency: 'PKR',
  channel: 'online', tags: '["vip"]', subtotal: 3998, discount: 0, shipping: 250, tax: 0,
  total: 4248, discountCode: '', note: '', createdAt: '2026-01-15T10:00:00Z',
  items: [
    { title: 'Shirt', variant: 'M', sku: 'SH-M', price: 1999, quantity: 1 },
    { title: 'Shirt', variant: 'L', sku: 'SH-L', price: 1999, quantity: 1 },
  ],
}]);
const ort = parseOrderCsv(orderCsv);
ok(ort.ok && ort.rows.length === 1 && ort.rows[0].items.length === 2 && ort.rows[0].total === 4248, 'order round-trip');
ok(ort.mergedDuplicateRows === 1 && so.mergedDuplicateRows === 1, 'repeated order rows counted as merged, not new orders');
// Within-file duplicate order with a conflicting header: first row wins,
// items merge, no second order, and the disagreement is warned.
const dupOrders = parseOrderCsv([
  'number,name,email,status,paymentStatus,currency,total,itemTitle,itemPrice,itemQuantity',
  '3001,Ayesha,ayesha@example.com,pending,pending,PKR,1000,Shirt,1000,1',
  '3001,Other,other@example.com,delivered,paid,PKR,9999,Mug,500,1',
  '3002,Ali,ali@example.com,pending,pending,PKR,700,Cap,700,1',
].join('\n'));
ok(dupOrders.ok && dupOrders.rows.length === 2 && dupOrders.mergedDuplicateRows === 1, 'duplicate order number in file creates one order');
ok(dupOrders.rows[0].email === 'ayesha@example.com' && dupOrders.rows[0].total === 1000
  && dupOrders.rows[0].items.length === 2, 'duplicate header: first row kept, items merged');
ok(dupOrders.warnings.some(w => w.includes('3001') && w.includes('disagree')), 'duplicate header disagreement warned');

// --- Customers: Shopify + Woo + round-trip ---
const shopifyCustomers = [
  'First Name,Last Name,Email,Phone,Default Address Address1,Default Address Address2,Default Address City,Tags,Note,Accepts Email Marketing',
  'Ayesha,Khan,ayesha@example.com,0300,House 1,Street 2,Lahore,"vip, wholesale",Prefers COD,yes',
  'Bad,Row,not-an-email,,,,,,,',
].join('\n');
const sc = parseCustomerCsv(shopifyCustomers);
ok(sc.ok && sc.source === 'shopify' && sc.rows.length === 1 && sc.rows[0].name === 'Ayesha Khan', 'shopify customers');
ok(sc.warnings.some(w => w.includes('consent')), 'consent warned');
ok(sc.errors.length === 1, 'customer bad row reported');
const wooCustomers = [
  'user_email,first_name,last_name,billing_phone,billing_address_1,billing_city',
  'ali@example.com,Ali,Raza,0301,House 2,Karachi',
].join('\n');
const wc = parseCustomerCsv(wooCustomers);
ok(wc.ok && wc.source === 'woocommerce' && wc.rows[0].city === 'Karachi', 'woo customers');
const custCsv = customersExportCsv([{
  name: 'Ayesha Khan', email: 'ayesha@example.com', phone: '0300', address: 'House 1',
  city: 'Lahore', tags: ['vip'], note: '', points: 0, createdAt: '2026-01-01',
  ordersCount: 2, totalSpent: 5000, avgOrder: 2500, lastOrderAt: null,
}]);
const crt = parseCustomerCsv(custCsv);
ok(crt.ok && crt.rows[0].email === 'ayesha@example.com' && crt.rows[0].tags.includes('vip'), 'customer round-trip');

console.log(`csv-migration: ${n} checks passed`);
