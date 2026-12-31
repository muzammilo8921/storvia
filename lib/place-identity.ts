// Place identity spelling (dec30-next90) — ONE canonical definition for
// geography matching: shipping-zone city/province/postal and tax
// region-rate city/province. Email/phone/country identity were already
// canonicalised (lib/email-identity, lib/phone-identity, canonical-
// CountryCode); place names compared as raw lowercased text, so the
// SAME place spelled "Lahore.", "Laho\u200bre", "Lahore, Punjab"
// (autofill), "Zurich" for "Zürich", "St. Louis" for "Saint Louis", or
// a postal code in Urdu digits dodged the seller's city zone (cheaper
// catch-all/flat rate, or past uncovered='block') and the higher
// city/province tax region rate (base rate instead). Canonicalising
// both sides only ever matches MORE spellings of a place the seller
// named — it never invents a place: "Lahor"/"Zurichville" stay
// distinct, and an empty canonical key matches nothing.
import { latinDigits } from './shopper-digits';

// Whole-token abbreviations that are the same word in place names.
const TOKEN_FOLD: Record<string, string> = { st: 'saint', mt: 'mount', ft: 'fort' };

/** Canonical city/province/region key, '' when nothing name-like remains. */
export function canonicalPlaceKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // Autofill writes "Lahore, Punjab" into the city field (and
  // "Punjab, Pakistan" into province): the place is the first segment.
  const first = raw.split(',')[0];
  const folded = first
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // diacritics: Zürich == Zurich
    // Bidi overrides/isolates, zero-width, BOM, soft hyphen: invisible
    // spelling splits, never a distinct place (cf. stripDisplaySpoofChars).
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '')
    .toLowerCase()
    // Punctuation is separator, not identity: "Lahore." / "Winston-Salem"
    // / "L'Aquila" == "Lahore" / "Winston Salem" / "L Aquila".
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (!folded) return '';
  return folded.split(' ').map(t => TOKEN_FOLD[t] || t).join(' ');
}

/** True when two place spellings name the same place (both non-empty). */
export function samePlace(a: unknown, b: unknown): boolean {
  const x = canonicalPlaceKey(a), y = canonicalPlaceKey(b);
  return !!x && x === y;
}

/** Canonical postal code: Urdu/Arabic/fullwidth digits fold to Latin,
 *  spaces/hyphens/dots are separators ("SW1A-1AA" == "SW1A 1AA"), case
 *  and invisible format chars carry no identity. Other characters are
 *  kept, so a pattern's internal '*' stays literal (only a trailing
 *  '*' is the prefix wildcard, handled by the caller). */
export function canonicalPostalKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return latinDigits(raw)
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '')
    .toLowerCase()
    .replace(/[\s.\-]+/g, '');
}
