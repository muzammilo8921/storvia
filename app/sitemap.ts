import type { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';
import { siteUrl } from '@/lib/site-url';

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
    { url: `${base}/signup`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/faq`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/blog`, lastModified: now, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${base}/docs`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/docs/themes`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/docs/sections`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/docs/api`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
  ];

  try {
    const activeStore = { status: 'active' } as const;
    const [stores, products, pages, posts] = await Promise.all([
      prisma.store.findMany({
        where: activeStore,
        select: { slug: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 10_000,
      }),
      prisma.product.findMany({
        where: { status: 'active', store: activeStore },
        select: { id: true, updatedAt: true, store: { select: { slug: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 25_000,
      }),
      prisma.page.findMany({
        where: { published: true, store: activeStore },
        select: { slug: true, createdAt: true, store: { select: { slug: true } } },
        orderBy: { createdAt: 'desc' },
        take: 5_000,
      }),
      prisma.blogPost.findMany({
        where: { published: true, store: activeStore },
        select: { slug: true, createdAt: true, store: { select: { slug: true } } },
        orderBy: { createdAt: 'desc' },
        take: 5_000,
      }),
    ]);

    for (const s of stores) {
      const root = `${base}/s/${enc(s.slug)}`;
      entries.push(
        { url: root, lastModified: s.updatedAt, changeFrequency: 'daily', priority: 0.9 },
        { url: `${root}/shop`, lastModified: s.updatedAt, changeFrequency: 'daily', priority: 0.8 },
        { url: `${root}/blog`, lastModified: s.updatedAt, changeFrequency: 'weekly', priority: 0.5 },
        { url: `${root}/policies`, lastModified: s.updatedAt, changeFrequency: 'monthly', priority: 0.3 },
      );
    }
    for (const p of products) {
      entries.push({
        url: `${base}/s/${enc(p.store.slug)}/product/${enc(p.id)}`,
        lastModified: p.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.8,
      });
    }
    for (const p of pages) {
      entries.push({
        url: `${base}/s/${enc(p.store.slug)}/pages/${enc(p.slug)}`,
        lastModified: p.createdAt,
        changeFrequency: 'monthly',
        priority: 0.5,
      });
    }
    for (const p of posts) {
      entries.push({
        url: `${base}/s/${enc(p.store.slug)}/blog/${enc(p.slug)}`,
        lastModified: p.createdAt,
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
