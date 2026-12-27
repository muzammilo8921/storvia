// Performance helpers (agent 105). Bounded pagination prevents unbounded
// findMany scans (123 call sites audited) from growing with store size.
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 24;

/** Parse ?page=&limit= (or take/skip) into safe Prisma take/skip. */
export function parsePagination(
  params: URLSearchParams | Record<string, string | string[] | undefined>,
  opts: { defaultLimit?: number; maxLimit?: number } = {},
): { take: number; skip: number; page: number; limit: number } {
  const get = (k: string): string | undefined => {
    if (params instanceof URLSearchParams) return params.get(k) ?? undefined;
    const v = params[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const max = opts.maxLimit ?? MAX_PAGE_SIZE;
  const rawLimit = Number(get('limit') ?? get('take'));
  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(Math.floor(rawLimit), max)
    : (opts.defaultLimit ?? DEFAULT_PAGE_SIZE);
  const rawPage = Number(get('page'));
  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.min(2000, Math.floor(rawPage)) : 1; // bounded OFFSET
  const rawSkip = Number(get('skip'));
  const skip = Number.isFinite(rawSkip) && rawSkip >= 0 && get('page') === undefined
    ? Math.min(100_000, Math.floor(rawSkip))
    : (page - 1) * limit;
  return { take: limit, skip, page, limit };
}

/** Cache-Control values: private/no-store for authed APIs, SWR for public reads. */
export const CACHE = {
  privateNoStore: 'private, no-store',
  publicShort: 'public, max-age=60, stale-while-revalidate=300',
  publicCatalog: 'public, max-age=300, stale-while-revalidate=3600',
  staticAsset: 'public, max-age=86400, stale-while-revalidate=604800',
} as const;

export function cacheHeaders(value: string): Record<string, string> {
  return { 'Cache-Control': value };
}

/** Run independent async work concurrently instead of sequential awaits. */
export async function parallel<T extends readonly unknown[]>(
  tasks: { [K in keyof T]: () => Promise<T[K]> },
): Promise<T> {
  return Promise.all(tasks.map((t) => t())) as unknown as Promise<T>;
}
