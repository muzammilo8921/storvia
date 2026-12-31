// Agent 103 — SEO meta + JSON-LD. Single source of truth for canonical/OG/
// Twitter metadata and schema.org structured data across the platform
// homepage and every storefront (/s/<slug>/...). Pure helpers, no DB access:
// callers pass the store/product/post rows they already loaded.
//
// Rules honoured here:
//  - Only real data is emitted (no invented ratings, prices or reviews).
//  - JSON-LD is escaped so a product title containing "</script>" cannot
//    break out of the script tag (stored-XSS via merchant content).
//  - Relative image paths are made absolute; data: URLs are dropped (they
//    are invalid as og:image / schema image).
//  - Private/transactional pages get noindex via `noindex:true`.
import type { Metadata } from 'next';
import { siteUrl as canonicalSiteUrl } from './site-url';
import { isPublicHttpUrl, isSafeInternalPath } from './url-guard';
import { validateDomain } from './store-domains'; // dec30-next92: canonical origin revalidation
import { isOnValue, parseStrictDate } from './validation';
import { isUndeliverableEmail } from './whatsapp-otp-shared'; // next116

export const SITE_NAME = 'Storvia';
export const SITE_DESCRIPTION =
  'Create your online store with Storvia — free for 1 month, everything included, then Growth Rs 1,499/month (Pro Rs 3,499, same features). COD checkout, themes and discounts.';
export const DEFAULT_OG_IMAGE = '/logo.webp';
/** Stored settings/theme JSON is not type-guaranteed; a non-string
 *  seoTitle/ogImage/etc. must degrade to '' here, never crash metadata
 *  (generateMetadata sits outside the storefront error boundary). */
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
/** Invalid stored dates must not RangeError the page via toISOString.
 *  dec29-next58: new Date(true)=epoch / new Date([iso]) manufactured a
 *  publish date; only a real Date or date string counts. */
const iso = (v: unknown): string | undefined => {
  const d = parseStrictDate(v);
  return d ? d.toISOString() : undefined;
};

/** Public origin of the deployment. Set NEXT_PUBLIC_SITE_URL in production
 *  (NEXT_PUBLIC_URL is honoured too — the sitemap already used it). */
export function siteUrl(): string {
  // Delegate to lib/site-url so canonical/OG URLs always match sitemap.xml
  // and robots.txt (same env vars: NEXT_PUBLIC_APP_URL / APP_URL / ...).
  return canonicalSiteUrl();
}

/** Absolute URL for a path/URL, or undefined for values unusable in meta
 *  tags (empty, data:, javascript:, blob:). */
