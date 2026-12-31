import { randomUUID } from 'node:crypto';
import { prisma } from './prisma';
import { sendMail, mailReady } from './mailer';
import { escapeHtml } from './utils';
import { logActivity } from './auth';
import { maskActivityDetailForStorage } from './activity'; // dec30-next98: claim detail carries free-text subject
import { OWNER_CAMPAIGN_MAX_RECIPIENTS, OWNER_CAMPAIGN_MAX_PER_DAY } from './tenant';
import { makeConsentToken } from './marketing-core';
import { siteUrl } from './site-url';
import { sanitizeEmailHtml, htmlToText, fillEmailVars } from './email-html';
import { safePublicHttpUrl } from './url-guard';
import { canonicalEmailIdentity, isPlusTagDomain } from './email-identity';
import { maskedActorIdentity } from './whatsapp-otp-shared'; // dec31-next118: reserved phone-only actor masked

/**
 * Owner newsletter campaigns (Agent 12).
 * Campaigns are persisted as JSON in PlatformSetting so no schema migration
 * is required and parallel feature work cannot break the build. Each record
 * is a real DB-backed campaign: draft -> scheduled/sending -> sent/failed,
 * with honest recipient/sent/failed counts from actual sendMail results.
 */
export type Audience = 'platform' | 'users' | 'storeOwners' | 'freePlan' | 'paidPlan' | 'all';
export type CampaignStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed';
export interface Campaign {
  id: string; name: string; subject: string; preheader: string; body: string;
  ctaLabel: string; ctaUrl: string; html?: string; audience: Audience; status: CampaignStatus;
  scheduledAt: string | null; sentAt: string | null; createdAt: string; updatedAt: string;
  recipients: number; sent: number; failed: number; skipped?: number; queued?: number; lastError: string; createdBy: string;
  // Send claim: only the holder of claimId may send/finalize. heartbeatAt
  // is refreshed during the loop; a 'sending' campaign whose heartbeat is
  // stale was abandoned mid-send (deploy/timeout) and may be resumed —
  // sentTo makes the resume skip everyone already mailed.
  claimId?: string; heartbeatAt?: string | null; sentTo?: string[];
}
const KEY = 'newsletter.campaigns.v1';
// Trailing-dot domain is the same mailbox: a@gmail.com. must hit the
// suppression/dedupe recorded for a@gmail.com (store marketing norm
// already strips it; platform campaigns did not — a legacy dotted
// unsubscribed row was invisible to the plain-spelling query and the
// recipient was mailed anyway, and dotted+plain duplicates mailed twice).
const normEmail=(e:string)=>String(e||'').trim().toLowerCase().replace(/\.+$/,'');
export const AUDIENCES: { id: Audience; label: string; hint: string }[] = [
  { id: 'platform', label: 'Landing-page subscribers', hint: 'People who joined the Storvia newsletter form' },
  { id: 'users', label: 'All registered users', hint: 'Every verified Storvia account' },
  { id: 'storeOwners', label: 'Store owners', hint: 'Users who own at least one store' },
  { id: 'freePlan', label: 'Free-plan stores', hint: 'Owners of stores on the free plan' },
  { id: 'paidPlan', label: 'Paid-plan stores', hint: 'Owners of stores on any paid plan' },
  { id: 'all', label: 'Everyone (deduped)', hint: 'Subscribers + all registered users, de-duplicated' },
];

async function loadRaw(): Promise<{ list: Campaign[]; raw: string | null }> {
  // Fail closed: a DB error or corrupt blob must never read as "no
  // campaigns" — mutateCampaigns would then overwrite every campaign
  // with the fabricated empty list. Only a genuinely absent row is empty.
  const row = await prisma.platformSetting.findUnique({ where: { key: KEY } });
  if (!row) return { list: [], raw: null };
  let v: unknown;
  try { v = JSON.parse(row.value); }
  catch { throw new Error('Campaign data is corrupted. Contact support before sending.'); }
  if (!Array.isArray(v)) throw new Error('Campaign data is corrupted. Contact support before sending.');
  return { list: v, raw: row.value };
}
export async function loadCampaigns(): Promise<Campaign[]> { return (await loadRaw()).list; }

