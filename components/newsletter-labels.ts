// dec31-next139 adaa: Newsletter panel truth labels (display-only).
// Campaign truth (lib/marketing subscriberChunks + marketing-core):
// only status exactly 'subscribed' is mailed, emails are normalised
// (lower/trim/trailing-dot) and deduped to one mailbox, unknown
// legacy statuses fail closed and are never emailed. The panel used
// to pill 'Subscribed'/' subscribed ' exactly like a real subscriber,
// count blank/invalid-email and duplicate rows as "confirmed", let
// the KPI buckets silently not add up to Total, print "Invalid Date",
// and show audience "(0)" when the segment-count read had failed.
import { canonicalEmailIdentity } from '@/lib/email-identity';
export type SubscriberLike = { email?: unknown; status?: unknown; createdAt?: unknown };
const STATUSES = ['pending', 'subscribed', 'unsubscribed'] as const;
const emailOf = (r: SubscriberLike) => typeof r?.email === 'string' ? r.email.trim() : '';
export const subscriberEmailValid = (r: SubscriberLike) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailOf(r).replace(/\.+$/, ''));
// dec31-next145 adaa: one mailbox = canonical identity (Gmail dots/+tag,
// googlemail) — the send suppression set is canonical, so an alias
// subscribed row beside a plain unsubscribed row never receives mail
// and must not read/count as a separate confirmed person.
const mailbox = (r: SubscriberLike) => canonicalEmailIdentity(emailOf(r));
export type SubscriberOpts = { pendingSuppresses?: boolean; now?: Date };
const cleanStatus = (r: SubscriberLike) =>
  (STATUSES as readonly string[]).includes(String(r?.status)) ? String(r.status) : '';

function analyse(rows: SubscriberLike[], opts: SubscriberOpts = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter(r => r && typeof r === 'object');
  // Mailbox groups over usable rows only (clean status + valid email).
  const groups = new Map<string, Set<string>>();
  // Suppressor rows per mailbox: unsubscribed/corrupt status always
  // suppresses the canonical mailbox at send time (owner blast:
  // status notIn subscribed/pending; seller suppressedEmails: status
  // not subscribed, so pending suppresses there too — caller says).
  const suppressors = new Map<string, number>();
  const isSuppressor = (r: SubscriberLike) => {
    if (!subscriberEmailValid(r)) return false;
    const st = cleanStatus(r);
    return !st || st === 'unsubscribed' || (!!opts.pendingSuppresses && st === 'pending');
  };
  for (const r of list) {
    if (isSuppressor(r)) suppressors.set(mailbox(r), (suppressors.get(mailbox(r)) || 0) + 1);
    const st = cleanStatus(r);
    if (!st || !subscriberEmailValid(r)) continue;
    const k = mailbox(r);
    if (!groups.has(k)) groups.set(k, new Set());
    groups.get(k)!.add(st);
  }
  const suppressedByOther = (r: SubscriberLike) =>
    (suppressors.get(mailbox(r)) || 0) - (isSuppressor(r) ? 1 : 0) > 0;
  const needsFix = (r: SubscriberLike) =>
    !cleanStatus(r) || !subscriberEmailValid(r)
    || ((cleanStatus(r) === 'subscribed' || cleanStatus(r) === 'pending')
      && suppressedByOther(r));
  const seenMailboxStatus = new Set<string>();
  const duplicate = new Set<SubscriberLike>();
  for (const r of list) {
    if (needsFix(r)) continue;
    const k = `${mailbox(r)}|${cleanStatus(r)}`;
    if (seenMailboxStatus.has(k)) duplicate.add(r);
    else seenMailboxStatus.add(k);
  }
  // A pending mailbox suppressed only by its own pending row (seller
  // rule) is still waiting to confirm; a subscribed mailbox with any
  // suppressor row, and a pending one with a hard suppressor, is not
  // mailable/confirmed. Unsubscribed mailboxes always count as such.
  const hardSuppressors = new Set(list.filter(r => subscriberEmailValid(r)
    && (!cleanStatus(r) || cleanStatus(r) === 'unsubscribed')).map(mailbox));
  const mailboxesWith = (st: string, without: string[] = []) =>
    [...groups].filter(([k, g]) => g.has(st) && without.every(w => !g.has(w))
      && (st === 'unsubscribed' ? true
        : st === 'pending' ? !hardSuppressors.has(k)
        : !(suppressors.get(k) || 0))).length;
  // New confirmed people in 7 days: earliest subscribed row of a
  // mailable mailbox inside the window (a fresh duplicate row of an
  // old subscriber, or a future/corrupt date, is not a new person).
  const now = opts.now instanceof Date && !isNaN(+opts.now) ? +opts.now : Date.now();
  const firstSubscribed = new Map<string, number>();
  for (const r of list) {
    if (cleanStatus(r) !== 'subscribed' || !subscriberEmailValid(r) || needsFix(r)) continue;
    const t = +new Date(r.createdAt as any);
    if (isNaN(t)) continue;
    const k = mailbox(r);
    if (!firstSubscribed.has(k) || t < firstSubscribed.get(k)!) firstSubscribed.set(k, t);
  }
  const newConfirmed = [...firstSubscribed.values()]
    .filter(t => t >= now - 7 * 864e5 && t <= now).length;
  return { list, needsFix, duplicate, newConfirmed,
    confirmed: mailboxesWith('subscribed', ['unsubscribed']),
    pending: mailboxesWith('pending', ['subscribed', 'unsubscribed']),
    unsubscribed: mailboxesWith('unsubscribed') };
}

