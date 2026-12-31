import { createHash, randomUUID } from 'node:crypto';
import { prisma } from './prisma';
import { sendMail } from './mailer';
import { siteUrl } from './site-url';
import { hasApp } from './apps';
import { logActivity } from './auth';
import { STORE_CAMPAIGN_MAX_PER_DAY, STORE_CAMPAIGN_MAX_RECIPIENTS } from './tenant';
import {
  makeConsentToken, verifyConsentToken, segmentRecipients, campaignCapCheck,
  parseMarketingConfig, escapeHtml, fillVars, SEGMENTS, PAID_EXCLUDED,
  isSubscriberStatus, isSuppressionReason, CONFIRM_CLEARABLE_REASONS, isSegmentId,
  type SegmentId, type CustomerFacts, type MarketingConfig,
} from './marketing-core';

export * from './marketing-core';
import { sanitizeEmailHtml, htmlToText, fillEmailVars } from './email-html';
import { safePublicHttpUrl } from './url-guard';
import { canonicalEmailIdentity, emailCandidateWhere, sameEmailIdentity, isPlusTagDomain } from './email-identity';
import { collectCandidates } from './candidate-scan'; // dec29-next68
import { maskedActorIdentity } from './whatsapp-otp-shared'; // dec31-next117

/**
 * Marketing server engine (parity §13): double opt-in, signed unsubscribe +
 * suppression, preset-segment campaigns with hard caps, and flow basics
 * (welcome / abandoned series / win-back / post-purchase thank-you).
 * No schema migration — see lib/marketing-core.ts header.
 */

type StoreLike = { id: string; name: string; slug: string; settings: string; apps?: string | null; status?: string };

export const confirmUrl = (slug: string | null, token: string) =>
  slug ? `${siteUrl()}/s/${slug}/confirm-subscription?t=${token}` : `${siteUrl()}/newsletter/confirm?t=${token}`;
export const unsubscribePageUrl = (slug: string | null, token: string) =>
  slug ? `${siteUrl()}/s/${slug}/unsubscribe?t=${token}` : `${siteUrl()}/newsletter/unsubscribe?t=${token}`;
export const unsubscribeApiUrl = (slug: string | null, token: string) =>
  slug ? `${siteUrl()}/api/s/${slug}/unsubscribe?t=${token}` : `${siteUrl()}/api/newsletter/unsubscribe?t=${token}`;