/**
 * Atomic read-modify-write for the JSON campaign blob. The old
 * load -> mutate -> save-whole-list pattern lost concurrent edits and let
 * two senders both pass the status check and double-send. Here the write
 * is a compare-and-swap on the exact previous value; on contention the
 * mutation re-runs against the fresh list. Return write:false from fn
 * to write nothing. fn must be pure w.r.t. the list it is given.
 */
export async function mutateCampaigns(
  fn: (list: Campaign[]) => { write: boolean; value: any },
): Promise<any> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const { list, raw } = await loadRaw();
    const { write, value: out } = fn(list);
    if (!write) return out;
    const value = JSON.stringify(list.slice(0, 200));
    if (raw === null) {
      try { await prisma.platformSetting.create({ data: { key: KEY, value } }); return out; }
      catch { continue; } // someone created it first — retry as CAS
    }
    const r = await prisma.platformSetting.updateMany({ where: { key: KEY, value: raw }, data: { value } });
    if (r.count === 1) return out;
  }
  throw new Error('Campaigns are being updated by another request. Try again in a moment.');
}
export async function saveCampaigns(list: Campaign[]) {
  await mutateCampaigns(current => { current.splice(0, current.length, ...list); return { write: true, value: undefined }; });
}
/** Explicit DTO before a campaign leaves the server: no sentTo/claimId,
 *  no createdBy, and no future internal field rides along by default. */
export function publicCampaign(c: Campaign): Campaign {
  const { id, name, subject, preheader, body, ctaLabel, ctaUrl, html,
    audience, status, scheduledAt, sentAt, createdAt, updatedAt,
    recipients, sent, failed, skipped, queued, lastError } = c as any;
  return { id, name, subject, preheader, body, ctaLabel, ctaUrl, html,
    audience, status, scheduledAt, sentAt, createdAt, updatedAt,
    recipients, sent, failed, skipped, queued, lastError } as Campaign;
}
export function newCampaign(input: Partial<Campaign>, createdBy: string): Campaign {
  const now = new Date().toISOString();
  return {
    id: randomUUID(), name: input.name?.trim() || 'Untitled campaign',
    subject: input.subject?.trim() || 'Storvia news', preheader: input.preheader?.trim() || '',
    body: input.body || '', html: sanitizeEmailHtml(input.html || ''), ctaLabel: input.ctaLabel?.trim() || '', ctaUrl: input.ctaUrl?.trim() || '',
    audience: (AUDIENCES.some(a => a.id === input.audience) ? input.audience : 'platform') as Audience,
    status: 'draft', scheduledAt: null, sentAt: null, createdAt: now, updatedAt: now,
    recipients: 0, sent: 0, failed: 0, skipped: 0, lastError: '', createdBy: maskedActorIdentity(createdBy), claimId: '', heartbeatAt: null, sentTo: [],
  };
}

/** Platform suppression: a platform unsubscribe blocks every audience,
 *  not just the landing-page list. Refreshed mid-send too, so someone who
 *  unsubscribes during a long campaign is skipped, not mailed anyway. */