export function absUrl(pathOrUrl?: string | null): string | undefined {
  const v = str(pathOrUrl).trim();
  if (!v) return undefined;
  if (/^(data|javascript|blob|mailto|tel):/i.test(v)) return undefined;
  // Seller/owner-stored image+path values: protocol-relative //evil was
  // promoted to https://evil in OG/JSON-LD, and loopback/userinfo https
  // passed verbatim for crawlers/shoppers to fetch. Public http(s) only;
  // internal paths must not be protocol-relative/backslash forms.
  if (/^https?:\/\//i.test(v)) return isPublicHttpUrl(v) ? v : undefined;
  if (/^[/\\]{2}/.test(v) || v.includes('\\')) return undefined;
  // dec30-next92: a stored path with dot segments / encoded separators
  // / spaces was promoted verbatim into canonical/OG URLs, escaping
  // the store prefix once a crawler normalised it. Safe paths only.
  const p = v.startsWith('/') ? v : `/${v}`;
  if (!isSafeInternalPath(p)) return undefined;
  return `${siteUrl()}${p}`;
}

export function stripHtml(s?: string | null): string {
  return str(s)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Truncate on a word boundary for meta descriptions (~155 chars). */
export function metaDescription(s?: string | null, max = 155): string {
  const t = stripHtml(s);
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

const CURRENCY_CODES: Record<string, string> = {
  Rs: 'PKR', '₨': 'PKR', PKR: 'PKR', $: 'USD', USD: 'USD', '€': 'EUR', EUR: 'EUR',
  '£': 'GBP', GBP: 'GBP', AED: 'AED', SAR: 'SAR', INR: 'INR', '₹': 'INR', BDT: 'BDT', '৳': 'BDT',
};
/** schema.org / OG price currency must be an ISO 4217 code, not "Rs". */
export function currencyCode(currency?: string | null): string {
  const c = (str(currency) || 'Rs').trim();
  // dec30-next78: CURRENCY_CODES['constructor'] is a function, emitted as
  // the JSON-LD/OG price currency; unknown tokens fall back to PKR.
  return (Object.prototype.hasOwnProperty.call(CURRENCY_CODES, c) ? CURRENCY_CODES[c] : undefined)
    || (/^[A-Z]{3}$/.test(c) ? c : 'PKR');
}

export interface BuildMetadataInput {
  title: string;
  description?: string | null;
  /** Path beginning with "/" (canonical + og:url), or absolute URL. */
  path?: string;
  image?: string | null;
  imageAlt?: string;
  siteName?: string;
  type?: 'website' | 'article' | 'product' | 'profile';
  noindex?: boolean;
  keywords?: string[];
  publishedTime?: string;
  modifiedTime?: string;
  authors?: string[];
  /** Product OG extras (product:price:amount etc.). */
  price?: { amount: number; currency?: string | null };
  availability?: 'in stock' | 'out of stock';
}

/** Full Next.js Metadata: canonical, robots, OpenGraph, Twitter card. */
export function buildMetadata(input: BuildMetadataInput): Metadata {
  const description = metaDescription(input.description) || undefined;
  const url = input.path ? absUrl(input.path) : undefined;
  const image = absUrl(input.image) || absUrl(DEFAULT_OG_IMAGE);
  const images = image ? [{ url: image, alt: input.imageAlt || input.title }] : undefined;
  const other: Record<string, string> = {};
  // Same build marker /api/health reports (commit SHA, 7 chars).
  const buildHash = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7);
  if (buildHash) other['storvia-build'] = buildHash;
  if (input.type === 'product' && input.price) {
    other['product:price:amount'] = String(input.price.amount);
    other['product:price:currency'] = currencyCode(input.price.currency);
    if (input.availability) other['product:availability'] = input.availability;
  }
  return {
    title: input.title,
    description,
    keywords: Array.isArray(input.keywords) ? input.keywords.filter((k) => typeof k === 'string' && k) : undefined,
    alternates: url ? { canonical: url } : undefined,
    robots: input.noindex
      ? { index: false, follow: false, googleBot: { index: false, follow: false } }
      : {
          index: true, follow: true,
          googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
        },
    openGraph: {
      title: input.title,
      description,
      url,
      siteName: input.siteName || SITE_NAME,
      locale: 'en_US',
      // Next's OG `type` union has no 'product'; product extras ride in `other`.
      type: input.type === 'article' ? 'article' : 'website',
      images,
      ...(input.type === 'article'
        ? { publishedTime: input.publishedTime, modifiedTime: input.modifiedTime, authors: input.authors }
        : {}),
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title: input.title,
      description,
      images: image ? [image] : undefined,
    },
    ...(Object.keys(other).length ? { other } : {}),
  };
}

/** Root-layout defaults (title template so child pages read "X · Storvia"). */
export function platformMetadata(): Metadata {
  return {
    ...buildMetadata({
      title: 'Storvia — Build your store',
      description: SITE_DESCRIPTION,
      path: '/',
      keywords: ['online store builder', 'ecommerce platform', 'sell online', 'COD checkout', 'Storvia'],
    }),
    metadataBase: (()=>{try{return new URL(siteUrl())}catch{return undefined}})(), // '' origin (prod misconfig) must not RangeError every page
    title: { default: 'Storvia — Build your store', template: '%s · Storvia' },
    applicationName: SITE_NAME,
    authors: [{ name: SITE_NAME }],
    creator: SITE_NAME,
    publisher: SITE_NAME,
    category: 'ecommerce',
    icons: { icon: '/logo.webp', shortcut: '/logo.webp', apple: '/logo.webp' },
    manifest: '/manifest.webmanifest',
    formatDetection: { telephone: false },
  };
}

// ---------------------------------------------------------------- JSON-LD

type JsonLd = Record<string, unknown>;

/** Drop undefined/null/empty-string/empty-array values recursively. */
export function pruneJsonLd<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(pruneJsonLd).filter((v) => v !== undefined && v !== null) as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const p = pruneJsonLd(v);
      if (p === undefined || p === null || p === '') continue;
      if (Array.isArray(p) && p.length === 0) continue;
      out[k] = p;
    }
    return out as T;
  }
  return value;
}

