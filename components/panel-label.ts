// dec30-next97: stored machine codes reached the human verbatim —
// discount Kind read "Bxgy", developer scopes "read:orders", events
// "order.created", pills "On_hold" / "Pending_payment" (the .pill
// capitalize CSS masks single words only), invoice Status
// "out_for_delivery" · "partially_paid" · "jazzcash". Display-only:
// option values, statuses and saves keep the raw stored value.
const KNOWN: Record<string, string> = {
  bxgy: 'Buy X, get Y', cod: 'COD', jazzcash: 'JazzCash',
  easypaisa: 'Easypaisa', tcs: 'TCS', trialing: 'In trial',
  pending_payment: 'Payment pending', owner: 'Owner',
  admin: 'Admin', staff: 'Staff',
};
// Ambiguous codes mean different things per field.
const BY_FIELD: Record<string, Record<string, string>> = {
  method: { code: 'With a code', automatic: 'Automatic' },
  kind: { order: 'Whole order', products: 'Selected products',
    bxgy: 'Buy X, get Y', shipping: 'Shipping' },
  type: { percent: 'Percent', fixed: 'Fixed amount' },
};
const ACRONYM = new Set(['api', 'cod', 'otp', 'sms', 'pos', 'id', 'url']);
// Plan ids are stored lowercase ("growth", "trial"); owner home calls
// the trial the "Free month" — same words everywhere a plan is shown.
export function planLabel(v: unknown): string {
  return typeof v === 'string' && v.trim().toLowerCase() === 'trial'
    ? 'Free month' : panelLabel(v);
}
export function panelLabel(v: unknown, field?: string): string {
  if (typeof v !== 'string') return '';
  const raw = v.trim();
  if (!raw) return '';
  const key = raw.toLowerCase();
  const known = (field && BY_FIELD[field]?.[key]) || KNOWN[key];
  if (known) return known;
  // Already human words: keep them, just sentence-case the first letter.
  if (/^[A-Za-z][A-Za-z ]*$/.test(raw) && raw.includes(' '))
    return raw[0].toUpperCase() + raw.slice(1);
  const words = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[_\-.:/]+/).filter(Boolean)
    .map((w) => ACRONYM.has(w.toLowerCase()) ? w.toUpperCase() : w.toLowerCase());
  if (!words.length) return raw;
  const first = words[0];
  words[0] = ACRONYM.has(first.toLowerCase())
    ? first : first[0].toUpperCase() + first.slice(1);
  return words.join(' ');
}