export async function platformSuppressedEmails(onlyEmails?: string[]): Promise<Set<string>> {
  // Recipient-scoped + chunked when the audience is known; unscoped
  // pages through all rows. No cap truncation and no .catch: a partial
  // or failed suppression list must fail closed, never mail through it.
  // Unknown legacy statuses count as suppressed too.
  const out = new Set<string>();
  const chunks: (string[] | null)[] = [];
  if (onlyEmails) {
    // dec29-next57: canonical mailbox set (alias recipient matches a
    // plain-stored platform unsubscribe); callers check canonical form.
    const uniq = [...new Set(onlyEmails.map(canonicalEmailIdentity).filter(e => e.includes('@')))];
    for (let i = 0; i < uniq.length; i += 500) chunks.push(uniq.slice(i, i + 500));
    if (!chunks.length) return out;
  } else chunks.push(null);
  for (const chunk of chunks) {
    let cursor: string | undefined;
    for (;;) {
      const domains = chunk ? [...new Set(chunk.map(e => e.slice(e.lastIndexOf('@') + 1))
        .filter(isPlusTagDomain)
        .flatMap(d => d === 'gmail.com' ? [d, 'googlemail.com'] : [d]))] : [];
      const rows = await prisma.subscriber.findMany({
        where: { storeId: null, status: { notIn: ['subscribed', 'pending'] },
          ...(chunk ? { OR: [{ email: { in: [...chunk, ...chunk.map(e => e + '.')] } },
            ...domains.map(d => ({ email: { endsWith: '@' + d, mode: 'insensitive' as const } }))] } : {}) },
        select: { id: true, email: true }, orderBy: { id: 'asc' }, take: 5000,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
      rows.forEach(x => { const c = canonicalEmailIdentity(x.email);
        if (!chunk || chunk.includes(c)) out.add(c); });
      // Page chunked lookups too: duplicate platform rows per email
      // (storeId NULL defeats the unique index) can exceed one page,
      // and a truncated suppression list would mail suppressed people.
      if (rows.length < 5000) break;
      cursor = rows[rows.length - 1].id;
    }
  }
  return out;
}
/** Fill {{store}}/{{name}}/{{subject}} in a subject line (templates ship
 *  subjects like 'Something new from {{store}}' — they must not go out raw). */
export function fillCampaignSubject(subject: string, store = 'Storvia'): string {
  const vars: Record<string, string> = { store, name: '', subject: '' };
  // dec30-next78: {{constructor}} put function text in the subject.
  return subject.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, k) => {
    const key = k.toLowerCase();
    return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : '';
  })
    .replace(/\s+/g, ' ').trim() || subject;
}

/** Thrown when an audience exceeds the caller's cap: resolution stops
 *  as soon as cap+1 accepted recipients are known instead of loading the
 *  whole list into memory and only then discovering it is over cap. */
export class AudienceTooLargeError extends Error {
  constructor(public cap: number) {
    super(`Audience has more than ${cap} recipients — over the ${cap} per-campaign cap. Split the audience instead of sending a partial blast.`);
    this.name = 'AudienceTooLargeError';
  }
}

/** Resolve a real audience from the database; de-duplicated + lower-cased,
 *  suppression-filtered per page, and memory-bounded: at most cap+1
 *  accepted emails are ever held (default: the per-campaign cap). Throws
 *  AudienceTooLargeError past the cap — refuse, never truncate-send. */