/** Footer + RFC 8058 one-click headers for every marketing mail. */
export function marketingFooter(storeName: string, slug: string | null, storeId: string, email: string) {
  const token = makeConsentToken('unsubscribe', storeId, email);
  const page = unsubscribePageUrl(slug, token);
  return {
    html: `<hr style="border:0;border-top:1px solid #e5e7eb;margin:28px 0 12px"><p style="color:#6b7280;font-size:12px;line-height:1.6">You are receiving this because you subscribed to ${escapeHtml(storeName)}. <a href="${page}" style="color:#6b7280">Unsubscribe</a></p>`,
    text: `\n\n—\nYou are receiving this because you subscribed to ${storeName}. Unsubscribe: ${page}`,
    headers: {
      'List-Unsubscribe': `<${unsubscribeApiUrl(slug, token)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

const norm = (e: string) => e.toLowerCase().trim().replace(/\.+$/,''); // trailing-dot domain = same mailbox (suppression/identity)
// dec29-next57: abuse/suppression identity is the canonical mailbox
// (a.b+tag@gmail.com == ab@gmail.com, lib/email-identity). Subscriber
// ROW identity stays the stored spelling; caps, suppression checks and
// confirm-mail guards merge alias spellings so they cannot reset a cap
// or resurrect an opt-out. Merging here only fails closed.
const canon = (e: string) => canonicalEmailIdentity(e);

/** Durable (DB-backed) subscribe abuse caps. The old in-memory IP30/email5
 *  counters reset per serverless instance and rotating IPs/emails had no
 *  ceiling at all: a botnet could mint confirm-mail bombs across victims.
 *  Layers, checked cheapest-first so one abuser cannot burn the global
 *  bucket alone: per email+list 5/h, per IP+list 30/h, per list 200/h,
 *  all lists 2000/h. No captcha provider is configured on this platform,
 *  so the honeypot field + these caps are the bot gate; a filled
 *  honeypot is a silent uniform no-op. Returns true when limited. */
export async function subscribeLimited(req: Request, scope: string, email: string, honeypot?: string): Promise<boolean> {
  if (honeypot && honeypot.trim()) return true;
  const { sharedRateLimited, requestIp } = await import('./auth-guard');
  const H = 3600_000;
  if (await sharedRateLimited(null, `subscribe:${scope}`, canon(email), 5, H)) return true; // alias rotations share the mailbox bucket
  if (await sharedRateLimited(null, `subscribe-ip:${scope}`, requestIp(req), 30, H)) return true;
  if (await sharedRateLimited(null, 'subscribe-scope', scope, 200, H)) return true;
  if (await sharedRateLimited(null, 'subscribe-global', 'all', 2000, H)) return true;
  return false;
}
/** Uniform subscribe response timing: already-subscribed / suppressed /
 *  rate-limited paths return in ms while a real confirm-mail attempt
 *  takes SMTP time — a status oracle despite identical bodies. Hold
 *  every valid-email response to a floor; mail work itself runs in
 *  after() so its variance never reaches the clock either. */
export async function subscribeTimingFloor(startedAt: number, floorMs = 600) {
  const wait = floorMs - (Date.now() - startedAt);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
}

/** Suppression: an unsubscribed row blocks marketing everywhere for that
 *  list. Unknown legacy status values fail closed (treated suppressed). */
export async function isSuppressed(storeId: string | null, email: string): Promise<boolean> {
  // No .catch: a failed suppression lookup must fail CLOSED (throw and
  // stop the send), never silently treat the address as mailable.
  // Candidate fetch + exact canonical compare: an unsubscribed row
  // stored under either spelling suppresses the mailbox (dashboard
  // flip writes no suppression-table row to catch the alias).
  // dec29-next68: paged — take:200 truncation read as not suppressed.
  const scan = await collectCandidates((skip, take) => prisma.subscriber.findMany({
    where: { storeId, OR: emailCandidateWhere(email) },
    select: { email: true, status: true }, orderBy: { id: 'asc' }, skip, take,
  }), (r: any) => sameEmailIdentity(r.email, email));
  if (scan.truncated) return true; // cannot prove mailable: suppressed
  const rows = scan.rows;
  if (rows.some((r: any) => !isSubscriberStatus(r.status) || r.status === 'unsubscribed')) return true;
  if (storeId) { // notifications-centre suppression list (bounce/complaint/manual too)
    const { suppressionFor } = await import('./notifications-center');
    if (await suppressionFor(storeId, email)) return true;
  }
  return false;
}
/** Bulk suppression set for a send: suppression-table rows UNION
 *  subscriber rows that are not subscribed — a dashboard status flip to
 *  unsubscribed (which writes no suppression row) must still stop a
 *  campaign already in flight.
 *  Recipient-scoped when `onlyEmails` is given (the campaign path): the
 *  old list-everything take:20000 silently truncated, so a suppressed
 *  recipient past the cap was mailed (fail-open). Unscoped calls page
 *  through ALL rows. Query errors throw — fail closed, never mail on a
 *  partial suppression list. */
export async function suppressedEmails(storeId: string, onlyEmails?: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  const chunks: (string[] | null)[] = [];
  if (onlyEmails) {
    const uniq = [...new Set(onlyEmails.map(canon).filter(e => e.includes('@')))];
    for (let i = 0; i < uniq.length; i += 500) chunks.push(uniq.slice(i, i + 500));
    if (!chunks.length) return out;
  } else chunks.push(null);
  for (const chunk of chunks) {
    // Exact in-list misses alias-stored rows (suppression recorded as
    // ab@gmail.com, recipient a.b+tag@gmail.com): also fetch rows on
    // the recipients' domains and canonical-filter below. Set values
    // are canonical; callers must check canon(recipient).
    const domains = chunk ? [...new Set(chunk.map(e => e.slice(e.lastIndexOf('@') + 1))
      .filter(isPlusTagDomain)
      .flatMap(d => d === 'gmail.com' ? [d, 'googlemail.com'] : [d]))] : [];
    const emailWhere = chunk ? { OR: [{ email: { in: chunk } },
      ...domains.map(d => ({ email: { endsWith: '@' + d, mode: 'insensitive' as const } }))] } : {};
    // Page unscoped reads by id cursor so no arbitrary cap truncates.
    let cursor: string | undefined;
    for (;;) {
      const rows: any[] = await (prisma as any).emailSuppression.findMany({
        where: { storeId, ...emailWhere }, select: { id: true, email: true },
        orderBy: { id: 'asc' }, take: 5000,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
      rows.forEach(r => { const c = canon(r.email); if (!chunk || chunk.includes(c)) out.add(c); });
      if (rows.length < 5000) break;
      cursor = rows[rows.length - 1].id;
    }
    cursor = undefined;
    for (;;) {
      const subs: any[] = await prisma.subscriber.findMany({
        where: { storeId, status: { not: 'subscribed' }, ...emailWhere },
        select: { id: true, email: true }, orderBy: { id: 'asc' }, take: 5000,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
      subs.forEach(r => { const c = canon(r.email); if (!chunk || chunk.includes(c)) out.add(c); });
      if (subs.length < 5000) break;
      cursor = subs[subs.length - 1].id;
    }
  }
  return out;
}
/** Latest recorded unsubscribe/suppression instant for freshness checks.
 *  Subscriber rows have no updatedAt, so applyUnsubscribe + dashboard
 *  suppression write an activity log; the suppression row's refreshed
 *  createdAt is the other source. 0 = no recorded instant (pre-existing
 *  suppression): only a token with a real issued-at can be fresh then. */
async function suppressionSince(storeId: string | null, email: string): Promise<number> {
  let since = 0;
  if (storeId) {
    // No .catch: a failed lookup read as "no suppression instant" let a
    // stale confirm token look fresh. Fail closed (throw -> 500/retry).
    const sup = await (prisma as any).emailSuppression.findUnique({
      where: { storeId_email: { storeId, email } }, select: { createdAt: true } });
    if (sup?.createdAt) since = Math.max(since, new Date(sup.createdAt).getTime() || 0);
  }
  const log = await prisma.activityLog.findFirst({
    where: { action: 'subscriber.unsubscribe', actor: email,
      ...(storeId ? { storeId } : { storeId: null }) },
    orderBy: { createdAt: 'desc' }, select: { createdAt: true },
  });
  if (log?.createdAt) since = Math.max(since, new Date(log.createdAt).getTime() || 0);
  return since;
}

// ---------- double opt-in ----------------------------------------------------
/** Create/refresh a PENDING subscriber and send only the confirmation
 *  mail. Already-subscribed (and not suppressed) is a no-op.
 *  SUPPRESSION RULE: requesting a re-subscribe NEVER clears suppression.
 *  An unsubscribed row stays unsubscribed (and a suppression row stays)
 *  until the recipient clicks a confirm token issued AFTER the
 *  unsubscribe — flipping to pending here would silently re-enable
 *  owner/store campaigns to someone who opted out and never confirmed.
 *  Confirm mail goes through the outbox (immediate attempt + retry);
 *  throws only when it cannot even be queued — caller must say so. */
export async function requestDoubleOptIn(opts: { store: StoreLike | null; email: string }) {
  const email = norm(opts.email);
  const storeId = opts.store?.id ?? null;
  // Alias spellings are one mailbox: subscribing a.b+tag@gmail.com
  // when ab@gmail.com is already subscribed/bounced/unsubscribed must
  // not mint a fresh pending row + confirm mail past that state.
  const candScan = await collectCandidates((skip, take) => prisma.subscriber.findMany({
    where: { storeId, OR: emailCandidateWhere(email) }, orderBy: { id: 'asc' }, skip, take,
  }), (r: any) => sameEmailIdentity(r.email, email));
  // Truncated: an existing unsubscribed/bounced row may be unseen —
  // answer pending, send nothing (same shape as unknown status below).
  if (candScan.truncated)
    return { alreadySubscribed: false as const, pending: true, dev: false };
  const candidates = candScan.rows;
  const existing = candidates.find((r: any) => norm(r.email) === email)
    || candidates.find((r: any) => r.status === 'subscribed')
    || candidates.find((r: any) => r.status === 'unsubscribed' || !isSubscriberStatus(r.status))
    || candidates[0] || null;
  // Unknown legacy status: fail closed, send nothing, uniform answer.
  if (existing && !isSubscriberStatus(existing.status))
    return { alreadySubscribed: false as const, pending: true, dev: false };
  let sup: { reason: string } | null = null;
  if (storeId) {
    // No .catch: fail closed — a DB error must not send confirm mail to
    // a bounced/complained address as if it were clean.
    const { suppressionFor } = await import('./notifications-center');
    sup = await suppressionFor(storeId, email); // canonical candidate fetch (next56)
    // Bounced/complained/unknown-reason addresses must not keep receiving
    // confirmation mail (re-subscribing hourly burns sender reputation).
    // Answer like a normal pending signup — no address-status oracle.
    if (sup && !CONFIRM_CLEARABLE_REASONS.includes(sup.reason as any))
      return { alreadySubscribed: false as const, pending: true, dev: false };
  }
  const suppressed = existing?.status === 'unsubscribed' || !!sup;
  if (existing?.status === 'subscribed' && !suppressed)
    return { alreadySubscribed: true as const, pending: false };
  if (!existing) {
    try { await prisma.subscriber.create({ data: { storeId, email, status: 'pending' } }); }
    catch { // concurrent subscribe won the unique race — re-read, never downgrade
      const row = await prisma.subscriber.findFirst({ where: { storeId, email } });
      if (row?.status === 'subscribed' && !suppressed)
        return { alreadySubscribed: true as const, pending: false };
      if (row && row.status !== 'unsubscribed' && isSubscriberStatus(row.status)
        && row.status !== 'subscribed')
        // CAS on the status just read: a concurrent unsubscribe landing
        // in between must not be flipped back to pending.
        await prisma.subscriber.updateMany({
          where: { id: row.id, status: row.status }, data: { status: 'pending' } });
    }
  } else if (existing.status === 'pending') {
    // Refresh pending only; unsubscribed/subscribed rows keep their status
    // (and therefore their suppression) until a fresh confirm lands.
    await prisma.subscriber.updateMany({
      where: { id: existing.id, status: 'pending' }, data: { status: 'pending' } });
  }
  const name = opts.store?.name || 'Storvia';
  const url = confirmUrl(opts.store?.slug ?? null, makeConsentToken('confirm', storeId || '', existing?.email || email));
  const subject = `Confirm your subscription to ${name}`;
  const html = `<div style="font-family:sans-serif;max-width:520px;margin:auto"><h2>Confirm your subscription</h2>
    <p>Tap the button to confirm you want emails from <b>${escapeHtml(name)}</b>. If you did not ask for this, ignore this email — you will not be subscribed.</p>
    <p style="margin:22px 0"><a href="${url}" style="background:#365314;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:700">Confirm subscription</a></p>
    <p style="color:#666;font-size:13px">This link expires in 48 hours.</p></div>`;
  const r: any = await sendMail(email, subject, html,
    `Confirm your subscription to ${name}: ${url}\nIf you did not ask for this, ignore this email. Link expires in 48 hours.`,
    { ...(opts.store ? { storeId: opts.store.id } : {}), queue: true, kind: 'newsletter_confirm',
      idempotencyKey: `newsletter-confirm:${storeId || 'platform'}:${canon(email)}:${createHash('sha256').update(url).digest('hex').slice(0, 24)}` });
  return { alreadySubscribed: false as const, pending: true, dev: !!r?.dev, queued: !!r?.queued && !r?.sent };
}

/** Confirm a subscription from a signed token, then welcome flow.
 *  Pending -> subscribed as before. Clearing a suppression (unsubscribed
 *  row and/or unsubscribe/manual suppression row) additionally requires
 *  a FRESH token: issued after the unsubscribe/suppression instant. A
 *  confirm link minted before the opt-out (or a pre-iat legacy token)
 *  can never resurrect the address. Bounce/complaint/unknown suppression
 *  is never cleared here. */
export async function confirmSubscription(token: string, expectedStoreId: string) {
  const t = verifyConsentToken(token, 'confirm');
  const invalid = { ok: false as const, error: 'This confirmation link is invalid or expired. Subscribe again to get a new one.' };
  if (!t || t.storeId !== (expectedStoreId || '')) return invalid;
  const storeId = t.storeId || null;
  const row = await prisma.subscriber.findFirst({ where: { storeId, email: t.email } });
  if (!row || !isSubscriberStatus(row.status)) return invalid;
  let sup: { reason: string } | null = null;
  // No .catch: fail closed — treating a failed suppression lookup as
  // "not suppressed" confirmed (and cleared) suppressed addresses.
  if (storeId) sup = await (prisma as any).emailSuppression.findUnique({
    where: { storeId_email: { storeId, email: t.email } }, select: { reason: true } });
  if (sup && !isSuppressionReason(sup.reason)) return invalid;
  const suppressed = row.status === 'unsubscribed' || !!sup;
  if (row.status === 'subscribed' && !suppressed) return { ok: true as const, already: true };
  if (suppressed) {
    if (sup && !CONFIRM_CLEARABLE_REASONS.includes(sup.reason as any)) return invalid;
    const since = await suppressionSince(storeId, t.email);
    if (!t.issuedAt || t.issuedAt <= since)
      return { ok: false as const, error: 'This address is unsubscribed. Subscribe again to re-join.' };
  } else if (row.status !== 'pending') return invalid;
  // Atomic confirm: CAS the subscriber from the exact status read, and
  // clear suppression only if it is still the pre-token row (createdAt
  // before the token was issued). A concurrent unsubscribe landing
  // between the checks above and this write must win — the old
  // unconditional update + swallowed deleteMany resurrected it.
  try {
    await prisma.$transaction(async (tx: any) => {
      const flipped = await tx.subscriber.updateMany({
        where: { id: row.id, status: row.status }, data: { status: 'subscribed' } });
      if (flipped.count !== 1) throw new Error('CONFIRM_RACE');
      if (suppressed) {
        // Re-check the opt-out instant inside the transaction: an
        // unsubscribe recorded after this token was issued blocks it.
        const log = await tx.activityLog.findFirst({
          where: { action: 'subscriber.unsubscribe', actor: t.email,
            ...(storeId ? { storeId } : { storeId: null }) },
          orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
        if (log?.createdAt && new Date(log.createdAt).getTime() >= t.issuedAt)
          throw new Error('CONFIRM_RACE');
        if (storeId && sup) {
          await tx.emailSuppression.deleteMany({
            where: { storeId, email: t.email,
              reason: { in: [...CONFIRM_CLEARABLE_REASONS] },
              createdAt: { lt: new Date(t.issuedAt) } } });
          const still = await tx.emailSuppression.findUnique({
            where: { storeId_email: { storeId, email: t.email } },
            select: { id: true } });
          if (still) throw new Error('CONFIRM_RACE'); // newer suppression: roll back
        }
      }
    });
  } catch (e: any) {
    if (e?.message === 'CONFIRM_RACE')
      return { ok: false as const, error: 'This address is unsubscribed. Subscribe again to re-join.' };
    throw e;
  }
  // Welcome flow (config-gated) + owner alert, only after real confirmation.
  if (storeId) {
    const store = await prisma.store.findUnique({ where: { id: storeId } });
    if (store) {
      const cfg = parseMarketingConfig(store.settings);
      if (cfg.welcome.enabled) {
        const { sendStoreTemplate } = await import('./email-templates');
        await sendStoreTemplate(store as any, 'newsletter_welcome', t.email, { customer_name: t.email }).catch(() => {});
      }
      const owner = await prisma.user.findUnique({ where: { id: store.ownerId }, select: { email: true } });
      const conn = await (prisma as any).storeEmailConnection.findUnique({ where: { storeId } }).catch(() => null);
      // Corrupt alerts / "false" re-enabled the owner alert (next48).
      let alerts: any = null;
      try { alerts = conn?.alerts ? JSON.parse(conn.alerts) : {}; } catch { alerts = null; }
      const alertOn = !!alerts && typeof alerts === 'object' && !Array.isArray(alerts)
        && (alerts.newSubscriber === undefined || alerts.newSubscriber === true
          || alerts.newSubscriber === 'true' || alerts.newSubscriber === 1);
      if (owner && alertOn) {
        const { sendStoreTemplate } = await import('./email-templates');
        await sendStoreTemplate(store as any, 'newsletter_alert', owner.email, { customer_name: t.email }).catch(() => {});
      }
    }
  } else {
    await sendMail(t.email, 'You are subscribed to Storvia',
      `<div style="font-family:sans-serif;max-width:520px;margin:auto"><h2>Welcome to Storvia</h2><p>Thanks for subscribing. You will hear about new features and seller tips.</p></div>`,
      'Welcome to Storvia. Thanks for subscribing.',
      { queue: true, kind: 'newsletter_welcome', idempotencyKey: `newsletter-welcome:platform:${t.email}` }).catch(() => {});
  }
  return { ok: true as const, already: false };
}

/** Apply an unsubscribe from a signed token only. There is deliberately
 *  no bare-email path anywhere in the stack: anyone could unsubscribe
 *  anyone. Platform unsubscribes create a suppression row so owner
 *  campaigns to user audiences honour them too. */
export async function applyUnsubscribe(opts: { storeId: string | null; token: string }) {
  const t = verifyConsentToken(opts.token || '', 'unsubscribe');
  if (!t || t.storeId !== (opts.storeId || '')) return { ok: false as const };
  const email = t.email;
  // ONE transaction: opt-out instant + subscriber flip + suppression row
  // commit together or not at all. Sequential writes could leave the
  // instant recorded but the suppression missing (or vice versa) when a
  // later step failed. The instant matters: a confirm token minted
  // before the opt-out must never clear this suppression.
  const { addSuppression } = await import('./notifications-center');
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await prisma.$transaction(async (tx: any) => {
        await tx.activityLog.create({ data: {
          actor: email, action: 'subscriber.unsubscribe',
          detail: opts.storeId || 'platform', storeId: opts.storeId } });
        const existing = await tx.subscriber.findFirst(
          { where: { storeId: opts.storeId, email } });
        if (existing) await tx.subscriber.update(
          { where: { id: existing.id }, data: { status: 'unsubscribed' } });
        else await tx.subscriber.create(
          { data: { storeId: opts.storeId, email, status: 'unsubscribed' } });
        if (opts.storeId)
          await addSuppression(opts.storeId, email, 'unsubscribe', 'one-click', tx);
      });
      return { ok: true as const, email };
    } catch (e: any) {
      // Concurrent unsubscribe/subscribe won a unique race: re-run, the
      // row now exists and the flip completes. Anything else throws so
      // the route 500s and the recipient/mail client retries — never a
      // fake {ok:true} for an unrecorded opt-out.
      if (e?.code !== 'P2002' || attempt === 2) throw e;
    }
  }
  throw new Error('Unsubscribe could not be recorded.');
}

// ---------- segments ---------------------------------------------------------
/** Page through every row by id cursor — a take:N cap silently dropped
 *  subscribers/customers/orders past N, misclassifying segments and
 *  partial-sending campaigns with no error. */
async function pageAll<T extends { id: string }>(
  find: (cursor: string | undefined) => Promise<T[]>, pageSize = 5000,
): Promise<T[]> {
  const out: T[] = []; let cursor: string | undefined;
  for (;;) {
    const batch = await find(cursor);
    out.push(...batch);
    if (batch.length < pageSize) return out;
    cursor = batch[batch.length - 1].id;
  }
}
const cursorArgs = (cursor?: string): any =>
  cursor ? { cursor: { id: cursor }, skip: 1 } : {};

/** Stream rows page by page without retaining them: memory stays
 *  bounded no matter how large the store's lists grow. */
async function pageEach<T extends { id: string }>(
  find: (cursor: string | undefined) => Promise<T[]>,
  fn: (batch: T[]) => void | Promise<void>, pageSize = 5000,
): Promise<void> {
  let cursor: string | undefined;
  for (;;) {
    const batch = await find(cursor);
    await fn(batch);
    if (batch.length < pageSize) return;
    cursor = batch[batch.length - 1].id;
  }
}

/** Customer facts, optionally scoped to a set of emails. Scoped calls
 *  filter IN THE DATABASE (case-insensitive, chunked in-lists, incl.
 *  imported mixed-case rows): the old full scan retained little but
 *  re-read every customer/order of the store for EACH 5000-subscriber
 *  chunk, so segmentCounts on a big store was quadratic DB load.
 *  Unscoped calls still page without retaining rows. */
export async function customerFacts(
  storeId: string, onlyEmails?: Set<string>,
): Promise<CustomerFacts[]> {
  const map = new Map<string, CustomerFacts>();
  const want = (e: string) => !onlyEmails || onlyEmails.has(e);
  // [null] = unscoped; otherwise 1000-email in-list chunks.
  const scopes: (string[] | null)[] = [];
  if (!onlyEmails) scopes.push(null);
  else {
    const all = [...onlyEmails];
    for (let i = 0; i < all.length; i += 1000) scopes.push(all.slice(i, i + 1000));
    if (!scopes.length) return [];
  }
  for (const scope of scopes) {
    const emailWhere: any = scope ? { email: { in: scope, mode: 'insensitive' } } : {};
    await pageEach(c => prisma.customer.findMany({ where: { storeId, ...emailWhere },
      select: { id: true, email: true, status: true } as any,
      orderBy: { id: 'asc' }, take: 5000, ...cursorArgs(c) }),
    batch => {
      for (const c of batch as any[]) {
        const e = norm(c.email);
        if (want(e)) map.set(e, { email: e, paidOrders: 0, totalSpent: 0,
          lastOrderAt: null, blocked: c.status === 'blocked' });
      }
    });
    await pageEach(c => prisma.order.findMany({
      // Draft/failed/awaiting-payment orders are not buyers: counting them
      // put fake/abandoned COD into repeat/VIP campaign audiences.
      where: { storeId, ...emailWhere, status: { notIn: [...PAID_EXCLUDED, 'draft', 'failed'] },
        paymentStatus: { notIn: ['awaiting_payment', 'failed', 'expired'] } } as any,
      select: { id: true, email: true, total: true, createdAt: true },
      orderBy: { id: 'asc' }, take: 5000, ...cursorArgs(c),
    }), batch => {
      for (const o of batch) {
        const e = norm(o.email);
        if (!want(e)) continue;
        const f = map.get(e) || { email: e, paidOrders: 0, totalSpent: 0, lastOrderAt: null };
        f.paidOrders++; f.totalSpent += Number(o.total) || 0;
        if (!f.lastOrderAt || new Date(o.createdAt) > new Date(f.lastOrderAt)) f.lastOrderAt = o.createdAt;
        map.set(e, f);
      }
    });
  }
  return [...map.values()];
}

/** Confirmed subscribers in bounded chunks (deduped within the chunk;
 *  the unique storeId+email index makes cross-chunk dupes impossible
 *  for store lists). */
async function subscriberChunks(
  storeId: string, fn: (emails: string[]) => Promise<void>,
): Promise<void> {
  await pageEach(c => prisma.subscriber.findMany({
    where: { storeId, status: 'subscribed' }, select: { id: true, email: true },
    orderBy: { id: 'asc' }, take: 5000, ...cursorArgs(c),
  }), async batch => {
    const emails = [...new Set(batch.map(x => norm(x.email)).filter(e => e.includes('@')))];
    if (emails.length) await fn(emails);
  });
}

export class SegmentTooLargeError extends Error {
  constructor(public cap: number) {
    super(`Audience has more than ${cap} recipients — over the ${cap} per-campaign cap. Choose a smaller segment instead of sending a partial blast.`);
    this.name = 'SegmentTooLargeError';
  }
}

/** Segment recipients with suppression applied and memory bounded:
 *  subscribers are processed in chunks, facts are scoped to the chunk,
 *  and resolution stops as soon as cap+1 unsuppressed recipients are
 *  known (SegmentTooLargeError) instead of loading the whole audience
 *  and cap-checking afterwards. */
export async function resolveSegmentAudience(
  storeId: string, seg: SegmentId, cap: number = STORE_CAMPAIGN_MAX_RECIPIENTS,
): Promise<{ recipients: string[]; suppressedCount: number }> {
  if (!isSegmentId(seg)) throw new Error('Unknown segment.');
  const recipients: string[] = [];
  const seenMailbox = new Set<string>(); // alias rows = one mailbox, one mail
  let suppressedCount = 0;
  await subscriberChunks(storeId, async emails => {
    const facts = await customerFacts(storeId, new Set(emails));
    const matched = segmentRecipients(seg, emails, facts);
    if (!matched.length) return;
    const suppressed = await suppressedEmails(storeId, matched);
    for (const e of matched) {
      if (suppressed.has(canon(e))) { suppressedCount++; continue; }
      if (seenMailbox.has(canon(e))) continue;
      seenMailbox.add(canon(e));
      recipients.push(e);
      if (recipients.length > cap) throw new SegmentTooLargeError(cap);
    }
  });
  return { recipients, suppressedCount };
}

export async function resolveSegmentRecipients(storeId: string, seg: SegmentId): Promise<string[]> {
  // Back-compat wrapper: suppression-filtered, cap-bounded retention.
  const { recipients } = await resolveSegmentAudience(storeId, seg);
  return recipients;
}

export async function segmentCounts(storeId: string): Promise<Record<SegmentId, number>> {
  const out = {} as Record<SegmentId, number>;
  for (const s of SEGMENTS) out[s.id] = 0;
  await subscriberChunks(storeId, async emails => {
    const facts = await customerFacts(storeId, new Set(emails));
    for (const s of SEGMENTS) out[s.id] += segmentRecipients(s.id, emails, facts).length;
  });
  return out;
}

// ---------- store campaigns (caps, footer, per-recipient errors) ------------
export interface CampaignInput {
  subject: string; preheader?: string; body: string; html?: string;
  ctaLabel?: string; ctaUrl?: string; segment: SegmentId; mode?: 'send' | 'test';
}
const startOfUtcDay = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d; };

export async function campaignsSentToday(slug: string, storeId?: string): Promise<number> {
  // No .catch(() => 0): a failed count read as "0 sent today" and the
  // daily cap silently opened. Fail closed.
  // Claim rows and final send logs describe the same campaigns (legacy
  // sends have only the final log): budget used is the max, not the sum.
  const [claims, finals] = await Promise.all([
    // Count by storeId when known: detail is slug-keyed, so renaming
    // the slug reset the daily cap. Legacy rows without storeId still
    // count via the slug detail (max of both, never sum).
    prisma.activityLog.count({ where: { action: 'store.campaign.claim',
      ...(storeId ? { OR: [{ storeId }, { detail: { startsWith: `${slug} ` } }] }
        : { detail: { startsWith: `${slug} ` } }), createdAt: { gte: startOfUtcDay() } } }),
    prisma.activityLog.count({ where: { action: 'store.campaign',
      ...(storeId ? { OR: [{ storeId }, { detail: { startsWith: `${slug} ` } }] }
        : { detail: { startsWith: `${slug} ` } }), createdAt: { gte: startOfUtcDay() } } }),
  ]);
  return Math.max(claims, finals);
}

/** Atomically claim one slot of a store's daily campaign/test budget:
 *  count + claim-log write inside an advisory-lock transaction, BEFORE
 *  any mail goes out. The old count -> send -> log sequence let parallel
 *  sends/tests all pass the count, and a crash before the final log
 *  erased the send from the budget entirely. Throws on DB failure. */
async function claimStoreCampaignSlot(
  store: StoreLike, actorEmail: string, kind: 'send' | 'test',
): Promise<boolean> {
  const limit = kind === 'test' ? 5 : STORE_CAMPAIGN_MAX_PER_DAY;
  const actions = kind === 'test'
    ? ['store.campaign.test'] : ['store.campaign', 'store.campaign.claim'];
  return prisma.$transaction(async (tx: any) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`store-campaign-cap:${store.id}:${kind}`}))`;
    const counts = await Promise.all(actions.map((action: string) =>
      tx.activityLog.count({ where: { action,
        OR: [{ storeId: store.id }, { detail: { startsWith: `${store.slug} ` } }],
        createdAt: { gte: startOfUtcDay() } } })));
    const used = Math.max(...counts);
    if (used >= limit) return false;
    await tx.activityLog.create({ data: {
      actor: maskedActorIdentity(actorEmail), // dec31-next117: no reserved-address phone leak
      action: kind === 'test' ? 'store.campaign.test' : 'store.campaign.claim',
      detail: `${store.slug} claimed`, storeId: store.id } });
    return true;
  });
}

