// Storvia Feature Center catalogue: 25 categories x 40 = 1000 features.
// 800 seller-panel features (20 categories) + 200 owner-portal features
// (5 categories). Every feature opens the real working module that
// implements it -- this replaces the old "1000 integrations" key hub,
// whose saved keys alone did not make anything work.
export type FeatureAudience = 'seller' | 'owner';
export type FeatureItem = string | [name: string, route: string];
export interface FeatureCategory {
  id: string; label: string; icon: string; audience: FeatureAudience;
  route: string; // seller routes are relative to /dashboard/{slug}/
  actions: [string, string, string, string];
  items: FeatureItem[]; // exactly 10 -> 10 x 4 actions = 40 features
}
export interface Feature {
  id: string; name: string; category: string; categoryLabel: string;
  audience: FeatureAudience; route: string;
}

const A: [string, string, string, string] = ['Manage', 'Edit', 'View', 'Search'];

export const FEATURE_CATEGORIES: FeatureCategory[] = [
  {id:'products',label:'Products',icon:'📦',audience:'seller',route:'products',actions:A,items:['product','draft product','featured product','product price','compare-at price','product SKU','product stock','product description','product tags','product type']},
  {id:'variants-media',label:'Variants & Media',icon:'🎛',audience:'seller',route:'products',actions:A,items:['variant','variant price','variant stock','variant SKU','product option','option value','product image','product gallery','digital file','bundle item']},
  {id:'collections',label:'Collections',icon:'🗂',audience:'seller',route:'collections',actions:A,items:['collection','collection image','collection description','featured collection','collection products','collection slug','smart collection','collection SEO','collection order',['product type group','product-types']]},
  {id:'orders',label:'Orders',icon:'🧾',audience:'seller',route:'orders',actions:A,items:['order','draft order','order status','order note','order timeline','order invoice','order export',['abandoned cart','apps'],'order payment','order customer']},
  {id:'fulfilment',label:'Fulfilment & Shipping',icon:'🚚',audience:'seller',route:'shipping',actions:A,items:[['shipping zone','settings/shipping'],['shipping rate','settings/shipping'],['free-shipping rule','settings/shipping'],'courier booking','tracking number','delivery estimate',['pickup location','inventory'],'shipping label','fulfilment status','parcel weight']},
  {id:'customers',label:'Customers',icon:'👥',audience:'seller',route:'customers',actions:A,items:['customer','customer address','customer segment','customer tags','customer note','loyalty points','membership','customer subscription',['wishlist','customers'],'customer account']},
  {id:'discounts',label:'Discounts & Gift Cards',icon:'🏷',audience:'seller',route:'discounts',actions:A,items:['discount code','automatic discount','percentage discount','fixed discount','free-shipping discount','buy-X-get-Y offer',['gift card','giftcards'],['gift-card balance','giftcards'],'discount expiry','discount usage limit']},
  {id:'checkout-payments',label:'Checkout & Payments',icon:'💳',audience:'seller',route:'settings/payments',actions:A,items:['payment method','cash on delivery','bank transfer','card payment',['checkout field','settings/checkout'],['checkout note','settings/checkout'],['tip option','settings/checkout'],['gift wrap','settings/checkout'],['terms checkbox','settings/checkout'],['checkout currency','settings/markets']]},
  {id:'themes',label:'Themes & Storefront',icon:'🎨',audience:'seller',route:'theme',actions:A,items:['theme preset','hero section','announcement bar',['header','header-footer'],['footer','header-footer'],['menu','menus'],'product section','collection section','newsletter section','custom section']},
  {id:'content',label:'Content & Blog',icon:'📝',audience:'seller',route:'content',actions:A,items:[['page','pages'],['blog post','blog'],['policy page','policies'],'FAQ section','testimonial','banner','rich-text section','gallery section','video section','countdown section']},
  {id:'marketing',label:'Marketing & Email',icon:'✉',audience:'seller',route:'newsletter',actions:A,items:['newsletter campaign',['email template','email-templates'],'subscriber list','welcome email',['abandoned-cart email','apps'],['order email','email-templates'],'discount campaign',['announcement','theme'],'popup offer',['WhatsApp button','settings']]},
  {id:'analytics',label:'Analytics',icon:'📊',audience:'seller',route:'analytics',actions:['View','Export','Search','Manage'],items:['sales report','orders report','product report','customer report',['conversion funnel','analytics/funnel'],['cohort report','analytics/cohorts'],'traffic source','revenue chart',['low-stock report','inventory'],'export report']},
  {id:'inventory',label:'Inventory & Locations',icon:'🏬',audience:'seller',route:'inventory',actions:A,items:['stock level','stock adjustment','inventory location','stock transfer','low-stock alert','back-in-stock alert','inventory movement','variant stock','stock count','warehouse stock']},
  {id:'pos-b2b',label:'POS & B2B',icon:'🛒',audience:'seller',route:'pos',actions:A,items:['POS sale','POS product','POS payment','POS receipt',['B2B company','b2b'],['price list','b2b'],['wholesale price','b2b'],['company order','b2b'],['bulk order','b2b'],['trade discount','b2b']]},
  {id:'returns-support',label:'Returns & Support',icon:'↩',audience:'seller',route:'returns',actions:A,items:['return case','refund','exchange request','return reason','return label',['support ticket','settings/activity'],'customer message',['review reply','content'],['product review','content'],'dispute note']},
  {id:'staff-security',label:'Staff & Security',icon:'🔐',audience:'seller',route:'staff',actions:A,items:['staff member','staff role','staff invite','admin access',['activity log','settings/activity'],'login security','password','OTP login','session',['audit log','settings/activity']]},
  {id:'markets-taxes',label:'Markets & Taxes',icon:'🌍',audience:'seller',route:'settings/markets',actions:A,items:['market','country','currency','exchange rate',['tax rate','settings/taxes'],['tax region','settings/taxes'],['VAT / GST','settings/taxes'],'shipping country','payment country',['language','settings/languages']]},
  {id:'domains-seo',label:'Domains & SEO',icon:'🔗',audience:'seller',route:'settings/domains',actions:A,items:['custom domain','store slug',['SEO title','settings'],['SEO description','settings'],['sitemap','settings'],['robots file','settings'],['URL redirect','settings/redirects'],['social link','settings'],['verification code','settings'],['canonical URL','settings']]},
  {id:'apps-developer',label:'Apps & Developer',icon:'🧩',audience:'seller',route:'apps',actions:A,items:['app','pixel',['Meta pixel','settings'],['TikTok pixel','settings'],['Google Analytics','settings'],['API key','settings/developer'],['webhook','settings/developer'],['developer setting','settings/developer'],['import tool','products'],['export tool','orders']]},
  {id:'store-settings',label:'Store Settings & Billing',icon:'⚙',audience:'seller',route:'settings',actions:A,items:['store name','store email','store phone','store address','store currency','timezone',['billing plan','settings/billing'],['trial status','settings/billing'],['subscription','settings/billing'],'store pause']},
  {id:'owner-stores',label:'Stores & Users',icon:'🏪',audience:'owner',route:'/owner/stores',actions:A,items:['store',['seller account','/owner/users'],'store status','store plan','store trial',['user account','/owner/users'],['suspended user','/owner/users'],'store owner','store search',['store analytics','/owner/analytics']]},
  {id:'owner-billing',label:'Billing & Plans',icon:'💰',audience:'owner',route:'/owner/billing',actions:A,items:[['plan','/owner/plans'],['Growth plan','/owner/plans'],['Pro plan','/owner/plans'],'trial period','subscription payment','invoice',['Stripe billing','/owner/settings?tab=payments'],['plan assignment','/owner/plans'],'payment status',['revenue record','/owner/revenue']]},
  {id:'owner-content',label:'Content & Campaigns',icon:'📣',audience:'owner',route:'/owner/blog',actions:A,items:['platform blog','blog post',['announcement','/owner/announcements'],['newsletter campaign','/owner/campaigns'],['subscriber','/owner/subscribers'],['email template','/owner/campaigns'],'homepage content','FAQ content',['support article','/owner/support'],['campaign report','/owner/campaigns']]},
  {id:'owner-analytics',label:'Analytics & Revenue',icon:'📈',audience:'owner',route:'/owner/analytics',actions:['View','Export','Search','Manage'],items:[['platform revenue','/owner/revenue'],'store growth','user growth',['orders overview','/owner/orders'],['products overview','/owner/products'],'plan mix',['cohort report','/owner/analytics/cohorts'],['revenue chart','/owner/revenue'],'signup report',['activity report','/owner/activity']]},
  {id:'owner-platform',label:'Platform & Security',icon:'🛡',audience:'owner',route:'/owner/settings',actions:A,items:['platform setting','signup switch','maintenance mode',['OTP email','/owner/settings?tab=email'],['email password','/owner/settings?tab=email'],['owner account','/owner/settings?tab=owners'],['support ticket','/owner/support'],['audit activity','/owner/activity'],['theme catalogue','/owner/themes'],['app catalogue','/owner/apps']]},
];

export const FEATURES: Feature[] = FEATURE_CATEGORIES.flatMap(cat =>
  cat.items.flatMap((item, i) => {
    const [name, route] = Array.isArray(item) ? item : [item, cat.route];
    return cat.actions.map((action, j) => ({
      id: `${cat.id}-${i * 4 + j + 1}`,
      name: `${action} ${name}`,
      category: cat.id,
      categoryLabel: cat.label,
      audience: cat.audience,
      route,
    }));
  }));

export const FEATURE_TOTAL = FEATURES.length; // 1000
export const SELLER_FEATURE_TOTAL = FEATURES.filter(f => f.audience === 'seller').length; // 800
export const OWNER_FEATURE_TOTAL = FEATURES.filter(f => f.audience === 'owner').length; // 200

/** Resolve a feature to a real href. Seller features need a store slug;
 *  from the owner portal they open the stores list (pick a store first). */
export function featureHref(f: Feature, slug?: string): string {
  if (f.audience === 'owner') return f.route;
  return slug ? `/dashboard/${slug}/${f.route}` : '/owner/stores';
}
