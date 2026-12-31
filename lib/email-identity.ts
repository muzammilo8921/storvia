// Email identity spelling (dec29-next56) — ONE canonical definition for
// abuse-identity legs: first-order/per-customer discount identity,
// seller-blocked customer, fraud history, suppression, trial claim.
// Pure (no prisma) so discount-identity stays prisma-free.
//
// canonicalEmail existed for the trial claim only (lib/abuse-guard.ts);
// shopper legs keyed on the raw spelling, so a.b+shop@gmail.com reset
// first-order/per-customer caps, the seller blocklist, fraud refusal
// history and unsubscribe suppression recorded against ab@gmail.com —
// and vice versa when the alias spelling was stored first (the stored
// row was never fetched, so no exact compare could run).
//
// This is ABUSE identity, not account identity: login, customer-account
// upsert, loyalty spend and membership still key on the exact address.
// Merging alias spellings here only ever fails closed (a cap/block/
// suppression applies), never grants value.
//
// Providers that deliver user+tag@ to user@ (plus addressing). Stripping
// the tag for these stops aliases resetting caps. Only Gmail also
// ignores dots in the local part; for every other provider dots are
// significant and kept. Domains are NOT merged across providers
// (john@outlook.com != john@hotmail.com) except googlemail.com, which
// Google documents as the same mailbox as gmail.com. Yahoo is
// deliberately absent: it uses hyphenated disposable addresses, not
// +tags, and stripping a hyphen suffix would merge distinct users.
// Custom domains are absent too: plus addressing there is unknowable,
// and stripping would merge distinct mailboxes.
const PLUS_TAG_DOMAINS = new Set([
  'gmail.com', 'googlemail.com',
  'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
  'icloud.com', 'me.com', 'mac.com',
  'protonmail.com', 'proton.me', 'pm.me',
  'fastmail.com', 'zoho.com', 'zohomail.com',
  'aol.com', 'yandex.com', 'yandex.ru', 'gmx.com', 'gmx.net', 'web.de',
  'tutanota.com', 'tuta.io', 'tutamail.com',
]);
// Regional Microsoft domains (outlook.co.uk, hotmail.fr, live.in, …) share
// the same plus-addressing behaviour.
const PLUS_TAG_DOMAIN_RE = /^(outlook|hotmail|live|msn)\.[a-z]{2,}(\.[a-z]{2})?$/;
/** Providers with plus/Gmail alias spellings (dec29-next57: bulk
 *  suppression fetch only needs the domain leg for these). */
export const isPlusTagDomain = (domain: string) =>
  PLUS_TAG_DOMAINS.has(domain) || PLUS_TAG_DOMAIN_RE.test(domain);

/** Canonical abuse-identity spelling of an email, ''/raw when unusable. */
export function canonicalEmailIdentity(raw: string | null | undefined): string {
  // NFKC folds fullwidth/ligature spellings (ａｂ@, ﬁ@) onto ASCII;
  // zero-width/format chars inside the local part are invisible
  // spelling splits, never a distinct mailbox.
  const e = String(raw ?? '').normalize('NFKC')
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, '').trim().toLowerCase();
  const at = e.lastIndexOf('@');
  if (at < 1) return e;
  let local = e.slice(0, at);
  // Trailing-dot domain (gmail.com.) is the same mailbox; a leading dot
  // is an invalid spelling of the same domain, fail closed onto it.
  let domain = e.slice(at + 1).replace(/\.+$/, '').replace(/^\.+/, '');
  // IDN: bücher.de == xn--bcher-kva.de (URL hostname is IDNA/punycode,
  // and folds fullwidth domain letters too). Unparseable domains keep
  // their literal spelling — they simply never match a real mailbox.
  try {
    const host = new URL(`http://${domain}`).hostname.replace(/\.+$/, '');
    if (host) domain = host;
  } catch { /* keep literal domain */ }
  if (domain === 'googlemail.com') domain = 'gmail.com';
  const quoted = /^"([^"]*)"$/.exec(local);
  if (quoted) local = quoted[1];
  const originalLocal = local;
  if (isPlusTagDomain(domain)) local = local.split('+')[0];
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  // +tag-only / dots-only locals must not manufacture ONE shared bucket
  // ("@gmail.com") that unrelated spellings collide in: keep the literal
  // local so each stays its own (undeliverable) identity.
  if (!local) local = originalLocal;
  return `${local}@${domain}`;
}

/** Exact canonical compare — the decision; candidate fetch only widens. */
export function sameEmailIdentity(
  a: string | null | undefined, b: string | null | undefined,
): boolean {
  const x = canonicalEmailIdentity(a), y = canonicalEmailIdentity(b);
  return !!x && x.includes('@') && x === y;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, c => `\\${c}`);

/**
 * Prisma OR clauses (on an `email` field) fetching every stored spelling
 * that could canonicalise to this mailbox — a superset; callers MUST
 * decide with sameEmailIdentity/canonicalEmailIdentity on fetched rows.
 * Equals legs cover plain/canonical/dotted-legacy spellings even if the
 * LIKE pattern leg is ever escaped by Prisma; the startsWith pattern
 * (local chars as a subsequence, then %@domain) fetches stored alias
 * spellings (a.b+tag@, ab+tag@googlemail.) whose exact form is unknown.
 * Pattern leg only for plus-tag/Gmail domains (the only ones with alias
 * spellings) and locals of >=2 chars (a 1-char subsequence pattern would
 * fetch a whole domain's mailboxes and crowd out the true row).
 */
export function emailCandidateWhere(raw: string | null | undefined): any[] {
  const canon = canonicalEmailIdentity(raw);
  if (!canon) return [{ email: { equals: '', mode: 'insensitive' } }]; // never OR:[] (matches-all risk)
  const at = canon.lastIndexOf('@');
  if (at < 1) return [{ email: { equals: canon, mode: 'insensitive' } }];
  const local = canon.slice(0, at), domain = canon.slice(at + 1);
  const clauses: any[] = [
    { email: { equals: canon, mode: 'insensitive' } },
    { email: { equals: `${canon}.`, mode: 'insensitive' } },
    { email: { equals: `${canon}..`, mode: 'insensitive' } },
  ];
  const rawNorm = String(raw ?? '').trim().toLowerCase().replace(/\.+$/, '');
  if (rawNorm && rawNorm !== canon)
    clauses.push({ email: { equals: rawNorm, mode: 'insensitive' } });
  if (isPlusTagDomain(domain) && local.length >= 2) {
    const subseq = [...local].map(escapeLike).join('%');
    const variants = domain === 'gmail.com' ? [domain, 'googlemail.com'] : [domain];
    for (const v of variants)
      clauses.push({ email: { startsWith: `${subseq}%@${v}`, mode: 'insensitive' } });
  }
  return clauses;
}