/** JSON.stringify safe to inline in <script type="application/ld+json">. */
export function safeJsonLd(data: unknown): string {
  return JSON.stringify(pruneJsonLd(data))
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const sameAs = (settings: any): string[] =>
  [settings?.instagramUrl, settings?.facebookUrl, settings?.tiktokUrl]
    .filter((u: unknown): u is string => typeof u === 'string' && isPublicHttpUrl(u,{httpsOnly:true})); // stored loopback/userinfo socials never emit

/** Platform graph for the homepage: Organization + WebSite + SoftwareApplication.
 *  `plans` = real Plan rows ({name, price}); offers are omitted without them. */
export function platformJsonLd(plans?: Array<{ name: string; price: number }>): JsonLd {
  const base = siteUrl();
  const offers = (plans || [])
    .filter((p) => p && typeof p.price === 'number' && Number.isFinite(p.price))
    .map((p) => ({
      '@type': 'Offer', name: p.name, price: p.price, priceCurrency: 'PKR',
      url: `${base}/#pricing`, availability: 'https://schema.org/InStock',
    }));
  return pruneJsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization', '@id': `${base}/#organization`,
        name: SITE_NAME, url: base, logo: absUrl(DEFAULT_OG_IMAGE),
        description: SITE_DESCRIPTION,
      },
      {
        '@type': 'WebSite', '@id': `${base}/#website`,
        name: SITE_NAME, url: base, publisher: { '@id': `${base}/#organization` },
        inLanguage: 'en',
      },
      {
        '@type': 'SoftwareApplication', '@id': `${base}/#app`,
        name: SITE_NAME, url: base, applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web', description: SITE_DESCRIPTION,
        publisher: { '@id': `${base}/#organization` },
        ...(offers.length ? { offers } : {}),
      },
    ],
  });
}

export interface StoreLike {
  name: string; slug: string; description?: string | null; category?: string | null;
  status?: string | null; settingsObj?: any; themeObj?: any;
}
export const storePath = (slug: string) => `/s/${encodeURIComponent(slug)}`;
/** LIVE custom domain = canonical origin (FEATURE-PARITY §12 #40):
 * canonical/OG/JSON-LD/sitemap/RSS point at https://<domain>/... with no
 * /s/<slug> prefix. 'verified' only proves DNS — hosting/SSL may not
 * serve yet, so pointing canonicals there sends shoppers/search to a
 * dead origin; and a 'live' domain must not lose its canonicals.
 * Anything but live keeps the platform origin. */
