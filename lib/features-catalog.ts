// Storvia Feature Center catalogue — INDEX ONLY.
//
// Counting method (disclosed in the UI and FEATURES-1000.md):
//   25 categories x 40 entries = 1000 indexed outcomes.
//   Seller panel: 20 categories x 40 = 800. Owner portal: all 1000
//   (800 seller + 200 owner-only, 5 categories x 40).
// Each entry is ONE distinct named index entry pointing at the module
// page where that outcome lives, counted exactly once. HONEST LIMIT:
// the count is entries in this index, NOT 1000 separately verified
// controls — outcomes on one page share that page's controls, and an
// entry is only as real as its linked page. Do not market this as
// "1000 working features" without per-entry verification.
// The old catalogue multiplied 10 nouns by 4 verbs (Manage/Edit/View/
// Search) to reach 40 per category; those verb copies all landed on the
// same page and were padding, so they are gone. Entries that share a
// module page are different outcomes on that page, not recounts of it,
// and this index adds no controls of its own: search, pin and Open-link
// only — every control lives on the linked page.
export type FeatureAudience = 'seller' | 'owner';
export type FeatureItem = string | [name: string, route: string];
export interface FeatureCategory {
  id: string; label: string; icon: string; audience: FeatureAudience;
  route: string; // seller routes are relative to /dashboard/{slug}/
  items: FeatureItem[]; // exactly 40 distinct outcomes
}
export interface Feature {
  id: string; name: string; category: string; categoryLabel: string;
  audience: FeatureAudience; route: string;
}