export async function sendStoreCampaign(store: StoreLike, actorEmail: string, input: CampaignInput) {
  // Central gate (defense in depth behind the route's writable check):
  // re-read status so a store suspended after the route check — or a
  // caller that forgot the gate — cannot send or test marketing mail.
  const fresh = await prisma.store.findUnique({ where: { id: store.id }, select: { status: true } });
  if (!fresh || fresh.status !== 'active')
    return { ok: false as const, status: 403, error: 'This store is suspended. Contact support.' };
  if (!isSegmentId(input.segment))
    return { ok: false as const, status: 400, error: 'Unknown segment.' };
  // Templates ship subjects like 'Sale at {{store}}' — fill before sending.
  const subject = input.subject.trim().slice(0, 200)
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, k) =>
      // dec30-next78: {{constructor}} put function text in the subject.
      (Object.prototype.hasOwnProperty.call({ store: 1, name: 1, subject: 1 }, k.toLowerCase())
        ? ({ store: store.name, name: '', subject: '' } as Record<string, string>)[k.toLowerCase()] : ''))
    .replace(/\s+/g, ' ').trim();
  if (!subject || (!input.body?.trim() && !input.html?.trim())) return { ok: false as const, status: 400, error: 'Subject and message (or HTML design) are required.' };
  const safeUrl = safePublicHttpUrl(input.ctaUrl || ''); // no loopback/userinfo CTA in customer mail
  const render = (email: string) => {
    const foot = marketingFooter(store.name, store.slug, store.id, email);
    const paras = escapeHtml(input.body).split(/\n{2,}/).map(p =>
      `<p style="margin:0 0 16px;line-height:1.65">${p.replace(/\n/g, '<br>')}</p>`).join('');
    const cta = input.ctaLabel && safeUrl
      ? `<p style="margin:22px 0"><a href="${escapeHtml(safeUrl)}" style="background:#365314;color:#fff;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:700">${escapeHtml(input.ctaLabel)}</a></p>` : '';
    const pre = input.preheader ? `<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(input.preheader)}</span>` : '';
    if (input.html?.trim()) {
      const designed = fillEmailVars(sanitizeEmailHtml(input.html),
        { name: '', store: store.name, subject, store_url: `${siteUrl()}/s/${store.slug}`, unsubscribe_url: unsubscribePageUrl(store.slug, makeConsentToken('unsubscribe', store.id, email)) });
      return { html: `${pre}${designed}${foot.html}`,
        text: `${htmlToText(designed)}${foot.text}`, headers: foot.headers };
    }
    return {
      html: `<div style="font-family:sans-serif;max-width:600px;margin:auto;padding:24px">${pre}${paras}${cta}${foot.html}</div>`,
      text: `${input.body}${input.ctaLabel && safeUrl ? `\n\n${input.ctaLabel}: ${safeUrl}` : ''}${foot.text}`,
      headers: foot.headers,
    };
  };

  if (input.mode === 'test') {
    if (!(await claimStoreCampaignSlot(store, actorEmail, 'test')))
      return { ok: false as const, status: 429, error: 'Test limit reached (5 per day).' };
    const m = render(actorEmail);
    try {
      const r: any = await sendMail(actorEmail, `[Test] ${subject}`, m.html, m.text, { storeId: store.id, headers: m.headers });
      return { ok: true as const, test: true, sent: r?.dev ? 0 : 1, dev: !!r?.dev, recipients: 1 };
    } catch (e: any) { return { ok: false as const, status: 502, error: `Test email failed: ${String(e?.message || e).slice(0, 200)}` }; }
  }

  // --- send lock + idempotency -------------------------------------------
  // Lock: one campaign send per store at a time (double-click / two tabs /
  // retry after a timeout must not blast everyone twice). The lock row
  // heartbeats during the loop; a stale lock (process died) can be taken
  // over after 3 minutes. Idempotency: the same content+segment on the
  // same UTC day is the same campaign — recipients already logged as sent
  // for it are skipped, so a takeover/retry only mails the remainder.
  const lockKey = `store.campaign.lock:${store.id}`;
  const lockId = randomUUID();
  const lockValue = () => JSON.stringify({ id: lockId, at: new Date().toISOString() });
  let lockRaw = lockValue();
  const existingLock = await prisma.platformSetting.findUnique({ where: { key: lockKey } }); // DB error throws, not fake 'already sending'
  if (!existingLock) {
    try { await prisma.platformSetting.create({ data: { key: lockKey, value: lockRaw } }); }
    catch { return { ok: false as const, status: 409, error: 'A campaign is already sending for this store. Wait for it to finish.' }; }
  } else {
    let at = 0; try { at = new Date(JSON.parse(existingLock.value).at).getTime() || 0; } catch {}
    if (Date.now() - at < 3 * 60_000)
      return { ok: false as const, status: 409, error: 'A campaign is already sending for this store. Wait for it to finish.' };
    const taken = await prisma.platformSetting.updateMany({
      where: { key: lockKey, value: existingLock.value }, data: { value: lockRaw } });
    if (taken.count !== 1)
      return { ok: false as const, status: 409, error: 'A campaign is already sending for this store. Wait for it to finish.' };
  }
  const heartbeat = async () => {
    const next = lockValue();
    const r = await prisma.platformSetting.updateMany({
      where: { key: lockKey, value: lockRaw }, data: { value: next } }).catch(() => ({ count: 0 }));
    if (r.count === 1) lockRaw = next;
    return r.count === 1;
  };
  try {
    // Caps are checked inside the lock so concurrent sends cannot both pass.
    let recipients: string[]; let suppressedCount = 0;
    try {
      const resolved = await resolveSegmentAudience(store.id, input.segment);
      recipients = resolved.recipients; suppressedCount = resolved.suppressedCount;
    } catch (e) {
      if (e instanceof SegmentTooLargeError)
        return { ok: false as const, status: 413, error: e.message };
      throw e;
    }
    let suppressed = await suppressedEmails(store.id, recipients);
    const day = new Date().toISOString().slice(0, 10);
    // Hash covers EVERYTHING that changes the mail — segment (audience),
    // preheader and CTA included. Omitting CTA/preheader treated a
    // changed campaign as the same one and skipped everyone as
    // already-sent while reporting success.
    const campaignKey = 'marketing_campaign:' + createHash('sha256')
      .update([store.id, day, input.segment, subject, input.preheader || '',
        input.body || '', input.html || '', input.ctaLabel || '', safeUrl].join('\n'))
      .digest('hex').slice(0, 24);
    const alreadySent = new Set(((await (prisma as any).emailLog.findMany({
      where: { storeId: store.id, templateKey: campaignKey, status: { in: ['sent', 'queued'] } },
      select: { toEmail: true }, take: 5000 })) as any[])
      .map((r: any) => canon(r.toEmail)));
    const pending = recipients.filter(e => !alreadySent.has(canon(e)));
    // Pure re-click of a finished campaign: report, don't consume a daily
    // slot or log a second campaign.
    if (recipients.length && !pending.length)
      return { ok: true as const, sent: 0, failed: 0, dev: 0, suppressed: suppressedCount,
        alreadySent: recipients.length, recipients: recipients.length, segment: input.segment, lastError: '' };
    const cap = campaignCapCheck(recipients.length, STORE_CAMPAIGN_MAX_RECIPIENTS,
      0, STORE_CAMPAIGN_MAX_PER_DAY);
    if (!cap.ok) return { ok: false as const, status: 413, error: cap.error! };
    // Daily budget claimed atomically before the first mail (see
    // claimStoreCampaignSlot); the send lock alone did not stop a
    // crash-and-retry from re-spending the same slot.
    if (!(await claimStoreCampaignSlot(store, actorEmail, 'send')))
      return { ok: false as const, status: 429,
        error: `Campaign limit reached (${STORE_CAMPAIGN_MAX_PER_DAY} per day). Try tomorrow.` };

    const { logEmail } = await import('./store-mail');
    let sent = 0, queued = 0, failed = 0, dev = 0, skippedAlready = 0, skippedSuppressed = 0, sinceBeat = 0, processed = 0, seen = 0, lastBeatAt = Date.now();
    let lastError = ''; let lockLost = false; let suspendedMidSend = false;
    for (const to of recipients) {
      if (alreadySent.has(canon(to))) { skippedAlready++; continue; }
      // Refresh on SEEN, not attempted: suppressed skips never advanced
      // `processed`, so the old check either never refreshed (stale
      // suppression set for the rest of the blast) or, once processed
      // hit a multiple of 100, refreshed on every suppressed recipient.
      // Same cadence re-checks suspension: a store suspended mid-blast
      // (up to 1000 recipients) must stop mailing, not finish the list
      // on the strength of the pre-send check alone.
      if (seen > 0 && seen % 100 === 0) {
        suppressed = await suppressedEmails(store.id, recipients);
        const freshNow = await prisma.store.findUnique(
          { where: { id: store.id }, select: { status: true } }).catch(() => null);
        if (!freshNow || freshNow.status !== 'active') { suspendedMidSend = true; break; }
      }
      seen++;
      if (suppressed.has(canon(to))) { skippedSuppressed++; continue; }
      const m = render(to);
      try {
        const r: any = await sendMail(to, subject, m.html, m.text,
          { storeId: store.id, headers: m.headers, queue: true, kind: 'newsletter',
            idempotencyKey: `${campaignKey}:${canon(to)}` });
        if (r?.dev) { dev++; failed++; await logEmail(store.id, campaignKey, to, subject, 'dev'); }
        else if (r?.sent) { sent++; await logEmail(store.id, campaignKey, to, subject, 'sent'); }
        else if (r?.queued) { queued++; await logEmail(store.id, campaignKey, to, subject, 'queued', 'Queued in email outbox for retry'); }
        else { failed++; await logEmail(store.id, campaignKey, to, subject, 'failed', 'Not sent and not queued'); }
      } catch (e: any) {
        failed++; lastError = String(e?.message || e).slice(0, 300);
        await logEmail(store.id, campaignKey, to, subject, 'failed', lastError);
      }
      processed++;
      if (++sinceBeat >= 25 || Date.now() - lastBeatAt > 60_000) {
        sinceBeat = 0; lastBeatAt = Date.now();
        if (!(await heartbeat())) { lockLost = true; break; }
      }
    }
    await logActivity(actorEmail, 'store.campaign',
      `${store.slug} segment=${input.segment} sent=${sent} queued=${queued} failed=${failed} suppressed=${suppressedCount + skippedSuppressed} alreadySent=${skippedAlready} recipients=${recipients.length}`,
      { storeId: store.id });
    if (suspendedMidSend) return { ok: false as const, status: 403,
      error: 'This store was suspended while sending, so the campaign stopped part-way. Already-mailed recipients are skipped if it is sent again after reinstatement.',
      sent, queued, failed, dev, suppressed: suppressedCount + skippedSuppressed,
      alreadySent: skippedAlready, recipients: recipients.length, segment: input.segment, lastError };
    if (lockLost) return { ok: false as const, status: 409,
      error: 'Another send took over this campaign; this run stopped part-way. Already-mailed recipients are skipped on retry.',
      sent, queued, failed, dev, suppressed: suppressedCount + skippedSuppressed,
      alreadySent: skippedAlready, recipients: recipients.length, segment: input.segment, lastError };
    return { ok: true as const, sent, queued, failed, dev, suppressed: suppressedCount + skippedSuppressed,
      alreadySent: skippedAlready, recipients: recipients.length, segment: input.segment, lastError };
  } finally {
    await prisma.platformSetting.deleteMany({ where: { key: lockKey, value: lockRaw } }).catch(() => {});
  }
}

