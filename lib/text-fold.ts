import {normalizePhoneIdentity, phoneCandidatePatterns} from './phone-identity';
// Paste / phone-keyboard reality (next90 probes): sellers type with
// Urdu keyboards and copy from WhatsApp. Urdu/Arabic-Indic digits
// (۱۲۳ / ١٢٣) in a type=number field read as empty and silently
// cleared the setting; whole-phrase search missed reversed words,
// hyphenated slugs and accented names; a pasted password carried
// invisible surrounding spaces into a "wrong password" dead end.

/** Urdu (۰-۹) and Arabic-Indic (٠-٩) digits to Latin 0-9. */
export const latinDigits = (s: string) =>
  s.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
   .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));

/** Fold text for search: case, accents, Urdu digits, ZWNJ/ZWJ/ZWSP,
 *  hyphen/underscore/slash word breaks, fullwidth forms, and
 *  punctuation. Dictated or WhatsApp-pasted queries carry sentence
 *  punctuation ("REF-1024, please check", "Cafe Store 12.") — the
 *  comma/period used to make every row vanish (next91 probe). */
export const foldSearch = (s: any) =>
  latinDigits(String(s ?? '').normalize('NFKC'))
    .replace(/[\u200c\u200d\u200b]/g, ' ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ').trim();

/* Sentence filler in dictated/pasted queries: "mujhe cafe store
   dikhao", "studio theme please", "reference REF-1024" matched
   nothing though the row exists (next91 probe). These words name
   the asking, not the row, in every search that uses matchSearch
   (owner themes, plan-assign stores, owner pending payments). */
const SEARCH_FILLER = new Set(['the','a','an','me','my','please','kindly',
 'show','find','search','check','reference','theme','store','payment',
 'need','want','looking','open','for','to','of','in','on','is','it',
 'mujhe','mujhay','dikhao','dikha','batao','chahiye','hai','hain','ka',
 'ki','ke','karna','karo','kar','do','de','wala','wali','yeh','ye',
 'par','per','kholo','lagao','dhoondo','talash']);

/** Every real query word must appear in the haystack (any order). */
export const matchSearch = (haystack: any, query: any) => {
  const words = foldSearch(query).split(' ')
    .filter((w) => w && !SEARCH_FILLER.has(w));
  if (!words.length) return true;
  const hay = foldSearch(haystack);
  return words.every((w) => hay.includes(w));
};

/* Panel main-list search (dec31-next119): the small lists got folded
 * any-order search in next96, but products/customers/orders/owner
 * lists still used raw substring — "khan ahmed", "0300-1234567" for a
 * stored "+92 300 1234567", Urdu-digit order numbers and "#1001"
 * pasted from WhatsApp all hid the row, and server `contains` without
 * mode:'insensitive' missed "AHMED" on Postgres. One matcher for
 * client lists + one variant builder for Prisma where-clauses, so
 * every panel search answers the same way. No filler-word dropping —
 * searching "store" must mean store. */

/** Spellings of one folded search word worth trying: PK phone trunk /
 *  country forms (0300… == 92300… == 0092300…) so either stored
 *  spelling matches either typed spelling. */
export const searchWordVariants = (w: string): string[] => {
  const out = new Set([w]);
  if (/^\d{4,}$/.test(w)) {
    if (w.startsWith('0092')) { out.add('0' + w.slice(4)); out.add(w.slice(2)); }
    else if (w.startsWith('92') && w.length >= 8) out.add('0' + w.slice(2));
    else if (w.startsWith('0')) { out.add('92' + w.slice(1)); out.add(w.slice(1)); }
    else if (w.startsWith('00')) out.add(w.slice(2));
  }
  return [...out].filter((v) => v.length >= 3 || v === w);
};

const phoneQueryDigits = (query: any): string => {
  const words = foldSearch(query).split(' ').filter(Boolean);
  if (!words.length || !words.every((w) => /^\d+$/.test(w))) return '';
  const digits = words.join('');
  return digits.length >= 10 ? digits : '';
};

/** Every query word must appear in the folded haystack (any order) or
 *  its compact (space-free) form; a full phone number matches across
 *  trunk/country/separator spellings. */
export const matchPanelSearch = (haystack: any, query: any): boolean => {
  const words = foldSearch(query).split(' ').filter(Boolean);
  if (!words.length) {
    const raw = String(query ?? '').trim().toLowerCase();
    return !raw || String(haystack ?? '').toLowerCase().includes(raw);
  }
  const hay = foldSearch(haystack);
  const compact = hay.replace(/ /g, '');
  const phone = phoneQueryDigits(query);
  if (phone) {
    const core = phone.slice(-10);
    return [phone, normalizePhoneIdentity(phone), '92' + core, core]
      .some((v) => v && compact.includes(v));
  }
  return words.every((w) =>
    searchWordVariants(w).some((v) => hay.includes(v) || compact.includes(v)));
};

/** Prisma form of the same search: one variant list per query word
 *  (AND across words, OR across variants/fields at the call site).
 *  A full phone number becomes one group of separator groupings, so a
 *  stored "0300-1234567" / "+92 300 1234567" is found by either
 *  spelling. Bounded: <=6 words. Callers add mode:'insensitive'. */
export const panelSearchWordVariants = (query: any): string[][] => {
  const phone = phoneQueryDigits(query);
  if (phone) {
    const pats = phoneCandidatePatterns(normalizePhoneIdentity(phone));
    return [[...new Set([phone, ...pats])]];
  }
  const words = [...new Set(foldSearch(query).split(' ').filter(Boolean))].slice(0, 6);
  // Pure-punctuation query ("###") folds to nothing — keep the raw
  // contains (matches nothing) instead of dropping the filter.
  if (!words.length) return String(query ?? '').trim() ? [[String(query).trim()]] : [];
  return words.map(searchWordVariants);
};

/** Numeric field value from typed/pasted text: Latin digits only. */
export const digitsOnly = (s: string) => latinDigits(s).replace(/[^0-9]/g, '');

/** Paste handler for confirm-password fields: a password copied from
 *  WhatsApp/notes often arrives with surrounding spaces or a newline,
 *  which then fails as "wrong password" with nothing visible wrong.
 *  Trim only the pasted text — spaces the user types stay theirs. */
export const pasteTrimmed = (e: any, current: string, set: (v: string) => void) => {
  const t = e.clipboardData?.getData?.('text');
  if (typeof t !== 'string') return;
  const trimmed = t.trim();
  if (trimmed === t) return;
  e.preventDefault();
  const el = e.currentTarget;
  const a = el?.selectionStart ?? current.length;
  const b = el?.selectionEnd ?? current.length;
  set(current.slice(0, a) + trimmed + current.slice(b));
};