export async function resolveAudience(
  audience: Audience, cap: number = OWNER_CAMPAIGN_MAX_RECIPIENTS,
): Promise<string[]> {
  const emails = new Set<string>();
  const seen = new Set<string>();
  // Stream page by page (id cursor): collect only fresh, unsuppressed
  // emails and stop the moment the cap is exceeded. Suppression is
  // checked per page so a heavily-suppressed list that lands under the
  // cap is not refused early.
  const consume = async (raw: (string | null | undefined)[]) => {
    const fresh: string[] = [];
    // Bound the dedupe set too: a huge suppressed/duplicate tail must
    // not grow memory without limit. Clearing only costs a suppression
    // re-check; accepted emails stay in `emails` (cap-bounded).
    if (seen.size > 20000) seen.clear();
    for (const e of raw) {
      const v = normEmail(e || '');
      if (v.includes('@') && !seen.has(v)) { seen.add(v); fresh.push(v); }
    }
    if (!fresh.length) return;
    const suppressed = await platformSuppressedEmails(fresh);
    for (const v of fresh) {
      if (suppressed.has(canonicalEmailIdentity(v))) continue;
      emails.add(v);
      if (emails.size > cap) throw new AudienceTooLargeError(cap);
    }
  };
  const page = async <T extends { id: string }>(
    find: (c?: string) => Promise<T[]>, pick: (row: T) => string | null | undefined,
  ) => {
    let cursor: string | undefined;
    for (;;) {
      const batch = await find(cursor);
      await consume(batch.map(pick));
      if (batch.length < 1000) return;
      cursor = batch[batch.length - 1].id;
    }
  };
  const cur = (c?: string): any => c ? { cursor: { id: c }, skip: 1 } : {};
  // Audiences are verified accounts only (AUDIENCES hint):
  // unverified/suspended owners are never mailed.
  if (audience === 'platform' || audience === 'all') {
    await page(c => prisma.subscriber.findMany({
      where: { storeId: null, status: 'subscribed' },
      select: { id: true, email: true }, orderBy: { id: 'asc' }, take: 1000, ...cur(c) }),
      s => s.email);
  }
  if (audience === 'users' || audience === 'all') {
    await page(c => prisma.user.findMany({
      where: { status: 'active', emailVerifiedAt: { not: null } },
      select: { id: true, email: true }, orderBy: { id: 'asc' }, take: 1000, ...cur(c) }),
      u => u.email);
  }
  if (audience === 'storeOwners' || audience === 'freePlan' || audience === 'paidPlan') {
    const where: any = { status: 'active',
      owner: { status: 'active', emailVerifiedAt: { not: null } } };
    // Store.plan is 'trial' for new/free stores (never 'free' on create),
    // so the old equality missed them and not-'free' counted trial stores
    // as paid. Paid = known paid plans only; unknown values fail closed.
    if (audience === 'freePlan') where.plan = { in: ['free', 'trial'] };
    if (audience === 'paidPlan') where.plan = { in: ['growth', 'pro'] };
    await page(c => prisma.store.findMany({ where,
      select: { id: true, owner: { select: { email: true } } },
      orderBy: { id: 'asc' }, take: 1000, ...cur(c) }),
      (s: any) => s.owner?.email);
  }
  return [...emails];
}
export async function audienceCounts(): Promise<Record<Audience, number>> {
  const out = {} as Record<Audience, number>;
  for (const a of AUDIENCES) {
    try { out[a.id] = (await resolveAudience(a.id)).length; }
    catch (e) {
      // Over cap: report cap+1 (send will refuse) instead of loading
      // the entire audience just to count it.
      if (e instanceof AudienceTooLargeError) out[a.id] = OWNER_CAMPAIGN_MAX_RECIPIENTS + 1;
      else throw e;
    }
  }
  return out;
}

export function renderCampaignHtml(c: Pick<Campaign, 'subject' | 'preheader' | 'body' | 'ctaLabel' | 'ctaUrl' | 'html'>, unsubscribeUrl = '', vars: Record<string,string> = {}) {
  if (c.html?.trim()) {
    const designed = fillEmailVars(sanitizeEmailHtml(c.html), { name: '', store: 'Storvia', subject: c.subject, store_url: siteUrl(), unsubscribe_url: unsubscribeUrl, ...vars });
    const pre = c.preheader ? `<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(c.preheader)}</span>` : '';
    const foot = `<div style="font-family:Arial,sans-serif;text-align:center;padding:18px 16px;color:#8a937b;font-size:12px">You are receiving this because you subscribed to Storvia or created a Storvia account.${unsubscribeUrl ? ` <a href="${escapeHtml(unsubscribeUrl)}" style="color:#8a937b">Unsubscribe</a>` : ''}</div>`;
    return pre + designed + foot;
  }
  const paras = escapeHtml(c.body).split(/\n{2,}/).map(p =>
    `<p style="margin:0 0 16px;line-height:1.65;color:#374151;font-size:16px">${p.replace(/\n/g, '<br>')}</p>`).join('');
  const safeUrl = safePublicHttpUrl(c.ctaUrl); // no loopback/userinfo CTA in mailed campaigns
  const cta = c.ctaLabel && safeUrl
    ? `<p style="margin:26px 0 6px"><a href="${escapeHtml(safeUrl)}" style="display:inline-block;background:linear-gradient(135deg,#a3e635,#65a30d);color:#1a2e05;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:999px">${escapeHtml(c.ctaLabel)}</a></p>` : '';
  // Light white-glass look to match the platform (was dark navy + purple/pink).
  return `<div style="background:#f4f7ec;padding:32px 16px;font-family:Arial,Helvetica,sans-serif">
  ${c.preheader ? `<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(c.preheader)}</span>` : ''}
  <div style="max-width:600px;margin:0 auto;background:rgba(255,255,255,.92);border:1px solid #e3ead2;border-radius:24px;padding:36px 34px;box-shadow:0 18px 44px rgba(63,98,18,.14)">
    <p style="margin:0 0 4px;color:#4d7c0f;font-weight:800;letter-spacing:2px;font-size:13px">STORVIA</p>
    <h1 style="margin:0 0 20px;color:#111827;font-size:27px;line-height:1.25">${escapeHtml(c.subject)}</h1>
    ${paras}${cta}
    <hr style="border:0;border-top:1px solid #e7eed8;margin:28px 0 14px">
    <p style="margin:0;color:#8a937b;font-size:12px;line-height:1.6">You are receiving this because you subscribed to Storvia or created a Storvia account.${unsubscribeUrl ? ` <a href="${escapeHtml(unsubscribeUrl)}" style="color:#8a937b">Unsubscribe</a>` : ''}</p>
  </div></div>`;
}