export function newsletterSummary(rows: SubscriberLike[], opts: SubscriberOpts = {}) {
  const a = analyse(rows, opts);
  const needsFix = a.list.filter(r => a.needsFix(r) || a.duplicate.has(r)).length;
  const parts = [`${a.confirmed} confirmed`];
  if (a.pending) parts.push(`${a.pending} waiting to confirm`);
  if (needsFix) parts.push(`${needsFix} need fix`);
  return { confirmed: a.confirmed, pending: a.pending,
    unsubscribed: a.unsubscribed, needsFix, newConfirmed: a.newConfirmed, total: a.list.length,
    header: parts.join(' · ') };
}

export function subscriberStatusLabels(rows: SubscriberLike[], opts: SubscriberOpts = {}) {
  const a = analyse(rows, opts);
  return a.list.map(r => a.needsFix(r) ? 'Needs fix'
    : a.duplicate.has(r) ? 'Duplicate'
    : cleanStatus(r) === 'pending' ? 'Pending confirm'
    : cleanStatus(r) === 'subscribed' ? 'Subscribed' : 'Unsubscribed');
}
export function subscriberStatusLabel(row: SubscriberLike, rows: SubscriberLike[] = [row], opts: SubscriberOpts = {}) {
  const i = (Array.isArray(rows) ? rows : []).indexOf(row);
  return subscriberStatusLabels(rows, opts)[i >= 0 ? i : 0] || 'Needs fix';
}

export function subscriberEmailLabel(row: SubscriberLike) {
  const e = emailOf(row);
  if (!e) return 'Email missing';
  return subscriberEmailValid(row) ? e : `${e} (invalid)`;
}

export function subscriberJoinedLabel(row: SubscriberLike) {
  const d = new Date(row?.createdAt as any);
  return isNaN(+d) ? 'Date unknown'
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// dec31-next140 adaa: row actions must match the API. PATCH allows
// only status, and only 'unsubscribed' (email edit always 400'd
// "Bad status"; 'subscribed' is confirm-by-email only), and the
// suppression write after the flip throws on an invalid email — so
// Unsubscribe is offered only where it can really save. DELETE is
// refused (409) unless raw status is subscribed/pending: unsubscribed
// and unknown rows are retained suppression records, labelled so
// instead of showing a Delete that always fails.
export function subscriberActions(rows: SubscriberLike[]) {
  const list = (Array.isArray(rows) ? rows : []).filter(r => r && typeof r === 'object');
  return list.map(r => {
    const raw = typeof r.status === 'string' ? r.status : '';
    const canDelete = raw === 'subscribed' || raw === 'pending';
    return {
      canEdit: raw !== 'unsubscribed' && subscriberEmailValid(r),
      canDelete,
      note: canDelete ? '' : 'Retained',
    };
  });
}

// A failed/missing/corrupt segment count is unknown, never a false 0
// ("nobody to send to" while the send path re-checks for real).
export function segmentOptions(
  defs: { id: string; label: string }[],
  counts: Record<string, unknown> | null | undefined,
) {
  return (Array.isArray(defs) ? defs : []).map(s => {
    const c = counts?.[s.id];
    return { id: s.id, label: s.label,
      count: typeof c === 'number' && Number.isInteger(c) && c >= 0 ? c : null };
  });
}
