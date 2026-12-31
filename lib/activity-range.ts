/** dec31-next132: owner Activity stat-card ranges, pure (no prisma).
 * The "Last 24 hours" / "Last 7 days" cards count rolling windows
 * (now-24h / now-7d), but their links used to be date-only
 * ?from=<UTC date>, which activityWhere parses as UTC midnight — a
 * 24h-to-48h (7-to-8-day) window, so "Matching filter" after the
 * click disagreed with the card number. Cards now link ?range=24h|7d
 * and both the counts and the filter derive from these same starts. */
export type ActivityRange = '24h' | '7d';

export function parseActivityRange(v: unknown): ActivityRange | undefined {
  return v === '24h' || v === '7d' ? v : undefined;
}

export function activityRangeStart(range: ActivityRange, now = Date.now()): Date {
  return new Date(now - (range === '24h' ? 24 : 7 * 24) * 3600 * 1000);
}

export function activityRangeLabel(range: ActivityRange): string {
  return range === '24h' ? 'Last 24 hours' : 'Last 7 days';
}