export function verifiedDomain(settingsObj?: any): string | null {
  const d = String(settingsObj?.customDomain || '').trim().toLowerCase();
  if (!d || settingsObj?.domainStatus !== 'live') return null;
  // dec30-next92: the old label-shape regex accepted any live stored
  // domain — homograph punycode (xn--strvi-8ve8g.com reads as the
  // platform), 127.0.0.1, the platform domain itself, *.vercel.app —
  // and made it the canonical/OG/sitemap/RSS origin. Revalidate
  // exactly as claim time does; stored status is not trust. A domain
  // that was legitimately connected still passes validateDomain.
  const v = validateDomain(d);
  return v.ok ? v.domain : null;
}
export const storeOrigin = (store: { slug: string; settingsObj?: any }) => {
  const d = verifiedDomain(store.settingsObj);
  return d ? `https://${d}` : siteUrl();
};
/** Absolute canonical URL for a store-relative path ("/blog/x", "/shop"). */
export const storeCanonicalUrl = (store: { slug: string; settingsObj?: any }, rel = '/') => {
  const d = verifiedDomain(store.settingsObj);
  // dec30-next92: rel is built from stored slugs; dot segments,
  // protocol-relative/backslash forms and query/hash (proof tokens)
  // must never ride into a canonical URL. Unsafe rel = store root.
  let clean = str(rel).split(/[?#]/)[0];
  clean = clean.startsWith('/') ? clean : `/${clean}`;
  if (clean !== '/' && !isSafeInternalPath(clean)) clean = '/';
  return d ? `https://${d}${clean === '/' ? '' : clean}` : `${siteUrl()}${storePath(store.slug)}${clean === '/' ? '' : clean}`;
};
export const storeUrl = (slug: string, settingsObj?: any) =>
  storeCanonicalUrl({ slug, settingsObj });

/** Storefront metadata from the merchant's own SEO settings (seoTitle /
 *  seoDescription in Store.settings), falling back to name/description.
 *  Suspended or paused stores are noindex. */
export function storeMetadata(store: StoreLike | null, path?: string): Metadata {
  if (!store) return buildMetadata({ title: 'Store not found', noindex: true });
  const seo = store.settingsObj || {};
  // dec29-next58: storeOpen:"false"/"off" is closed (tenant gate rule);
  // absent keeps the legacy open default.
  const closed = store.status !== 'active'
    || (seo.storeOpen !== undefined && seo.storeOpen !== null && seo.storeOpen !== ''
      && !isOnValue(seo.storeOpen));
  const meta = buildMetadata({
    title: str(seo.seoTitle).trim() || str(store.name) || 'Store',
    description: str(seo.seoDescription).trim() || str(store.description) || `Shop online at ${str(store.name)}.`,
    path: path || storeCanonicalUrl(store),
    image: str(seo.ogImage) || str(store.themeObj?.heroImage) || undefined,
    imageAlt: str(store.name),
    siteName: str(store.name),
    noindex: closed,
    keywords: [str(store.name), str(store.category)].filter(Boolean),
  });
  const verification: Record<string, unknown> = {};
  if (str(seo.googleVerification)) verification.google = str(seo.googleVerification);
  if (str(seo.bingVerification)) verification.other = { 'msvalidate.01': str(seo.bingVerification) };
  return Object.keys(verification).length ? { ...meta, verification } : meta;
}

/** schema.org Store (+ WebSite with product search) for a storefront. */
export function storeJsonLd(store: StoreLike): JsonLd {
  const s = store.settingsObj || {};
  const url = storeUrl(store.slug, store.settingsObj);
  return pruneJsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Store', '@id': `${url}#store`,
        name: store.name, url,
        description: metaDescription(str(s.seoDescription) || str(store.description), 300) || undefined,
        image: absUrl(store.themeObj?.heroImage),
        email: (str(s.email) && !isUndeliverableEmail(str(s.email))) ? str(s.email) : undefined, // next116: reserved .invalid embeds phone
        telephone: str(s.phone) || undefined,
        currenciesAccepted: currencyCode(str(s.currency) || str(store.themeObj?.currency)),
        // dec29-next58: codEnabled:"false" must not advertise COD.
        paymentAccepted: (s.codEnabled === undefined || s.codEnabled === null
          || s.codEnabled === '' || isOnValue(s.codEnabled))
          ? 'Cash on Delivery' : undefined,
        address: (s.address || s.city || s.country)
          ? {
              '@type': 'PostalAddress',
              streetAddress: str(s.address) || undefined,
              addressLocality: str(s.city) || undefined,
              addressCountry: str(s.country) || undefined,
            }
          : undefined,
        sameAs: sameAs(s),
        parentOrganization: { '@type': 'Organization', name: SITE_NAME, url: siteUrl() },
      },
      {
        '@type': 'WebSite', '@id': `${url}#website`,
        name: store.name, url, publisher: { '@id': `${url}#store` },
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: `${url}/search?q={search_term_string}` },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  });
}

