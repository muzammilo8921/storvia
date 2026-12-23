import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';
import { siteUrl } from '@/lib/site-url';
import { listedProductWhere } from '@/lib/products';
import { storeCanonicalUrl } from '@/lib/seo';
import { parseJSON } from '@/lib/utils';
import { POLICY_DEFS } from '@/lib/policies';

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
    { url: `${base}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/faq`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/blog`, lastModified: now, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${base}/docs`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/docs/themes`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/docs/sections`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/docs/api`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
  ];

  try {
    const activeStore = { status: 'active' } as const;
    const live = { published: true, noindex: false,
      OR: [{ publishAt: null }, { publishAt: { lte: now } }] };
    const [stores, products, pages, posts, collections] = await Promise.all([
      prisma.store.findMany({
        where: activeStore,
        select: { slug: true, settings: true, updatedAt: true },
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
    ]);

    // Canonical base per store: verified custom domain wins over /s/<slug>.
    const rootOf = new Map(stores.map((s) => [s.slug,
      storeCanonicalUrl({ slug: s.slug, settingsObj: parseJSON(s.settings, {}) }, '/')]));
    const rootFor = (slug: string) => rootOf.get(slug) || `${base}/s/${enc(slug)}`;
    for (const s of stores) {
      const root = rootFor(s.slug);
      entries.push(
        { url: root, lastModified: s.updatedAt, changeFrequency: 'daily', priority: 0.9 },
        { url: `${root}/shop`, lastModified: s.updatedAt, changeFrequency: 'daily', priority: 0.8 },
        { url: `${root}/blog`, lastModified: s.updatedAt, changeFrequency: 'weekly', priority: 0.5 },
        { url: `${root}/policies`, lastModified: s.updatedAt, changeFrequency: 'monthly', priority: 0.3 },
        ...POLICY_DEFS.map((d) => ({ url: `${root}/policies/${d.slug}`,
          changeFrequency: 'monthly' as const, priority: 0.3 })),
      );
    }
    for (const p of products) {
      entries.push({
        url: `${rootFor(p.store.slug)}/product/${enc(p.slug || p.id)}`,
        lastModified: p.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    }
    for (const p of pages) {
      entries.push({
        url: `${rootFor(p.store.slug)}/pages/${enc(p.slug)}`,
        lastModified: p.updatedAt,
        changeFrequency: 'monthly',
        priority: 0.5,
      });
    }
    for (const c of collections) {
      entries.push({
        url: `${rootFor(c.store.slug)}/collections/${enc(c.slug)}`,
        lastModified: c.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.7,
      });
    }
    for (const p of posts) {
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