/** Plain-text twin of renderCampaignHtml: same http(s)-only CTA guard (the old
 *  inline text version printed ctaUrl unchecked) plus the unsubscribe line. */
export function renderCampaignText(c: Pick<Campaign, 'subject' | 'body' | 'ctaLabel' | 'ctaUrl' | 'html'>, unsubscribeUrl = '') {
  if (c.html?.trim()) return `${c.subject}\n\n${htmlToText(fillEmailVars(c.html, { name: '', store: 'Storvia', subject: c.subject, store_url: siteUrl(), unsubscribe_url: unsubscribeUrl }))}\n\n—\nYou are receiving this because you subscribed to Storvia or created a Storvia account.${unsubscribeUrl ? ` Unsubscribe: ${unsubscribeUrl}` : ''}`;
  const safeUrl = safePublicHttpUrl(c.ctaUrl); // no loopback/userinfo CTA in mailed campaigns
  const cta = c.ctaLabel && safeUrl ? `\n\n${c.ctaLabel}: ${safeUrl}` : '';
  return `${c.subject}\n\n${c.body}${cta}\n\n—\nYou are receiving this because you subscribed to Storvia or created a Storvia account.${unsubscribeUrl ? ` Unsubscribe: ${unsubscribeUrl}` : ''}`;
}

/**
 * Send a campaign for real. Refuses to fake success: without mail
 * configured it reports smtpConfigured=false and leaves the campaign
 * unsent. Race/stuck safety:
 * - the send is CLAIMED atomically (CAS) before any mail goes out, so two
 *   concurrent sends (double-click, cron + page open) cannot both run;
 * - progress + heartbeat persist during the loop, merging only this
 *   campaign into the fresh list, so concurrent edits are never clobbered;
 * - a 'sending' campaign with a stale heartbeat (process died mid-send)
 *   is resumed, skipping sentTo, instead of being stuck forever or
 *   re-mailing everyone.
 */
export const OWNER_CAMPAIGN_CLAIM_ACTION = 'owner.campaign.claim';
const startOfUtcDay = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d; };
/** Atomically claim one slot of the shared owner-campaign daily budget
 *  (OWNER_CAMPAIGN_MAX_PER_DAY across campaigns + announcement/newsletter
 *  blasts). The claim row is written BEFORE any mail goes out, inside an
 *  advisory-lock transaction, so parallel blasts cannot both pass a
 *  count-then-send check and the log exists even if sending crashes.
 *  Throws on DB failure — fail closed, never blast uncounted. */