export interface ProductJsonLdInput {
  store: StoreLike;
  product: {
    id: string; title: string; description?: string | null; image?: string | null;
    sku?: string | null; slug?: string | null; price: number; collection?: { title: string } | null;
    variants?: Array<{ barcode?: string | null; active?: boolean | null }> | null;
    reviews?: Array<{ authorName: string; rating: number; title?: string | null; body?: string | null; createdAt?: Date | string }>;
  };
  currency?: string | null;
  priceMin: number; priceMax: number; offerCount?: number; stock: number;
  /** Only emit rating/review markup when the reviews app is on. */
  reviewsEnabled?: boolean;
}

export function productJsonLd({ store, product, currency, priceMin, priceMax, offerCount, stock, reviewsEnabled }: ProductJsonLdInput): JsonLd {
  const url = storeCanonicalUrl(store, `/product/${encodeURIComponent(product.slug || product.id)}`); // canonical is slug; id 308-redirects
  const reviews = reviewsEnabled && Array.isArray(product.reviews) ? product.reviews.filter((r) => r && typeof r === 'object') : [];
  const avg = reviews.length ? reviews.reduce((a, r) => a + (Number(r.rating) || 0), 0) / reviews.length : 0;
  const availability = stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
  const seller = { '@type': 'Store', name: store.name, url: storeUrl(store.slug, store.settingsObj) };
  const offers = offerCount && offerCount > 1 && priceMax > priceMin
    ? {
        '@type': 'AggregateOffer', url, lowPrice: priceMin, highPrice: priceMax,
        offerCount, priceCurrency: currencyCode(currency), availability, seller,
      }
    : {
        '@type': 'Offer', url, price: priceMin, priceCurrency: currencyCode(currency),
        availability, seller, itemCondition: 'https://schema.org/NewCondition',
      };
  return pruneJsonLd({
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${url}#product`,
    name: product.title,
    description: metaDescription(product.description, 500) || undefined,
    image: absUrl(product.image),
    sku: product.sku || undefined,
    mpn: product.sku || undefined,
    // GTIN only when a variant barcode is a real 8/12/13/14-digit GTIN.
    gtin: (Array.isArray(product.variants) ? product.variants : []).map((v) => String(v?.barcode || '').trim())
      .find((b) => /^\d{8}$|^\d{12,14}$/.test(b)) || undefined,
    category: product.collection?.title || store.category || undefined,
    brand: { '@type': 'Brand', name: store.name },
    url,
    offers,
    ...(reviews.length
      ? {
          aggregateRating: {
            '@type': 'AggregateRating', ratingValue: Number(avg.toFixed(1)),
            reviewCount: reviews.length, bestRating: 5, worstRating: 1,
          },
          review: reviews.slice(0, 10).map((r) => ({
            '@type': 'Review',
            author: { '@type': 'Person', name: r.authorName },
            datePublished: iso(r.createdAt),
            name: r.title || undefined,
            reviewBody: metaDescription(r.body, 500) || undefined,
            reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
          })),
        }
      : {}),
  });
}

export function breadcrumbJsonLd(items: Array<{ name: string; path: string }>): JsonLd {
  return pruneJsonLd({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: (Array.isArray(items) ? items : []).map((it, i) => ({
      '@type': 'ListItem', position: i + 1, name: it.name, item: absUrl(it.path),
    })),
  });
}

export function blogPostingJsonLd(args: {
  store: StoreLike;
  post: { title: string; slug: string; excerpt?: string | null; image?: string | null; imageAlt?: string | null;
    authorName?: string | null; tags?: string | null; createdAt: Date | string;
    publishAt?: Date | string | null; updatedAt?: Date | string | null };
  description?: string;
}): JsonLd {
  const { store, post } = args;
  const url = storeCanonicalUrl(store, `/blog/${encodeURIComponent(post.slug)}`);
  const published = iso(post.publishAt || post.createdAt);
  const modified = iso(post.updatedAt || post.publishAt || post.createdAt);
  const author = str(post.authorName).trim();
  return pruneJsonLd({
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${url}#post`,
    headline: str(post.title).slice(0, 110),
    description: metaDescription(args.description || post.excerpt) || undefined,
    image: absUrl(post.image),
    url,
    mainEntityOfPage: url,
    datePublished: published,
    dateModified: modified,
    keywords: str(post.tags).trim() || undefined,
    author: author
      ? { '@type': 'Person', name: author }
      : { '@type': 'Organization', name: store.name, url: storeUrl(store.slug, store.settingsObj) },
    publisher: { '@type': 'Organization', name: store.name, url: storeUrl(store.slug, store.settingsObj) },
    isPartOf: { '@type': 'Blog', name: `${store.name} blog`, url: storeCanonicalUrl(store, '/blog') },
  });
}