// ---------- flows -------------------------------------------------------------
async function recentlyEmailed(storeId: string, email: string, hours = 20): Promise<boolean> {
  const row = await (prisma as any).emailLog.findFirst({
    where: { storeId, toEmail: norm(email), templateKey: { startsWith: 'marketing_' }, status: { in: ['sent', 'queued'] }, createdAt: { gt: new Date(Date.now() - hours * 3600_000) } },
    select: { id: true },
  }); // no catch: a failed dedupe read must not re-mail (fail closed)
  return !!row;
}

async function sendFlowMail(store: StoreLike, key: string, to: string, subject: string, body: string) {
  const foot = marketingFooter(store.name, store.slug, store.id, to);
  const paras = escapeHtml(body).split(/\n{2,}/).map(p =>
    `<p style="margin:0 0 16px;line-height:1.65">${p.replace(/\n/g, '<br>')}</p>`).join('');
  const { logEmail } = await import('./store-mail');
  try {
    const r: any = await sendMail(to, subject,
      `<div style="font-family:sans-serif;max-width:600px;margin:auto;padding:24px">${paras}${foot.html}</div>`,
      `${body}${foot.text}`, { storeId: store.id, headers: foot.headers, queue: true,
        kind: key, idempotencyKey: `flow:${store.id}:${key}:${norm(to)}:${new Date().toISOString().slice(0, 10)}` });
    const status = r?.dev ? 'dev' : r?.sent ? 'sent' : r?.queued ? 'queued' : 'failed';
    await logEmail(store.id, key, norm(to), subject, status,
      status === 'queued' ? 'Queued in email outbox for retry' : '');
    return status;
  } catch (e: any) {
    await logEmail(store.id, key, norm(to), subject, 'failed', String(e?.message || e).slice(0, 300));
    return 'failed';
  }
}

