// dec30-next95: ONE recipient/header gate for every mail send path
// (platform SMTP, Brevo/Resend, store SMTP, email outbox).
//
// sendMailImmediate sanitised the subject and header VALUES but passed
// `to` verbatim, and header NAMES unsanitised; the outbox enqueue regex
// (/^[^@\s]+@[^@\s]+\.[^@\s]+$/, also the customer/order CSV import
// shape) accepts comma/semicolon/colon/angle spellings. Nodemailer
// parses `to` as an address LIST, so a stored recipient of
// "victim@x, attacker@y" copies the attacker, and the one-@ stored
// shape "victim,attacker@y" (passes that regex, e.g. via CSV import or
// a legacy settings/seller-notification row) reroutes the envelope to
// the attacker ONLY — order PII, unsubscribe tokens and seller alerts
// delivered to whoever planted the spelling. A CRLF spelling reroutes
// the same way. Recipients here are always ONE mailbox: anything that
// is not a single bare addr-spec is refused, never "cleaned" into a
// different recipient.
import { sanitizeHeaderValue } from './sanitize';

// Dot-atom local part (atext + unicode letters for SMTPUTF8 mailboxes);
// no quoted-string local, no specials that start a list/group/route.
const LOCAL_RE = /^[\p{L}\p{M}\p{N}!#$%&'*+\-/=?^_`{|}~]+(?:\.[\p{L}\p{M}\p{N}!#$%&'*+\-/=?^_`{|}~]+)*$/u;
const LABEL_RE = /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{N}])?$/u;

/** The single bare recipient address, normalised (domain lowercased +
 *  punycoded, one trailing domain dot dropped), or null when the value
 *  is not exactly one mailbox. Callers fail closed on null. */
export function singleMailAddress(raw: unknown): string | null {
  const v = String(raw ?? '').trim();
  if (!v || v.length > 254) return null;
  const at = v.indexOf('@');
  if (at < 1 || at !== v.lastIndexOf('@')) return null;
  const local = v.slice(0, at);
  if (local.length > 64 || !LOCAL_RE.test(local)) return null;
  let domain = v.slice(at + 1).replace(/\.$/, '');
  if (!domain || domain.length > 253 || domain.includes('..')) return null;
  const labels = domain.split('.');
  if (labels.length < 2) return null;
  for (const label of labels)
    if (!label || label.length > 63 || !LABEL_RE.test(label)) return null;
  const tld = labels[labels.length - 1];
  if (!(/^[\p{L}]{2,}$/u.test(tld) || /^xn--[a-z0-9-]{2,}$/i.test(tld))) return null;
  // IDNA-normalise (bücher.example -> xn--bcher-kva.example) so the
  // envelope, suppression identity and provider payload all see the
  // same spelling; an unparseable domain is refused, not passed on.
  try {
    domain = new URL(`http://${domain}`).hostname.replace(/\.$/, '');
  } catch { return null; }
  if (!domain.includes('.')) return null;
  return `${local}@${domain}`;
}

// Headers a caller may never set through the generic headers bag:
// envelope/identity/content headers belong to the transport and the
// explicit from/to/subject arguments (a stored outbox headers blob
// carrying Bcc/Reply-To must not add a recipient or reroute replies).
const FORBIDDEN_HEADERS = new Set([
  'bcc', 'cc', 'to', 'from', 'reply-to', 'sender', 'return-path',
  'subject', 'date', 'message-id', 'mime-version', 'content-type',
  'content-transfer-encoding', 'dkim-signature', 'authentication-results',
  'received',
]);

/** Caller headers with safe names only, envelope-override names dropped,
 *  values header-sanitised. List-Unsubscribe(-Post) passes through. */
export function cleanMailHeaders(
  headers?: Record<string, string> | null,
): Record<string, string> {
  if (!headers || typeof headers !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (!/^[A-Za-z0-9-]+$/.test(k) || FORBIDDEN_HEADERS.has(k.toLowerCase())) continue;
    const value = sanitizeHeaderValue(String(v ?? ''), 500);
    if (value) out[k] = value;
  }
  return out;
}
