/**
 * Empty-state copy catalog (complete100/096).
 * Pure data + resolution so server and client components share one voice:
 * every empty list explains *why* it is empty and *what happens next*,
 * and a filtered-empty ("no matches") is never confused with a truly
 * empty list ("nothing yet") — the fix for one is clearing filters,
 * the fix for the other is creating / waiting for the first item.
 */
export type EmptyKind =
  | 'stores' | 'products' | 'collections' | 'orders' | 'customers'
  | 'discounts' | 'giftcards' | 'subscribers' | 'posts' | 'reviews'
  | 'staff' | 'cart' | 'wishlist' | 'search' | 'blog' | 'analytics'
  | 'tickets' | 'campaigns' | 'inventory' | 'generic';

export interface EmptyPreset { icon: string; title: string; description: string }

export const EMPTY_PRESETS: Record<EmptyKind, EmptyPreset> = {
  stores:      { icon: 'box',    title: 'No store yet',            description: 'Create your first store in one minute — products, theme and checkout are set up for you.' },
  products:    { icon: 'box',    title: 'No products yet',         description: 'Add your first product with a photo, price and stock, and it appears on your storefront instantly.' },
  collections: { icon: 'layers', title: 'No collections yet',      description: 'Group products into collections (e.g. “New arrivals”) so shoppers can browse by category.' },
  orders:      { icon: 'cart',   title: 'No orders yet',           description: 'Orders placed on your storefront will appear here. Share your store link to get the first sale.' },
  customers:   { icon: 'users',  title: 'No customers yet',        description: 'Customers appear here automatically when someone checks out, or add one manually.' },
  discounts:   { icon: 'tag',    title: 'No discounts yet',        description: 'Create a discount code (e.g. WELCOME10) and share it to bring shoppers back.' },
  giftcards:   { icon: 'gift',   title: 'No gift cards yet',       description: 'Issue a gift card with a balance your customer can spend at checkout.' },
  subscribers: { icon: 'mail',   title: 'No subscribers yet',      description: 'People who join your newsletter on the storefront will be listed here.' },
  posts:       { icon: 'file',   title: 'No blog posts yet',       description: 'Write your first post — stories and guides help shoppers find your store on Google.' },
  reviews:     { icon: 'star',   title: 'No reviews yet',          description: 'Reviews customers leave on products will appear here for approval.' },
  staff:       { icon: 'users',  title: 'No staff yet',            description: 'Invite a teammate by email and choose what they can manage in this store.' },
  cart:        { icon: 'cart',   title: 'Your cart is empty',      description: 'Browse the shop and add something you like — it will wait for you here.' },
  wishlist:    { icon: 'heart',  title: 'Wishlist is empty',       description: 'Tap ♡ on any product to save it here for later.' },
  search:      { icon: 'search', title: 'No products found',       description: 'Check the spelling, try fewer words, or browse the full catalog.' },
  blog:        { icon: 'file',   title: 'No posts yet',            description: 'New stories from this store will be published here.' },
  analytics:   { icon: 'chart',  title: 'No data yet',             description: 'Charts fill in automatically as visitors browse and buy — check back after your first visits.' },
  tickets:     { icon: 'inbox',  title: 'No tickets yet',          description: 'Create a support ticket above and replies will appear here.' },
  campaigns:   { icon: 'mail',   title: 'No campaigns yet',        description: 'Write your first email campaign above and save it as a draft.' },
  inventory:   { icon: 'layers', title: 'No inventory rows',       description: 'Add products first — stock levels for each variant will be tracked here.' },
  generic:     { icon: 'inbox',  title: 'Nothing here yet',        description: 'Items you create will appear here.' },
};

/** Map a dashboard CRUD resource name to its preset kind. */
const RESOURCE_KIND: Record<string, EmptyKind> = {
  products: 'products', collections: 'collections', orders: 'orders',
  customers: 'customers', discounts: 'discounts', giftcards: 'giftcards',
  subscribers: 'subscribers', posts: 'posts', reviews: 'reviews', staff: 'staff',
};
export function emptyKindForResource(resource: string): EmptyKind {
  // dec30-next78: RESOURCE_KIND['constructor'] is a function kind.
  return Object.prototype.hasOwnProperty.call(RESOURCE_KIND, resource) ? RESOURCE_KIND[resource] : 'generic';
}

export interface ResolvedEmpty extends EmptyPreset { filtered: boolean }

/**
 * Resolve copy for a list. `filtered=true` (a search/filter is active and
 * the underlying list is non-empty) yields "no matches" copy; otherwise
 * the kind's first-run copy. Unknown kinds fall back to `generic`.
 */
export function resolveEmptyState(
  kind: EmptyKind | string = 'generic',
  opts: { filtered?: boolean; title?: string; description?: string; icon?: string } = {},
): ResolvedEmpty {
  const preset = Object.prototype.hasOwnProperty.call(EMPTY_PRESETS, kind)
    ? EMPTY_PRESETS[kind as EmptyKind] : EMPTY_PRESETS.generic;
  if (opts.filtered) {
    return {
      icon: opts.icon ?? 'search',
      title: opts.title ?? 'No matches',
      description: opts.description ?? 'Nothing matches your current search or filters. Try different words, or clear the filters to see everything.',
      filtered: true,
    };
  }
  return {
    icon: opts.icon ?? preset.icon,
    title: opts.title ?? preset.title,
    description: opts.description ?? preset.description,
    filtered: false,
  };
}