export interface FlowRunResult { stores: number; abandoned: number; winback: number; postPurchase: number; queued: number; skipped: number; failed: number; deadlineExceeded: boolean; remainingStores: number }

/** One sweep of every enabled flow. Idempotent: EmailLog dedupe keys make a
 *  re-run (cron retry, manual run) send nothing twice. Frequency cap: at most
 *  one marketing email per recipient per 20h across flows + campaigns. */
export async function runMarketingFlows(opts: { storeId?: string; deadlineMs?: number } = {}): Promise<FlowRunResult> {
  const out: FlowRunResult = { stores: 0, abandoned: 0, winback: 0, postPurchase: 0, queued: 0, skipped: 0, failed: 0, deadlineExceeded: false, remainingStores: 0 };
  // batch64: every-store sequential sweep had no bound (platform kill
  // mid-run, no record, head stores re-run). Per-store deadline check;
  // idempotent dedupe makes the next run safe.
  const deadline = Date.now() + Math.min(300_000, Math.max(1_000, opts.deadlineMs ?? 50_000));
  // Default-deny: only explicitly active stores run marketing flows,
  // and every store is visited (paged), not just the first 200.
  const stores: any[] = await pageAll((c: any) => prisma.store.findMany({
    where: { status: 'active', ...(opts.storeId ? { id: opts.storeId } : {}) },
    orderBy: { id: 'asc' }, take: 200, ...cursorArgs(c),
  }) as any, 200);
  const now = Date.now();
  for (let si = 0; si < stores.length; si++) { const store = stores[si];
    if (Date.now() > deadline) { out.deadlineExceeded = true; out.remainingStores = stores.length - si;
      console.error('[marketing] deadline exceeded:', out.remainingStores, 'store(s) not reached'); break; }
    out.stores++;
    const cfg: MarketingConfig = parseMarketingConfig(store.settings);
    try {
      // --- abandoned series: step1 at delay, step2 +24h, step3 +72h ---
      if (cfg.abandoned.enabled && hasApp(store, 'abandoned')) {
        const { sendRecoveryEmail } = await import('./abandoned-cart');
        // Keyset-scan past finished/waiting/suppressed carts (they stay
        // unrecovered forever): oldest-50-only starved every newer cart.
        // Bounded: at most 50 sends attempted, 500 rows scanned.
        let attempted = 0, scanned = 0;
        let cursor: { updatedAt: Date; id: string } | null = null;
        const dueBefore = new Date(now - cfg.abandoned.delayHours * 3600_000);
        while (attempted < 50 && scanned < 500) {
        const carts: any[] = await prisma.abandonedCart.findMany({
          where: { storeId: store.id, recovered: false, updatedAt: { lt: dueBefore },
            ...(cursor ? { OR: [{ updatedAt: { gt: cursor.updatedAt, lt: dueBefore } },
              { updatedAt: cursor.updatedAt, id: { gt: cursor.id } }] } : {}) },
          orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], take: Math.min(50, 500 - scanned),
        });
        if (!carts.length) break;
        for (const cart of carts) {
          scanned++;
          cursor = { updatedAt: cart.updatedAt, id: cart.id };
          if (attempted >= 50) break;
          const logs = await (prisma as any).emailLog.findMany({
            where: { storeId: store.id, templateKey: { startsWith: `marketing_abandoned:${cart.id}:` }, status: { in: ['sent', 'queued'] } },
            orderBy: { createdAt: 'asc' }, select: { createdAt: true },
          }); // no catch: unknown step count must not re-send a step
          // Legacy/manual sends set emailedAt without a log: count as step 1.
          const stepsDone = logs.length || (cart.emailedAt ? 1 : 0);
          if (stepsDone >= 3) { out.skipped++; continue; }
          const lastAt = logs.length ? new Date(logs[logs.length - 1].createdAt).getTime()
            : cart.emailedAt ? new Date(cart.emailedAt).getTime() : 0;
          const waitH = stepsDone === 0 ? 0 : stepsDone === 1 ? 24 : 72;
          if (lastAt && now - lastAt < waitH * 3600_000) { out.skipped++; continue; }
          if (await isSuppressed(store.id, cart.email)) { out.skipped++; continue; }
          if (stepsDone > 0 && await recentlyEmailed(store.id, cart.email)) { out.skipped++; continue; }
          attempted++;
          const r = await sendRecoveryEmail(cart.id, store.id, { force: true, step: stepsDone + 1 });
          if (r.ok && !r.dev) out.abandoned++; else if (r.ok) out.skipped++; else out.failed++;
        }
        if (carts.length < 50) break;
        }
      }
      // --- win-back + post-purchase need confirmed subscribers only ---
      // Memory-bounded: subscribers are chunked (never one giant set),
      // win-back facts are scoped to the chunk, post-purchase checks
      // the (<=50) order emails directly.
      if (cfg.winback.enabled) {
        const cutoff = now - cfg.winback.delayHours * 3600_000;
        let batch = 0;
        await subscriberChunks(store.id, async emails => {
          if (batch >= 50) return;
          const suppressed = await suppressedEmails(store.id, emails);
          const subs = new Set(emails.filter(e => !suppressed.has(canon(e))));
          if (!subs.size) return;
          const facts = await customerFacts(store.id, subs);
          for (const f of facts) {
            if (batch >= 50) break;
            if (!subs.has(f.email) || f.paidOrders < 1 || !f.lastOrderAt) continue;
            if (new Date(f.lastOrderAt).getTime() > cutoff) continue;
            const recent = await (prisma as any).emailLog.findFirst({
              where: { storeId: store.id, toEmail: f.email, templateKey: 'marketing_winback', status: { in: ['sent', 'queued'] }, createdAt: { gt: new Date(now - 90 * 86400_000) } },
              select: { id: true },
            }); // fail closed
            if (recent || await recentlyEmailed(store.id, f.email)) { out.skipped++; continue; }
            const vars = { store_name: store.name, customer_name: f.email };
            const r = await sendFlowMail(store, 'marketing_winback', f.email,
              fillVars(cfg.winback.subject, vars), fillVars(cfg.winback.body, vars));
            batch++; if (r === 'sent') out.winback++; else if (r === 'queued') out.queued++; else if (r === 'failed') out.failed++; else out.skipped++;
          }
        });
      }
      if (cfg.postPurchase.enabled) {
        const dueBefore = new Date(now - cfg.postPurchase.delayHours * 3600_000);
        const dueAfter = new Date(now - cfg.postPurchase.delayHours * 3600_000 - 7 * 86400_000);
        const orders = await prisma.order.findMany({
          where: { storeId: store.id, status: { notIn: PAID_EXCLUDED }, createdAt: { lte: dueBefore, gte: dueAfter } },
          select: { number: true, email: true, name: true }, take: 50, orderBy: { createdAt: 'asc' },
        });
        for (const o of orders) {
          const email = norm(o.email);
          const sub = await prisma.subscriber.findFirst({
            where: { storeId: store.id, email, status: 'subscribed' }, select: { id: true } });
          if (!sub || await isSuppressed(store.id, email)) { out.skipped++; continue; }
          const key = `marketing_thankyou:${o.number}`;
          const done = await (prisma as any).emailLog.findFirst({
            where: { storeId: store.id, templateKey: key, status: { in: ['sent', 'queued'] } }, select: { id: true },
          }); // fail closed: unknown dedupe must not re-mail
          if (done || await recentlyEmailed(store.id, email)) { out.skipped++; continue; }
          const vars = { store_name: store.name, customer_name: o.name || email, order_number: o.number };
          const r = await sendFlowMail(store, key, email,
            fillVars(cfg.postPurchase.subject, vars), fillVars(cfg.postPurchase.body, vars));
          if (r === 'sent') out.postPurchase++; else if (r === 'queued') out.queued++; else if (r === 'failed') out.failed++; else out.skipped++;
        }
      }
    } catch { out.failed++; }
  }
  return out;
}
