import {foldSearch, latinDigits} from './text-fold';

// dec31-next127: activity-log search (owner log + seller Settings →
// Activity + its CSV/API) was the one panel search next119 left raw:
// whole-phrase, case-SENSITIVE Postgres contains. The pill reads
// "Order Placed" but searching that found nothing (stored
// order.placed); "AHMED.KHAN@GMAIL.COM", reversed words and Urdu-digit
// order numbers ("۱۰۰۱") all hid rows that exist.
//
// Same folded any-order words as the other panels, with two guards
// panelSearchWordVariants must NOT bring here:
// - No phone/trunk variant expansion. Expanding 0300… to 92300… would
//   turn search into a phone oracle (below).
// - Digit-oracle guard (next118), widened: historical actor rows hold
//   the reserved phone-only address with the FULL phone and historical
//   detail can hold a raw phone, while both display masked (last 4
//   only). >=7 digits in the query can only be probing the hidden
//   number, so digit-bearing words then match neither reserved actors
//   nor detail. Digits are counted AFTER Urdu/Arabic-Indic → Latin
//   conversion (the old raw-\D count let Urdu digits bypass it), and
//   across the whole query, so chunking ("0300 1234567") cannot split
//   past the threshold. Short digit words (order numbers, the visible
//   last 4) still search normally.
const RESERVED_ACTOR = '@phone.storvia.invalid';
const digitCount = (v: string) => latinDigits(v).replace(/\D/g, '').length;
const contains = (v: string) => ({contains: v, mode: 'insensitive' as const});

/** Actor filter (owner log "Actor email"): insensitive, Urdu digits
 *  folded, reserved phone-only rows unmatchable by digit probing. */
export function actorSearchWhere(v: string): any {
  const value = latinDigits(String(v || '').trim());
  return digitCount(value) >= 7
    ? {actor: {...contains(value), not: {contains: RESERVED_ACTOR}}}
    : {actor: contains(value)};
}

/** ?q= search over actor/action/detail, or null for an empty query.
 *  Every folded word must match some field (any order, <=6 words). */
export function activitySearchWhere(q?: string): any {
  const raw = String(q || '').trim();
  if (!raw) return null;
  const words = [...new Set(foldSearch(raw).split(' ').filter(Boolean))].slice(0, 6);
  // Pure-punctuation query ("###") folds to nothing — keep the raw
  // contains (matches nothing) instead of dropping the filter.
  if (!words.length)
    return {OR: [{actor: contains(raw)}, {action: contains(raw)}, {detail: contains(raw)}]};
  const digitHeavy = words.reduce((n, w) => n + digitCount(w), 0) >= 7;
  return {AND: words.map(w => ({OR: [
    digitHeavy
      ? {actor: {...contains(w), not: {contains: RESERVED_ACTOR}}}
      : {actor: contains(w)},
    {action: contains(w)},
    // Digit-bearing words in a digit-heavy query get no detail leg:
    // historical detail phones display masked, so a hit would confirm
    // the hidden number. Non-digit words still search detail.
    ...(digitHeavy && digitCount(w) > 0 ? [] : [{detail: contains(w)}]),
  ]}))};
}