export async function claimOwnerCampaignSlot(actor: string, detail: string, excludeCampaignId = ''): Promise<boolean> {
  return prisma.$transaction(async (tx: any) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('owner-campaign-cap'))`;
    // Claim rows and final send logs describe the same campaigns:
    // budget used is the max of the two counts, never their sum.
    const [claims, sends] = await Promise.all([
      tx.activityLog.count({ where: { action: OWNER_CAMPAIGN_CLAIM_ACTION,
        createdAt: { gte: startOfUtcDay() } } }),
      tx.activityLog.count({ where: { action: 'newsletter.campaign.send',
        createdAt: { gte: startOfUtcDay() } } }),
    ]);
    const used = Math.max(claims, sends);
    // Campaigns claimed/sent today in the blob also consume budget even
    // before their send log lands (mirrors sendCampaign's CAS check).
    const { list } = await loadRaw();
    const blobUsed = list.filter(x => x.id !== excludeCampaignId &&
      ((x.status === 'sending' && new Date(x.heartbeatAt || 0) >= startOfUtcDay())
      || (x.sentAt && new Date(x.sentAt) >= startOfUtcDay()))).length;
    if (Math.max(used, blobUsed) >= OWNER_CAMPAIGN_MAX_PER_DAY) return false;
    await tx.activityLog.create({ data: { actor, action: OWNER_CAMPAIGN_CLAIM_ACTION,
      detail: maskActivityDetailForStorage(OWNER_CAMPAIGN_CLAIM_ACTION, detail) } });
    return true;
  });
}
/** Same claim-before-send pattern for owner test mails (10/day): the old
 *  count -> send -> log sequence let parallel tests all pass the count. */
export async function claimOwnerTestSlot(actor: string, detail: string): Promise<boolean> {
  return prisma.$transaction(async (tx: any) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('owner-campaign-test-cap'))`;
    const used = await tx.activityLog.count({
      where: { action: 'newsletter.campaign.test', createdAt: { gte: startOfUtcDay() } } });
    if (used >= 10) return false;
    await tx.activityLog.create({ data: { actor, action: 'newsletter.campaign.test',
      detail: maskActivityDetailForStorage('newsletter.campaign.test', detail) } });
    return true;
  });
}

const CLAIM_STALE_MS = 3 * 60_000;
const isStaleSending = (c: Campaign) =>
  c.status === 'sending' && Date.now() - new Date(c.heartbeatAt || c.updatedAt || 0).getTime() > CLAIM_STALE_MS;

