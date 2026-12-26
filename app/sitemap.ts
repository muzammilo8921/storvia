import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';
import { siteUrl } from '@/lib/site-url';
import { listedProductWhere } from '@/lib/products';
import { storeCanonicalUrl } from '@/lib/seo';
import { parseJSON } from '@/lib/utils';
import { POLICY_DEFS } from '@/lib/policies';
import { getPlanAccess, planRecordFromStore } from '@/lib/plan-state';

// Always reflect live stores/products; DB failures degrade to static pages.
export const dynamic = 'force-dynamic';
export const revalidate = 3600;

type Entry = MetadataRoute.Sitemap[number];
const MAX_URLS = 45_000; // sitemap protocol limit is 50k URLs / file
const enc = encodeURIComponent;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const now = new Date();
  const entries: Entry[] = [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/faq`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/blog`, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${base}/docs`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/docs/themes`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/docs/sections`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/docs/api`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/support`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${base}/privacy`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${base}/refund`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${base}/terms`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${base}/accessibility`, changeFrequency: 'yearly', priority: 0.3 },
  ];

  try {
    const activeStore = { status: 'active' } as const;
    const live = { published: true, noindex: false,
      OR: [{ publishAt: null }, { publishAt: { lte: now } }] };
    const [stores, products, pages, posts, collections, platformPosts] = await Promise.all([
      prisma.store.findMany({
        where: activeStore,
        select: { slug: true, settings: true, updatedAt: true, status: true,
          planStatus: true, trialStartedAt: true, currentPeriodEndsAt: true,
          paymentPending: true, paymentPendingSince: true, pausedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 10_000,
      }),
      prisma.product.findMany({
        where: { ...listedProductWhere(now), store: activeStore },
        select: { id: true, slug: true, updatedAt: true, store: { select: { slug: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 25_000,
      }),
      prisma.page.findMany({
        where: { ...live, store: activeStore },
        select: { slug: true, updatedAt: true, store: { select: { slug: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 5_000,
      }),
      prisma.blogPost.findMany({
        where: { ...live, store: activeStore },
        select: { slug: true, updatedAt: true, store: { select: { slug: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 5_000,
      }),
      prisma.collection.findMany({
        where: { noindex: false, store: activeStore,
          products: { some: listedProductWhere(now) } },
        select: { slug: true, updatedAt: true, store: { select: { slug: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 5_000,
      }),
      (prisma as any).platformPost.findMany({
        where: { published: true },
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 1_000,
      }).catch(() => []),
    ]);

    // Only live, real stores are listed: suspended (status), plan-paused
    // (free month + grace over, unpaid — same gate as lib/tenant), closed
    // by the seller (settings.storeOpen=false), seller-noindex, and
    // test/demo/sample stores are excluded — with all their products,
    // pages, collections and posts, not just the store root.
    const isTestStore = (slug: string, s: any) =>
      /(^|-)(test|demo|sample)(-|$)/.test(slug) ||
      s?.isTest === true || s?.isDemo === true || s?.test === true;
    const liveStores = stores.filter((s) => {
      const settings = parseJSON(s.settings, {}) as any;
      if (settings.storeOpen === false || settings.noindex === true) return false;
      if (isTestStore(s.slug, settings)) return false;
      if (s.planStatus === 'paused' || s.trialStartedAt || s.currentPeriodEndsAt)
        return getPlanAccess(planRecordFromStore(s as any), now).storefrontLive;
      return true;
    });
    const liveSlugs = new Set(liveStores.map((s) => s.slug));
    for (const p of platformPosts)
      entries.push({ url: `${base}/blog/${enc(p.slug)}`, lastModified: p.updatedAt,
        changeFrequency: 'monthly', priority: 0.6 });

    // Canonical base per store: verified custom domain wins over /s/<slug>.
    const rootOf = new Map(liveStores.map((s) => [s.slug,
      storeCanonicalUrl({ slug: s.slug, settingsObj: parseJSON(s.settings, {}) }, '/')]));
    const rootFor = (slug: string) => rootOf.get(slug) || `${base}/s/${enc(slug)}`;
    for (const s of liveStores) {
      const root = rootFor(s.slug);
      entries.push(
        { url: root, lastModified: s.updatedAt, changeFrequency: 'daily', priority: 0.9 },
        { url: `${root}/shop`, lastModified: s.updatedAt, changeFrequency: 'daily', priority: 0.8 },
        { url: `${root}/collections`, lastModified: s.updatedAt, changeFrequency: 'weekly', priority: 0.7 },
        { url: `${root}/blog`, lastModified: s.updatedAt, changeFrequency: 'weekly', priority: 0.5 },
        { url: `${root}/policies`, lastModified: s.updatedAt, changeFrequency: 'monthly', priority: 0.3 },
        ...POLICY_DEFS.map((d) => ({ url: `${root}/policies/${d.slug}`,
          changeFrequency: 'monthly' as const, priority: 0.3 })),
      );
    }
    for (const p of products.filter((x) => liveSlugs.has(x.store.slug))) {
      entries.push({
        url: `${rootFor(p.store.slug)}/product/${enc(p.slug || p.id)}`,
        lastModified: p.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    }
    for (const p of pages.filter((x) => liveSlugs.has(x.store.slug))) {
      entries.push({
        url: `${rootFor(p.store.slug)}/pages/${enc(p.slug)}`,
        lastModified: p.updatedAt,
        changeFrequency: 'monthly',
        priority: 0.5,
      });
    }
    for (const c of collections.filter((x) => liveSlugs.has(x.store.slug))) {
      entries.push({
        url: `${rootFor(c.store.slug)}/collections/${enc(c.slug)}`,
        lastModified: c.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.7,
      });
    }
    for (const p of posts.filter((x) => liveSlugs.has(x.store.slug))) {
      entries.push({
        url: `${rootFor(p.store.slug)}/blog/${enc(p.slug)}`,
        lastModified: p.updatedAt,
        changeFrequency: 'monthly',
        priority: 0.6,
      });
    }
  } catch {
    // Database unavailable (e.g. first deploy): serve static pages only.
  }

  const seen = new Set<string>();
  return entries
    .filter((e) => (seen.has(e.url) ? false : (seen.add(e.url), true)))
    .slice(0, MAX_URLS);
}
