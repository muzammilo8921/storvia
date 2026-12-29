// Phone identity — ONE normalization + candidate-fetch definition shared by
// fraud/blocked-customer (lib/fraud.ts), discount identity
// (lib/discount-identity.ts) and the checkout blocklist query, so they can
// never disagree about who the customer is. Pure module (no prisma import)
// so discount-identity stays prisma-free.
//
// dec29-next55: identity split on SPELLING of the stored number. Checkout
// stores the phone as typed ("0300-1234567" is the normal way to type it),
// but the candidate fetch was `phone contains <last 9 digits>` — a dashed/
// spaced/dotted stored number does not contain that contiguous run, so the
// row was never fetched and the exact normalized compare never ran. A
// seller-blocked customer, a first-order/per-customer discount repeat, and
// fraud refusal history all reset by formatting the FIRST order's phone
// and using a fresh email + plain phone on the repeat. The (0)-trunk
// spelling ("+92 (0)300…") and non-ASCII digits (Urdu ۰۳۰۰…, Arabic-Indic,
// fullwidth — typed on PK keyboards / pasted) also normalized to a
// different/empty identity.

/** Zero code points of common decimal-digit blocks (Unicode Nd). */
const DIGIT_ZEROS = [
  0x0030, 0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66,
  0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0de6, 0x0e50, 0x0ed0, 0x0f20, 0x1040,
  0x17e0, 0x1810, 0x1946, 0x19d0, 0x1a80, 0x1a90, 0x1b50, 0x1bb0, 0x1c40,
  0x1c50, 0xa620, 0xa8d0, 0xa900, 0xa9d0, 0xa9f0, 0xaa50, 0xabf0, 0xff10,
];

/** Fold any decimal-digit spelling to ASCII digits, drop everything else. */
export function foldPhoneDigits(raw: string | null | undefined): string {
  let out = '';
  for (const ch of String(raw ?? '')) {
    const cp = ch.codePointAt(0)!;
    for (const z of DIGIT_ZEROS) {
      if (cp >= z && cp <= z + 9) { out += String(cp - z); break; }
    }
  }
  return out;
}

/**
 * Canonical phone identity: digits only, PK trunk/country unified
 * (03xx… == +923xx… == 00923xx… == +92 (0)3xx…), non-ASCII digits folded.
 * Non-PK numbers keep their full international digits (no trunk guessing:
 * stripping a (0) after an unknown country code could merge two distinct
 * numbers). Empty when no digits at all.
 */
export function normalizePhoneIdentity(raw: string | null | undefined): string {
  let d = foldPhoneDigits(raw);
  if (d.startsWith('0092')) d = d.slice(2);
  if (d.startsWith('920') && d.length === 13) d = '0' + d.slice(3); // +92 (0)3xx…
  else if (d.startsWith('92') && d.length === 12) d = '0' + d.slice(2);
  return d;
}

/**
 * Substring patterns for the Prisma `phone: { contains }` candidate fetch:
 * every common separator grouping of the subscriber core, so a stored
 * "0300-1234567" / "+92 300 123 4567" / "0300.123.4567" is fetched as a
 * candidate. Patterns are ONLY a superset fetch — callers must still run
 * the exact normalizePhoneIdentity compare, which rejects the false
 * positives a shared last-7 grouping can pull in. Bounded (<=13 patterns,
 * each >=7 chars) so the OR stays cheap and selective. Short numbers get
 * no patterns: they cannot bind an identity (callers already gate length).
 */
export function phoneCandidatePatterns(normalized: string): string[] {
  const d = String(normalized || '');
  if (d.length < 10) return [];
  const core = d.slice(-10); // subscriber part, trunk/country stripped
  const pats = new Set<string>([d, '92' + core, core, core.slice(3)]);
  for (const sep of ['-', ' ', '.']) {
    pats.add(core.slice(0, 3) + sep + core.slice(3)); // 300-1234567
    pats.add(core.slice(0, 3) + sep + core.slice(3, 6) + sep + core.slice(6)); // 300-123-4567
    pats.add(core.slice(3, 6) + sep + core.slice(6)); // 123-4567
  }
  return [...pats];
}
