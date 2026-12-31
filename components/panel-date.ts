// dec30-next98: panel dates a first-time seller misread. Default-locale
// toLocaleDateString() printed 3/4/2026 for 4 March (en-US month-first,
// ambiguous in Pakistan), list cells printed raw ISO 2026-12-25,
// unguarded rows printed "Invalid Date" / 1/1/1970, and server-rendered
// pages formatted in the server's timezone (UTC on Vercel), so an order
// placed 1am PKT showed the previous day. Display-only: stored values,
// date-input values (YYYY-MM-DD) and saves are unchanged.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parse(v: unknown): Date | null {
  if (v == null || v === '') return null;
  const d = v instanceof Date ? v
    : typeof v === 'string' || typeof v === 'number' ? new Date(v) : null;
  if (!d || !Number.isFinite(d.getTime())) return null;
  const y = d.getUTCFullYear();
  // Epoch/zero and far-future rows are corrupt data, not real dates.
  if (y < 2000 || y > 2100) return null;
  return d;
}

/** "4 Mar 2026" — month named, so day/month can never swap.
 *  Pass the store timezone on server-rendered pages; in the browser
 *  the seller's own timezone is already correct. */
export function panelDate(v: unknown, timeZone?: string, fallback = '—'): string {
  if (!timeZone) timeZone = undefined;
  const d = parse(v);
  if (!d) return fallback;
  try {
    return d.toLocaleDateString('en-GB',
      { day: 'numeric', month: 'short', year: 'numeric', timeZone });
  } catch { return fallback; }
}

/** "4 Mar 2026, 7:30 pm" — no seconds, no locale guessing. */
export function panelDateTime(v: unknown, timeZone?: string, fallback = '—'): string {
  if (!timeZone) timeZone = undefined;
  const d = parse(v);
  if (!d) return fallback;
  try {
    const date = d.toLocaleDateString('en-GB',
      { day: 'numeric', month: 'short', year: 'numeric', timeZone });
    const time = d.toLocaleTimeString('en-GB',
      { hour: 'numeric', minute: '2-digit', hour12: true, timeZone })
      .replace(/\s+/g, ' ').toLowerCase();
    return `${date}, ${time}`;
  } catch { return fallback; }
}

/** Date-only values (discount start, gift-card expiry): stored as UTC
 *  midnight for the calendar day the seller picked, so read the UTC
 *  calendar day — local conversion would move it to the day before
 *  for sellers west of UTC. "25 Dec 2026". */
export function panelCalendarDate(v: unknown, fallback = '—'): string {
  if (typeof v === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v.trim());
    if (m) {
      const y = +m[1], mo = +m[2], day = +m[3];
      if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || day < 1 || day > 31)
        return fallback;
      return `${day} ${MONTHS[mo - 1]} ${y}`;
    }
  }
  const d = parse(v);
  if (!d) return fallback;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