export const FEATURE_CATEGORIES: FeatureCategory[] = [
  {id:'products',label:'Products',icon:'📦',audience:'seller',route:'products',items:[
    'Add a product','Edit product title','Write product description','Write short description',
    'Set product price','Set compare-at price','Set product SKU','Set product stock',
    'Mark product featured','Set product status (active/draft/archived)','Add product tags',
    'Set product type','Set product vendor','Set product weight','Set product SEO title',
    'Set product SEO description','Assign product to a collection','Set upsell products',
    'Set cross-sell products','Set product visibility','Schedule product publish date',
    'Mark final sale','Turn product reviews on/off','Set requires-shipping',
    'Set low-stock threshold','Set product kind (physical/digital)','Make product member-only',
    'Search products','Filter products by status','See draft product count',
    'See featured product count','Import products from CSV','Export products to CSV',
    'Delete a product','Open product on storefront','Set product slug',
    ['Manage digital products','product-types'],['Manage product bundles','product-types'],
    ['Manage product subscriptions','product-types'],['Manage preorders','product-types']]},
  {id:'variants-media',label:'Variants & Media',icon:'🎛',audience:'seller',route:'products',items:[
    'Add a variant','Edit variant title','Set variant price','Set variant compare-at price',
    'Set variant stock','Set variant SKU','Set variant weight','Add product option (e.g. size)',
    'Add option value (e.g. Large)','Remove a variant','Set variant image',
    'Upload product image','Build product gallery','Reorder product images',
    'Remove product image','Upload digital file','Set download limit',
    ['See download grants','product-types'],['Add bundle item','product-types'],
    ['Set bundle quantity','product-types'],['Set selling plan','product-types'],
    ['Set subscription interval','product-types'],['Set membership plan','product-types'],
    'Track stock per variant','Set variant availability','Combine options into variants',
    'Edit variant option values','See variant count','Price variants differently',
    'Stock variants separately','Name variant combinations','Add media to gallery',
    'Replace main product image','Set image for each colour','Hide a variant',
    'Show variant on storefront','Copy variant settings','Clear variant SKU',
    'Set digital delivery','Attach file to product']},
  {id:'collections',label:'Collections',icon:'🗂',audience:'seller',route:'collections',items:[
    'Add a collection','Edit collection title','Write collection description',
    'Upload collection image','Mark collection featured','Add products to collection',
    'Remove products from collection','Set collection slug','Set collection SEO title',
    'Set collection SEO description','Reorder collections','Delete a collection',
    'See collection product count','Open collection on storefront','Search collections',
    'Feature collection on homepage','Set featured collection heading',
    ['Group products by type','product-types'],['See product types','product-types'],
    'Rename a collection','Hide a collection','Show a collection','Sort collection products',
    'Pick collection cover product','Write collection banner text','Link collection in menu',
    ['Add collection to navigation','menus'],['Add collection section to homepage','theme'],
    'Count collections','See empty collections','Assign many products at once',
    'Set collection visibility','Edit collection handle','Preview collection page',
    'Share collection link','Set collection sort order','Move product between collections',
    'Duplicate collection settings','Archive a collection','Restore a collection']},
  {id:'orders',label:'Orders',icon:'🧾',audience:'seller',route:'orders',items:[
    'See all orders','Search orders','Filter orders by status','Open order detail',
    'See order items','See order total','See order customer','Add order note',
    'See order timeline','Change order status','Mark order paid','Mark order fulfilled',
    'Cancel an order','Print order invoice','Print packing slip','Export orders to CSV',
    'Import orders','See payment method on order','See shipping address on order',
    'See discount used on order','See gift card used on order','Issue a refund',
    ['Open a return case','returns'],['Book a courier','shipping'],
    ['Add tracking number','shipping'],['See abandoned carts','apps'],
    ['Recover an abandoned cart','apps'],'See draft orders','Create a draft order',
    'See order number','See order date','Filter orders by date','See unpaid orders',
    'See fulfilled orders','See cancelled orders','Resend order email',
    'See order source','Add internal order comment','See refund history on order',
    'Download order invoice PDF']},
  {id:'fulfilment',label:'Fulfilment & Shipping',icon:'🚚',audience:'seller',route:'shipping',items:[
    ['Add a shipping zone','settings/shipping'],['Add a shipping rate','settings/shipping'],
    ['Set free-shipping threshold','settings/shipping'],['Edit shipping zone countries','settings/shipping'],
    ['Delete a shipping rate','settings/shipping'],'Book courier for dispatch','See courier bookings',
    'Enter parcel tracking number','See delivery estimate','Print shipping label',
    'Set parcel weight','Mark parcel dispatched','Mark parcel delivered',
    ['Add pickup location','inventory'],['Set pickup address','inventory'],
    'See unfulfilled orders','See shipped orders','Track a parcel',
    ['Set shipping by weight','settings/shipping'],['Set flat shipping rate','settings/shipping'],
    ['Offer local pickup','settings/shipping'],['Set delivery days','settings/shipping'],
    'See courier status','Cancel a courier booking','Rebook a courier',
    'See shipping cost on order','Charge shipping at checkout',
    ['Free-shipping progress bar','theme'],'Set handling time','Add delivery note',
    'See failed deliveries','See returned parcels','Set return shipping',
    ['Restrict shipping countries','settings/markets'],'Weigh parcel for rate',
    'See fulfilment status per order','Bulk mark fulfilled','Print labels in bulk',
    'Share tracking link with customer','Set dispatch cutoff time']},
  {id:'customers',label:'Customers',icon:'👥',audience:'seller',route:'customers',items:[
    'See all customers','Search customers','Open customer detail','Edit customer name',
    'Edit customer email','Edit customer phone','See customer addresses','Add customer address',
    'Add customer tags','Add customer note','Create customer segment','See segment members',
    'See customer order history','See customer total spent','See loyalty points balance',
    'Add loyalty points','Redeem loyalty points','See membership status',
    'See customer subscriptions','Cancel a customer subscription',
    ['See customer wishlist','customers'],'See customer account status','Export customers to CSV',
    'Import customers','Delete a customer','See new customers','See repeat customers',
    'Filter customers by tag','Email a customer segment',['Send newsletter to segment','newsletter'],
    'See customer reviews','Reply to a customer','Block a customer','Unblock a customer',
    'See last order date','See customer city','See customer country',
    'Merge duplicate customers','Reset customer password','See sign-up date']},
  {id:'discounts',label:'Discounts & Gift Cards',icon:'🏷',audience:'seller',route:'discounts',items:[
    'Create discount code','Create automatic discount','Set percentage discount',
    'Set fixed-amount discount','Create free-shipping discount','Create buy-X-get-Y offer',
    'Set discount expiry date','Set discount start date','Set usage limit',
    'Limit discount per customer','Set minimum order value','Apply discount to a product',
    'Apply discount to a collection','Deactivate a discount','Delete a discount',
    'See discount usage count','See revenue from discounts','See live discounts',
    'Search discount codes','Share a discount link',['Create a gift card','giftcards'],
    ['Set gift card amount','giftcards'],['See gift card balance','giftcards'],
    ['Deactivate a gift card','giftcards'],['See gift card ledger','giftcards'],
    ['Send gift card to customer','giftcards'],'Set discount code name',
    'Generate a random code','Stack discount rules','Exclude sale items from discount',
    'See redeemed codes','See expired discounts','Extend a discount','Copy a discount',
    'Set first-order discount','Set welcome discount','Show discount on storefront banner',
    'Cap maximum discount amount','Limit discount to a segment','See discount redemptions']},
  {id:'checkout-payments',label:'Checkout & Payments',icon:'💳',audience:'seller',route:'settings/payments',items:[
    'Add a payment method','Connect a payment provider','Enable cash on delivery',
    'Enable bank transfer','Enable card payments','See connected providers',
    'Disconnect a provider','Set COD fee','Set bank account details',
    ['Add checkout field','settings/checkout'],['Set checkout note','settings/checkout'],
    ['Enable tip option','settings/checkout'],['Enable gift wrap','settings/checkout'],
    ['Require terms checkbox','settings/checkout'],['Set checkout currency','settings/markets'],
    ['Require phone at checkout','settings/checkout'],['Make account optional at checkout','settings/checkout'],
    'See payment status per order','Refund a payment','See failed payments',
    'Set payment instructions','Show payment icons at checkout','Test a payment method',
    'Set minimum order for COD','Restrict payment by country','See payout details',
    'Enable wallet payments','Set checkout logo',['Set order confirmation message','settings/checkout'],
    ['Enable address autocomplete','settings/checkout'],'See checkout abandonment',
    ['Recover abandoned checkout','apps'],'Set payment capture timing',
    'See transaction fees','Export payment records','Verify provider keys',
    'Rotate provider keys','Disable a payment method','Reorder payment methods',
    'Show COD only in one country']},
  {id:'themes',label:'Themes & Storefront',icon:'🎨',audience:'seller',route:'theme',items:[
    'Pick a theme preset','Preview a theme','Make a theme Live','Edit hero section',
    'Edit announcement bar','Add a homepage section','Remove a homepage section',
    'Reorder homepage sections','Edit product section','Edit collection section',
    'Edit newsletter section','Add custom section','Save a section for reuse',
    'Restore a theme snapshot','Undo a theme edit','Duplicate a theme',
    'Import a theme','Export theme settings','Set store colours','Set store fonts',
    ['Edit header','header-footer'],['Edit footer','header-footer'],
    ['Upload store logo','settings'],['Edit navigation menu','menus'],
    'Edit featured collection section','Edit testimonials section','Edit FAQ section',
    'Edit countdown section','Edit gallery section','Edit video section',
    'Edit rich-text section','Edit banner section','Delete a theme draft',
    'Preview storefront on mobile','Get theme preview link','Customize the Live theme',
    'Rename a theme draft','Edit section heading','Edit section button text',
    'Hide a section without deleting']},
  {id:'content',label:'Content & Blog',icon:'📝',audience:'seller',route:'content',items:[
    ['Add a page','pages'],['Edit page content','pages'],['Set page slug','pages'],
    ['Delete a page','pages'],['Write a blog post','blog'],['Edit a blog post','blog'],
    ['Publish a blog post','blog'],['Set blog post image','blog'],
    ['Edit policy pages','policies'],['Edit refund policy','policies'],
    ['Edit shipping policy','policies'],['Edit privacy policy','policies'],
    ['Edit terms page','policies'],'Edit FAQ answers','Add a testimonial',
    'Edit testimonials','See product reviews','Approve a review','Reply to a review',
    'Hide a review','Edit banner text','Edit rich-text content','Edit gallery images',
    'Edit video embed','Edit countdown timer','Set countdown end date',
    ['See all pages','pages'],['See all blog posts','blog'],'Add FAQ question',
    'Reorder FAQ questions','Add testimonial photo','Set review rating display',
    'Feature a review','Edit about page','Link page in footer',
    ['Add page to menu','menus'],'Set page SEO title','Set blog post SEO',
    'Schedule a blog post','Unpublish a page']},
  {id:'marketing',label:'Marketing & Email',icon:'✉',audience:'seller',route:'newsletter',items:[
    'Create newsletter campaign','Send a campaign','Schedule a campaign',
    'See subscriber list','Add a subscriber','Remove a subscriber','Export subscribers',
    'See subscribed count','See unsubscribed count','Write campaign subject',
    'Design campaign email HTML','Preview campaign email','Send test email',
    ['Edit email templates','email-templates'],['Edit order confirmation email','email-templates'],
    ['Edit welcome email','email-templates'],['Edit abandoned-cart email','apps'],
    ['Turn on abandoned-cart recovery','apps'],'Create discount campaign',
    ['Edit announcement bar text','theme'],'Add popup offer','Set popup timing',
    ['Add WhatsApp button','apps#app-whatsapp'],['Set WhatsApp number','settings'],
    'Segment campaign audience','See campaign sends','See campaign opens',
    'Connect your own email','Verify sending email','See email delivery log',
    'Handle email unsubscribes','Suppress bounced emails','Add signup form to footer',
    'Offer first-order incentive','Win back inactive customers','Announce a sale',
    'Announce a new product','Reuse a past campaign','Delete a campaign draft',
    'See pending subscribers']},
  {id:'analytics',label:'Analytics',icon:'📊',audience:'seller',route:'analytics',items:[
    'See sales report','See orders report','See product report','See customer report',
    'See revenue chart','Pick report date range','Compare with previous period',
    ['See conversion funnel','analytics/funnel'],['Set funnel days','analytics/funnel'],
    ['See customer cohorts','analytics/cohorts'],['Set cohort months','analytics/cohorts'],
    'See traffic sources','See top products','See top collections','See average order value',
    'See total revenue','See total orders','See new vs returning customers',
    ['See low-stock report','inventory'],'Export a report','See sales by day',
    'See sales by country','See discount impact','See refund total','See conversion rate',
    'See sessions','See add-to-cart rate','See checkout completion rate',
    'See repeat purchase rate','See best-selling variant','See slow-moving products',
    'See revenue by payment method','See COD vs prepaid split','See abandoned cart value',
    'See subscriber growth','See review rating average','Sort report columns',
    'Download sales CSV','See today vs yesterday','See month-to-date sales']},
  {id:'inventory',label:'Inventory & Locations',icon:'🏬',audience:'seller',route:'inventory',items:[
    'See stock levels','Adjust stock quantity','Search inventory','Filter by stock status',
    'Add inventory location','Edit location address','Set stock at a location',
    'Transfer stock between locations','See stock transfers','Receive a transfer',
    'See inventory movement history','Set low-stock alert','See low-stock items',
    'Turn on back-in-stock alerts','See back-in-stock requests','Count stock (stocktake)',
    'Bulk adjust inventory','See out-of-stock items','See variant stock levels',
    'Set warehouse stock','Deactivate a location','See total units in stock',
    'See stock value','Correct a stock error','Record damaged stock','Record returned stock',
    'See who changed stock','Export inventory CSV','Import stock levels',
    'Set pickup at a location','See location product count','Move all stock from a location',
    'Set reorder point','See fast-moving stock','See dead stock','Reserve stock for an order',
    'Release reserved stock','See incoming transfer quantity','Cancel a transfer',
    'Print stock list']},
  {id:'pos-b2b',label:'POS & B2B',icon:'🛒',audience:'seller',route:'pos',items:[
    'Make a POS sale','Add product to POS cart','Take POS payment','Print POS receipt',
    'Search products in POS','Apply discount in POS','See POS sales today',
    'Refund a POS sale','Hold a POS cart','Clear POS cart',
    ['Add a B2B company','b2b'],['Edit company details','b2b'],
    ['Create a price list','b2b'],['Set wholesale price','b2b'],
    ['Assign price list to company','b2b'],['See company orders','b2b'],
    ['Place a bulk order','b2b'],['Set trade discount','b2b'],
    ['Set minimum bulk quantity','b2b'],['Approve a company account','b2b'],
    ['Deactivate a company','b2b'],['See B2B revenue','b2b'],
    'Sell at a market stall','Sell in person by cash','Sell in person by card',
    'Email POS receipt','See POS order in orders list','Sync POS stock with store',
    ['Set company payment terms','b2b'],['Invoice a company','b2b'],
    ['See price list items','b2b'],['Edit price list item','b2b'],
    ['Remove price list item','b2b'],['Search companies','b2b'],
    'Open POS on phone','Open POS on tablet','See POS receipt number',
    'Add customer to POS sale','Split POS payment','Close POS day']},
  {id:'returns-support',label:'Returns & Support',icon:'↩',audience:'seller',route:'returns',items:[
    'See return cases','Review a new return case','Approve a return','Reject a return',
    'Issue refund from a return','Set refund amount','Refund to original payment','Refund as store credit',
    'Handle exchange request','See return reason','Print return label','Mark return received',
    'Restock returned item','See refund history','See credit notes','Download credit note',
    ['See support tickets','/support'],['Reply to a support ticket','/support'],
    ['Close a support ticket','/support'],'Message a customer about a return',
    ['Reply to a product review','content'],['Moderate product reviews','content'],
    'Add dispute note','See pending returns','See completed returns','Set return window days',
    ['Edit return policy','policies'],'Charge return shipping','Waive return shipping',
    'Partial refund for damage','See return rate','Export returns list','Search return cases',
    'Filter returns by status','Notify customer of refund','See exchange items',
    'Cancel a return case','Add internal return note','See refund total this month',
    'Escalate a dispute']},
  {id:'staff-security',label:'Staff & Security',icon:'🔐',audience:'seller',route:'settings/staff',items:[
    'Invite a staff member','See staff list','Set staff role','Change staff permissions',
    'Remove a staff member','Resend staff invite','See pending invites','Deactivate staff access',
    ['See activity log','settings/activity'],['Search activity log','settings/activity'],
    ['See audit log','settings/activity'],'Change account password','Log in with OTP code',
    'See active sessions','Log out other sessions','Set login email','Verify login email',
    'Reset forgotten password','See last login time','Limit staff to orders only',
    'Limit staff to products only','Give staff full access','See who edited a product',
    'See who changed a price','See who issued a refund','Block a login attempt',
    'Set session timeout','Require OTP for staff','See failed login attempts',
    'Rename a staff role','Create a custom role','Delete a custom role',
    'See role permissions','Assign role to staff','Revoke an invite',
    'See staff sign-up date','Transfer store ownership','See store owner account',
    'Protect checkout from abuse','See security alerts']},
  {id:'markets-taxes',label:'Markets & Taxes',icon:'🌍',audience:'seller',route:'settings/markets',items:[
    'Add a market','Pick market countries','Set market currency','Set exchange rate',
    'See supported countries','Remove a market','Set default market',
    ['Add a tax rate','settings/taxes'],['Set tax region','settings/taxes'],
    ['Set VAT / GST rate','settings/taxes'],['Include tax in prices','settings/taxes'],
    ['Show tax at checkout','settings/taxes'],'Set shipping countries','Set payment countries',
    ['Add a store language','settings/languages'],['Set default language','settings/languages'],
    ['Translate storefront text','settings/languages'],'Price in local currency',
    'Round converted prices','See currency list','Change store currency',
    'Sell in a new country','Stop selling in a country',['Set market domain','settings/domains'],
    ['Set market language','settings/languages'],['See tax collected','settings/taxes'],['Export tax report','settings/taxes'],
    ['Exempt a product from tax','settings/taxes'],['Set tax on shipping','settings/taxes'],
    ['See prices with tax','settings/taxes'],['See prices without tax','settings/taxes'],'Auto-convert currency',
    'Fix a manual exchange rate','See market order count','See revenue by market',
    'Set duty handling','Show duties at checkout',['Localise checkout language','settings/languages'],
    ['Localise email language','settings/languages'],['Check language coverage','settings/languages']]},
  {id:'domains-seo',label:'Domains & SEO',icon:'🔗',audience:'seller',route:'settings/domains',items:[
    'Connect a custom domain','See domain status','Verify domain DNS','Set primary domain',
    'Remove a domain','Change store slug',['Set store SEO title','settings'],
    ['Set store SEO description','settings'],['See sitemap','settings'],
    ['See robots file','settings'],['Add URL redirect','settings/redirects'],
    ['Edit URL redirect','settings/redirects'],['Delete URL redirect','settings/redirects'],
    ['See 404 hits','settings/redirects'],['Add social links','settings'],
    ['Add site verification code','settings'],['Set canonical URL','settings'],
    'Get SSL for domain',['Redirect old product URLs','settings/redirects'],'See store URL','Copy store link',
    'Share store link','Set homepage meta image',['Edit product SEO','products'],
    ['Edit collection SEO','collections'],['Edit page SEO','pages'],
    'Check SEO preview','Add Google verification','Add Facebook domain verification',
    'See indexed pages','Fix a broken link',['Redirect a renamed page','settings/redirects'],
    'Use www or non-www','See domain expiry note','Point domain to store',
    'Test domain connection',['See redirect list','settings/redirects'],['Search redirects','settings/redirects'],
    ['Bulk add redirects','settings/redirects'],['Export redirect list','settings/redirects']]},
  {id:'apps-developer',label:'Apps & Developer',icon:'🧩',audience:'seller',route:'apps',items:[
    'Browse apps','Install an app','Remove an app','See installed apps',['Enable a pixel','settings/integrations'],
    ['Add Meta pixel','settings'],['Add TikTok pixel','settings'],
    ['Add Google Analytics','settings'],['Add Google Tag Manager','settings'],
    ['Test pixel events','settings'],['Create an API key','settings/developer'],
    ['Revoke an API key','settings/developer'],['Add a webhook','settings/developer'],
    ['See webhook deliveries','settings/developer'],['Edit developer settings','settings/developer'],
    ['Import products','products'],['Export orders','orders'],
    ['Turn on abandoned-cart app','apps'],['Turn on reviews app','content'],
    ['Turn on wishlist','customers'],['Turn on loyalty','customers'],
    'See app status','Configure an app','Update an app',['See pixel ID','settings'],
    ['Verify pixel firing','settings/integrations'],['Send test webhook','settings/developer'],['Rotate API key','settings/developer'],['See API usage','settings/developer'],
    'Read developer docs','Read section docs','Read theme docs','Connect a sales channel',
    'Sync products to a channel','See channel errors','Disconnect a channel',
    'Add conversion tracking','See tracking status','Export store data','Import store data']},
  {id:'store-settings',label:'Store Settings & Billing',icon:'⚙',audience:'seller',route:'settings',items:[
    'Set store name','Set store email','Set store phone','Set store address',
    'Set store currency','Set timezone','Replace store logo','Set store category',
    ['See billing plan','settings/billing'],['Switch to Pro plan','settings/billing'],
    ['Switch to Growth plan','settings/billing'],['See trial status','settings/billing'],
    ['See trial days left','settings/billing'],['Pay subscription','settings/billing'],
    ['See billing invoices','settings/billing'],['Download billing invoice','settings/billing'],
    'Pause the store','Reopen the store','Set store announcement',
    ['Set notification email','settings/notifications'],
    ['Choose order notifications','settings/notifications'],
    ['Choose low-stock notifications','settings/notifications'],
    'Set order number prefix','Set invoice details','Set weight unit',
    'Set dimension unit','See store status','Edit store description',
    'Set support email','Set support phone','Add store social links',
    'Export all store data','Delete the store',['Compare Growth and Pro prices','settings/billing'],['Compare plans','settings/billing'],
    ['See days left in this period','settings/billing'],['Ask support about paying','settings/billing'],['Cancel subscription','settings/billing'],
    ['Keep a cancelled plan','settings/billing'],['See payment history','settings/billing']]},
  {id:'owner-stores',label:'Stores & Users',icon:'🏪',audience:'owner',route:'/owner/stores',items:[
    'See all stores','Search stores','Filter stores by status','Filter stores by plan',
    'Open store detail','See store owner','See store trial status','Suspend a store',
    'Unsuspend a store','Delete a store','See store product count','See store order count',
    ['See all users','/owner/users'],['Search users','/owner/users'],
    ['See suspended users','/owner/users'],['Suspend a user','/owner/users'],
    ['Unsuspend a user','/owner/users'],['See user sign-up date','/owner/users'],
    ['See user email verified','/owner/users'],'See new stores today','See active stores',
    'See paused stores','See stores on trial','See paying stores','Export stores list',
    ['See store analytics','/owner/analytics'],'Open a store storefront',
    'See store slug','See store country','See store currency','Sort stores by revenue',
    'Sort stores by sign-up','See store last order','See store staff count',
    ['Reset a user password','/owner/users'],['See user store count','/owner/users'],
    'Approve a store','Flag a store for review','See deleted stores','Restore a store']},
  {id:'owner-billing',label:'Billing & Plans',icon:'💰',audience:'owner',route:'/owner/billing',items:[
    /* next25 truth pass: Growth/Pro price+features are fixed in
       lib/plan-catalogue.ts (identical features, no limits, no
       hide/show, trial/free-month not owner-editable) — the Plans
       page itself says there is no edit form, so "Edit/Set/Hide a
       plan" entries named controls that exist nowhere. Replaced
       1-for-1 with real outcomes so 40/1000 stays. */
    /* next26: refund/cancel/extend/end/retry/export/search/filter/
       upgrades/downgrades/churn/conversions named owner controls
       the billing API does not have (verify/reject/connect/test
       only) — replaced 1-for-1 with rows the page really shows. */
    ['See all plans','/owner/plans'],['See Growth plan price','/owner/plans'],
    ['See Pro plan price','/owner/plans'],['See identical plan features','/owner/plans'],
    ['Assign a plan to a store','/owner/plans'],['See free-first-month terms','/owner/plans'],
    'See subscriptions','See subscription payments','See failed subscription payments','See invoices',
    'Download an invoice',['Connect Stripe billing','/owner/settings?tab=payments'],
    ['See Stripe connection status','/owner/settings?tab=payments'],
    'See payment status','See revenue records',['See monthly recurring revenue','/owner/plans'],
    'See refunded amount on a payment','See payment provider on a payment',
    'See trial days left per store','See grace days left per store',
    'See stores expiring soon','See plan mix',['See stores on paid plans','/owner/plans'],
    ['See expected MRR if all renew','/owner/plans'],'See store plan status (Live/grace/paused)',
    'See invoice period','See invoice store',['See stores per plan','/owner/plans'],
    ['See plans on sale','/owner/plans'],'See pending plan payments','See invoice plan',
    'See pending payment reference','See store owner email on pending payment',
    ['Change a store plan','/owner/plans'],'See live-while-pending date',
    'See total collected','See refunds issued',
    'Verify a pending plan payment','Reject a pending plan payment',
    'See billing audit log']},
  {id:'owner-content',label:'Content & Campaigns',icon:'📣',audience:'owner',route:'/owner/blog',items:[
    'Write platform blog post','Edit platform blog post','Publish platform blog post',
    'Unpublish platform blog post','See all platform posts','Set blog post slug',
    ['Add an announcement','/owner/announcements'],['Edit an announcement','/owner/announcements'],
    ['Remove an announcement','/owner/announcements'],
    ['Create a newsletter campaign','/owner/campaigns'],['Send a platform campaign','/owner/campaigns'],
    ['See campaign report','/owner/campaigns'],['See platform subscribers','/owner/subscribers'],
    ['Search subscribers','/owner/subscribers'],['Export platform subscribers','/owner/subscribers'],
    ['Edit email template','/owner/campaigns'],'Set blog post excerpt','Add blog post cover image',
    ['See support articles','/owner/support'],['Reply to support ticket','/owner/support'],
    ['Close support ticket','/owner/support'],'Add blog post tags','Save platform post as draft',
    'Open published platform post','See platform post status','See platform post slug',
    ['Open announcements page','/owner/announcements'],'See announcement list','See where announcements show',
    'Draft a campaign','Preview a campaign','Send test campaign','See platform campaign opens',
    'Remove a platform subscriber','See platform subscriber growth','Search platform posts',
    'See draft platform posts','See published platform posts','Preview blog cover image','Edit blog post content']},
  {id:'owner-analytics',label:'Analytics & Revenue',icon:'📈',audience:'owner',route:'/owner/analytics',items:[
    ['See platform revenue','/owner/revenue'],['See platform revenue chart','/owner/revenue'],
    ['Pick revenue date range','/owner/revenue'],'See store growth','See user growth',
    ['See orders overview','/owner/orders'],['Search platform orders','/owner/orders'],
    ['See products overview','/owner/products'],['Search platform products','/owner/products'],
    'See plan mix chart',['See seller cohorts','/owner/analytics/cohorts'],
    ['Set seller cohort months','/owner/analytics/cohorts'],'See signup report','See signups by day',
    ['See activity report','/owner/activity'],['Search platform activity','/owner/activity'],
    'See active stores trend','See trial conversion rate','See churn rate',
    'See average revenue per store','See top stores by revenue','See top stores by orders',
    'See new users this month','See total stores','See total users','See platform total orders',
    'See total products','Export analytics','Compare months','See revenue by plan',
    'See growth percentage','See retention by cohort','See stores by country',
    'See stores by currency','See peak signup day','See dashboard KPIs',
    'See suspended store count','See deleted store count','See support ticket volume',
    'See email sends volume']},
  {id:'owner-platform',label:'Platform & Security',icon:'🛡',audience:'owner',route:'/owner/settings',items:[
    'Edit platform settings','Turn signups on/off','Turn maintenance mode on/off',
    'Set maintenance message',['Set OTP email sender','/owner/settings?tab=email'],
    ['Set email app password','/owner/settings?tab=email'],
    ['Test platform email','/owner/settings?tab=email'],
    ['See owner accounts','/owner/settings?tab=owners'],
    ['Add an owner account','/owner/settings?tab=owners'],
    ['Remove an owner account','/owner/settings?tab=owners'],
    ['See platform support tickets','/owner/support'],['See audit activity','/owner/activity'],
    ['Search audit activity','/owner/activity'],['See theme catalogue','/owner/themes'],
    ['Add a theme to catalogue','/owner/themes'],['Remove a theme from catalogue','/owner/themes'],
    ['See app catalogue','/owner/apps'],['Add an app to catalogue','/owner/apps'],
    ['Remove an app from catalogue','/owner/apps'],
    ['Connect Stripe for subscriptions','/owner/settings?tab=payments'],
    'Set platform name','Set platform support email','See mail configured status',
    /* next24 truth pass: the old tail (security alerts, OTP expiry,
       rate limits, IP block, webhooks, integrity/backup/version)
       named controls that do not exist anywhere in the owner panel.
       Replaced 1-for-1 with real owner outcomes (cron, integrations,
       password, previews) so the 40/1000 count stays honest. */
    ['See scheduled jobs','/owner/settings?tab=cron'],
    ['Run a scheduled job now','/owner/settings?tab=cron'],
    ['See scheduled job last run','/owner/settings?tab=cron'],
    ['See integration status','/owner/settings?tab=integrations'],
    ['Connect Vercel domains','/owner/settings?tab=integrations'],
    ['Connect image storage','/owner/settings?tab=integrations'],
    ['Set site URL','/owner/settings?tab=integrations'],
    ['Set platform domain','/owner/settings?tab=integrations'],
    ['Turn store subdomains on/off','/owner/settings?tab=integrations'],
    ['Change my owner password','/owner/settings?tab=password'],
    ['Save Stripe keys','/owner/settings?tab=payments'],
    ['See owner verified status','/owner/settings?tab=owners'],
    ['See primary owner','/owner/settings?tab=owners'],
    'Preview announcement bar','Preview maintenance message',
    'Set announcement banner','See signups open status']},
];