/** ItemList for shop/collection grids (real products only, capped). */
export function itemListJsonLd(args: {
  name: string; path: string;
  items: Array<{ name: string; path: string; image?: string | null; price?: number; currency?: string | null; availability?: string | null }>;
}): JsonLd {
  return pruneJsonLd({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: args.name,
    url: absUrl(args.path),
    numberOfItems: Array.isArray(args.items) ? args.items.length : 0,
    itemListElement: (Array.isArray(args.items) ? args.items : []).slice(0, 50).map((it, i) => ({
      '@type': 'ListItem', position: i + 1, name: it.name, url: absUrl(it.path),
      image: absUrl(it.image),
      ...(typeof it.price === 'number'
        ? { offers: { '@type': 'Offer', price: it.price, priceCurrency: currencyCode(it.currency), ...(it.availability ? { availability: it.availability } : {}) } }
        : {}),
    })),
  });
}

/** WebPage for seller pages (+ FAQPage when Q&A headings are present). */
export function webPageJsonLd(args: {
  store: StoreLike; title: string; relPath: string; description?: string;
  updatedAt?: Date | string | null; createdAt?: Date | string | null;
}): JsonLd {
  const url = storeCanonicalUrl(args.store, args.relPath);
  return pruneJsonLd({
    '@context': 'https://schema.org', '@type': 'WebPage', '@id': `${url}#page`,
    name: args.title, url,
    description: metaDescription(args.description) || undefined,
    isPartOf: { '@type': 'WebSite', name: args.store.name, url: storeUrl(args.store.slug, args.store.settingsObj) },
    datePublished: iso(args.createdAt),
    dateModified: iso(args.updatedAt),
  });
}
/** Extract FAQ Q&A from markdown-lite: "## Question?" + following lines. */
export function extractFaq(body: string): { q: string; a: string }[] {
  const out: { q: string; a: string }[] = [];
  let q = ''; let a: string[] = [];
  const flush = () => { if (q && a.join(' ').trim()) out.push({ q, a: stripHtml(a.join(' ')).slice(0, 1000) }); q = ''; a = []; };
  for (const raw of String(body || '').split(/\r?\n/)) {
    const line = raw.trim();
    const h = line.match(/^#{2,3}\s+(.+\?)\s*$/);
    if (h) { flush(); q = stripHtml(h[1]); continue; }
    if (/^#{1,3}\s+/.test(line)) { flush(); continue; }
    if (q && line) a.push(line.replace(/^[-*>]\s*/, ''));
  }
  flush();
  return out.slice(0, 30);
}
export function faqJsonLdForBody(body: string): JsonLd | null {
  const faqs = extractFaq(body);
  if (faqs.length < 2) return null;
  return pruneJsonLd({
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question', name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  });
}
export function collectionJsonLd(args: {
  store: StoreLike; title: string; slug: string; description?: string | null; image?: string | null;
}): JsonLd {
  const url = storeCanonicalUrl(args.store, `/collections/${encodeURIComponent(args.slug)}`);
  return pruneJsonLd({
    '@context': 'https://schema.org', '@type': 'CollectionPage', '@id': `${url}#collection`,
    name: args.title, url,
    description: metaDescription(args.description, 300) || undefined,
    image: absUrl(args.image),
    isPartOf: { '@type': 'WebSite', name: args.store.name, url: storeUrl(args.store.slug, args.store.settingsObj) },
  });
}

/** noindex metadata for cart/checkout/account-style pages. */
export const privatePageMetadata = (title: string): Metadata =>
  buildMetadata({ title, noindex: true });