export async function sendCampaign(id: string, actor: string) {
  const before = (await loadCampaigns()).find(x => x.id === id);
  if (!before) return { error: 'Campaign not found.' as const };
  if (before.status === 'sent') return { error: 'Campaign already sent. Duplicate it to send again.' as const };
  if (before.status === 'sending' && !isStaleSending(before))
    return { error: 'Campaign is already sending.' as const };
  if (!before.subject.trim() || (!before.body.trim() && !before.html?.trim()))
    return { error: 'Subject and message (or HTML design) are required before sending.' as const };
  let recipients: string[];
  try { recipients = await resolveAudience(before.audience); }
  catch (e) {
    if (e instanceof AudienceTooLargeError)
      return { error: e.message as string, recipients: OWNER_CAMPAIGN_MAX_RECIPIENTS + 1 };
    throw e;
  }
  if (!recipients.length) return { error: 'This audience has no recipients yet.' as const };
  if (!(await mailReady())) {
    const lastError = 'Email is not configured (Owner → Settings → Email / OTP), so nothing was sent.';
    await mutateCampaigns(list => {
      const c = list.find(x => x.id === id);
      if (c && c.status !== 'sent') { c.lastError = lastError; c.updatedAt = new Date().toISOString(); }
      return { write: true, value: undefined };
    }).catch(() => {});
    return { error: lastError, smtpConfigured: false, recipients: recipients.length };
  }
  const startOfDay = new Date(); startOfDay.setUTCHours(0, 0, 0, 0);
  const resumingSameDay = before.status === 'sending'
    && new Date(before.heartbeatAt || before.updatedAt || 0) >= startOfDay;
  // Atomic claim of the campaign itself FIRST (status CAS via the blob,
  // bound to the exact snapshot the audience was resolved from: an edit
  // between resolve and claim must not blast the old audience with new
  // content, or vice versa). Claiming the daily slot before this CAS
  // burned one of only OWNER_CAMPAIGN_MAX_PER_DAY slots whenever a
  // concurrent manual+cron send lost the CAS and sent nothing.
  const claimId = randomUUID();
  const claim = await mutateCampaigns(list => {
    const c = list.find(x => x.id === id);
    if (!c) return { write: false, value: { error: 'Campaign not found.' as const } };
    if (c.status === 'sent') return { write: false, value: { error: 'Campaign already sent. Duplicate it to send again.' as const } };
    if (c.status === 'sending' && !isStaleSending(c))
      return { write: false, value: { error: 'Campaign is already sending.' as const } };
    if (c.updatedAt !== before.updatedAt)
      return { write: false, value: { error: 'Campaign changed just now. Review it and send again.' as const } };
    const prior = { status: c.status, claimId: c.claimId || '', heartbeatAt: c.heartbeatAt ?? null,
      updatedAt: c.updatedAt, recipients: c.recipients, sent: c.sent, failed: c.failed,
      skipped: c.skipped, queued: c.queued, sentTo: [...(c.sentTo || [])], lastError: c.lastError };
    const resuming = c.status === 'sending';
    if (!resuming) {
      c.sent = 0; c.failed = 0; c.skipped = 0; c.queued = 0; c.sentTo = [];
    }
    c.status = 'sending'; c.claimId = claimId;
    c.heartbeatAt = new Date().toISOString(); c.updatedAt = c.heartbeatAt;
    c.recipients = recipients.length; c.lastError = '';
    return { write: true, value: { campaign: { ...c, sentTo: [...(c.sentTo || [])] }, prior } };
  });
  if ('error' in claim) return claim;
  // Shared daily budget claimed ATOMICALLY before any mail (after the
  // campaign CAS, excluding this campaign from the blob count so it does
  // not count itself). On denial/failure the campaign claim is reverted
  // to its exact prior state — no slot burned, nothing half-claimed.
  // Resuming a same-day stale send already holds its slot.
  if (!resumingSameDay) {
    let slot = false;
    try {
      slot = await claimOwnerCampaignSlot(actor,
        `campaign ${before.id} ${before.name}`.slice(0, 500), id);
    } catch (e) {
      await mutateCampaigns(list => {
        const row = list.find(x => x.id === id);
        if (row && row.claimId === claimId) Object.assign(row, claim.prior);
        return { write: true, value: undefined };
      }).catch(() => {});
      throw e;
    }
    if (!slot) {
      await mutateCampaigns(list => {
        const row = list.find(x => x.id === id);
        if (row && row.claimId === claimId) Object.assign(row, claim.prior);
        return { write: true, value: undefined };
      }).catch(() => {});
      return { error: `Campaign limit reached (${OWNER_CAMPAIGN_MAX_PER_DAY} per day). Try tomorrow.` as const };
    }
  }
  const c = claim.campaign;
  const alreadySent = new Set((c.sentTo || []).map((e: string) => canonicalEmailIdentity(e)));
  let sent = c.sent || 0, failed = c.failed || 0, skipped = c.skipped || 0, queued = c.queued || 0, lastError = '';
  let suppressed = await platformSuppressedEmails(recipients);
  let sincePersist = 0, processed = 0, lastPersistAt = Date.now(), lostClaim = false;

  const persist = async (finalStatus?: CampaignStatus) => {
    const ok = await mutateCampaigns(list => {
      const row = list.find(x => x.id === id);
      if (!row || row.claimId !== claimId) return { write: false, value: false };
      row.sent = sent; row.failed = failed; row.skipped = skipped; row.queued = queued;
      row.sentTo = [...alreadySent] as string[]; row.lastError = lastError;
      row.heartbeatAt = new Date().toISOString(); row.updatedAt = row.heartbeatAt;
      if (finalStatus) { row.status = finalStatus; row.sentAt = row.updatedAt; row.claimId = ''; }
      return { write: true, value: true };
    }).catch(() => false);
    if (!ok) lostClaim = true;
    return ok;
  };

  for (const to of recipients) {
    if (lostClaim) break;
    if (alreadySent.has(canonicalEmailIdentity(to))) continue;
    if (processed > 0 && processed % 100 === 0) suppressed = await platformSuppressedEmails(recipients);
    if (suppressed.has(canonicalEmailIdentity(to))) { skipped++; }
    else {
      const token = makeConsentToken('unsubscribe', '', to);
      const page = `${siteUrl()}/newsletter/unsubscribe?t=${token}`;
      try {
        // Through the outbox: immediate attempt, cron retry on provider
        // failure. Idempotency key makes a resumed campaign unable to
        // mail the same recipient twice even if sentTo was lost.
        const r:any = await sendMail(to, fillCampaignSubject(c.subject), renderCampaignHtml(c, page), renderCampaignText(c, page), {
          queue: true, kind: 'newsletter', idempotencyKey: `newsletter:${c.id}:${canonicalEmailIdentity(to)}`,
          headers: {
            'List-Unsubscribe': `<${siteUrl()}/api/newsletter/unsubscribe?t=${token}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        });
        if (r?.dev) failed++;
        else if (r?.sent) { sent++; alreadySent.add(canonicalEmailIdentity(to)); }
        // Queued = durably in the outbox for retry; count it honestly as
        // queued (not sent) but never re-mail on resume — outbox owns it.
        else if (r?.queued) { queued++; alreadySent.add(canonicalEmailIdentity(to)); }
        else failed++;
      } catch (e: any) { failed++; lastError = String(e?.message || e).slice(0, 300); }
    }
    processed++;
    // Heartbeat by count AND time: slow SMTP timeouts must not let the
    // claim look stale (and get taken over) while this sender is alive.
    if (++sincePersist >= 25 || Date.now() - lastPersistAt > 60_000) {
      sincePersist = 0; lastPersistAt = Date.now(); await persist();
    }
  }
  if (lostClaim)
    return { error: 'This send was taken over by another process; progress so far was kept and nobody was mailed twice.' as const };
  const finalStatus: CampaignStatus = sent > 0 || queued > 0 ? 'sent' : 'failed';
  if (!(await persist(finalStatus)))
    return { error: 'Mail was processed but the final campaign state could not be saved; it will resume safely without re-mailing anyone.' as const };
  await logActivity(actor, 'newsletter.campaign.send', `${c.name} audience=${c.audience} sent=${sent} queued=${queued} failed=${failed} skipped=${skipped}`);
  const done = (await loadCampaigns()).find(x => x.id === id) || c;
  return { ok: true as const, campaign: publicCampaign(done) };
}

/** Scheduler + stuck-send recovery, cron-only: due scheduled campaigns
 *  send, and abandoned 'sending' campaigns resume, when cron runs —
 *  never as a side effect of a GET page/API read. A scheduled campaign
 *  that just failed for a config reason is retried at most every
 *  15 minutes. */
export async function processDueCampaigns(actor: string, deadlineMs = 50_000) {
  const list = await loadCampaigns(); const now = Date.now();
  const deadline = now + Math.min(300_000, Math.max(1_000, deadlineMs)); // batch64
  let processed = 0, failed = 0, remaining = 0;
  for (let ci = 0; ci < list.length; ci++) { const c = list[ci];
    if (Date.now() > deadline) { remaining = list.length - ci;
      console.error('[campaigns] deadline exceeded:', remaining, 'campaign(s) not reached'); break; }
    const due = c.status === 'scheduled' && c.scheduledAt && new Date(c.scheduledAt).getTime() <= now
      && !(c.lastError && now - new Date(c.updatedAt || 0).getTime() < 15 * 60_000);
    if (!(due || isStaleSending(c))) continue;
    processed++;
    // A throw (DB/audience/claim) or a real send error (mail not
    // configured, audience too large, final-state save) was swallowed
    // and counted processed, so cron recorded ok while nothing sent.
    // Benign races (another sender won) are not failures.
    try {
      const r: any = await sendCampaign(c.id, actor);
      const msg = String(r?.error || '');
      if (msg && !/already sent|already sending|changed just now|taken over/i.test(msg)) {
        failed++;
        console.error('[campaigns] due campaign failed:', c.id, msg.slice(0, 300));
      }
    } catch (e: any) {
      failed++;
      console.error('[campaigns] due campaign threw:', c.id, e?.code || '',
        e instanceof Error ? e.message : e);
    }
  }
  return { processed, failed, remaining, deadlineExceeded: remaining > 0 };
}