export const FEATURES: Feature[] = FEATURE_CATEGORIES.flatMap(cat =>
  cat.items.map((item, i) => {
    const [name, route] = Array.isArray(item) ? item : [item, cat.route];
    return {
      id: `${cat.id}-${i + 1}`,
      name,
      category: cat.id,
      categoryLabel: cat.label,
      audience: cat.audience,
      route,
    };
  }));

export const FEATURE_TOTAL = FEATURES.length; // 1000 = 25 x 40
export const SELLER_FEATURE_TOTAL = FEATURES.filter(f => f.audience === 'seller').length; // 800 = 20 x 40
export const OWNER_FEATURE_TOTAL = FEATURES.filter(f => f.audience === 'owner').length; // 200 = 5 x 40

/** Resolve a feature to a real href. Seller features need a store slug;
 *  from the owner portal they open the stores list (pick a store first). */
export function featureHref(f: Feature, slug?: string): string {
  if (f.audience === 'owner') return f.route;
  // dec31-next118: a seller outcome living outside the dashboard
  // (support tickets at /support) must not be prefixed into a 404
  // under /dashboard/{slug}/.
  if (f.route.startsWith('/')) return f.route;
  return slug ? `/dashboard/${encodeURIComponent(slug)}/${f.route}` : '/owner/stores';
}

/* dec31-next123: plain staff may open Settings → Features (settings
   layout STAFF_OK), but 454 of the 800 seller rows pointed at
   owner/admin pages — Open bounced home silently or landed on
   "Owner/admin only". Staff-openable bases mirror the seller sidebar
   visible set + STAFF_OK settings pages; /support is public. */
const STAFF_FEATURE_ROUTES = ['products', 'collections', 'inventory',
  'orders', 'returns', 'pos', 'customers', 'pages', 'blog', 'content',
  'policies', 'settings/activity', 'settings/redirects', 'settings/features'];
export function staffCanOpenFeature(f: Pick<Feature, 'route' | 'audience'>): boolean {
  if (f.audience !== 'seller') return false;
  if (f.route === '/support') return true;
  if (f.route.startsWith('/')) return false;
  const base = f.route.split(/[?#]/)[0];
  return STAFF_FEATURE_ROUTES.some(p => base === p || base.startsWith(p + '/'));
}
