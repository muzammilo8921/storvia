// dec30-next109: stored contact-URI injection at the render boundary.
//
// Shopper/import-controlled email+phone are stored under weak shape
// checks (checkout and customer/order CSV use /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
// phone is free text) and panel pages interpolated them RAW into
// href={`mailto:${email}`} / href={`tel:${phone}`}. A checkout email
// "a@b.com?subject=Refund%20approved&body=..." passes that regex, so
// the seller's tap opens their mail client with attacker-chosen
// subject/body; a local part carrying ?/# (valid atext, accepted by
// the next95 send gate) splits the URI the same way, and % smuggles
// a pct-encoded split. A stored phone "+92...;ext=999" or
// "0300...,,,1234#" carries tel: parameters / DTMF pause+tones into
// the seller's dialer. Seller-set nav/footer links were already
// gated (next64/next77); shopper-stored contact fields rendered in
// the seller/owner panel were not.
//
// Fail closed at render (covers legacy/imported rows, no write-side
// change): mailto only for one bare mailbox (next95 singleMailAddress)
// with URI-dangerous local chars pct-encoded (RFC 6068); tel only
// for an optional leading + and 7-15 digits after folding Urdu/
// Arabic-Indic digits and dropping space/dash/paren/dot separators.
// Anything else returns null and callers render plain text — never
// a "cleaned" link that dials/mails a different party.
import { singleMailAddress } from './mail-boundary';
import { latinDigits } from './text-fold';

export function mailtoHref(raw: unknown, subject?: string): string | null {
  const addr = singleMailAddress(raw);
  if (!addr) return null;
  const at = addr.lastIndexOf('@');
  // ? # % & = in the local part are legal atext but URI structure in
  // a mailto: href — pct-encode them so the address stays one mailbox.
  const local = addr.slice(0, at).replace(/[%?#&=]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
  const base = `mailto:${local}@${addr.slice(at + 1)}`;
  return subject ? `${base}?subject=${encodeURIComponent(subject)}` : base;
}

export function telHref(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const v = latinDigits(String(raw)).trim();
  // Separators a human types are fine; parameters (;ext=), DTMF
  // pause/tones (, * #), letters and any other shape are not a
  // plain number — no link rather than a rewritten dial target.
  if (!/^\+?[0-9\s().-]+$/.test(v)) return null;
  const digits = v.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return `tel:${v.startsWith('+') ? '+' : ''}${digits}`;
}
