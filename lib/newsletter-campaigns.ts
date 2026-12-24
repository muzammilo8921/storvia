import { randomUUID } from 'node:crypto';
import { prisma } from './prisma';
import { sendMail, mailReady } from './mailer';
import { escapeHtml } from './utils';
import { logActivity } from './auth';
import { OWNER_CAMPAIGN_MAX_RECIPIENTS, OWNER_CAMPAIGN_MAX_PER_DAY } from './tenant';
import { makeConsentToken } from './marketing-core';
import { siteUrl } from './site-url';
import { sanitizeEmailHtml, htmlToText, fillEmailVars } from './email-html';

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
  recipients: number; sent: number; failed: number; lastError: string; createdBy: string;
}
const KEY = 'newsletter.campaigns.v1';
export const AUDIENCES: { id: Audience; label: string; hint: string }[] = [
  { id: 'platform', label: 'Landing-page subscribers', hint: 'People who joined the Storvia newsletter form' },
  { id: 'users', label: 'All registered users', hint: 'Every verified Storvia account' },
  { id: 'storeOwners', label: 'Store owners', hint: 'Users who own at least one store' },
  { id: 'freePlan', label: 'Free-plan stores', hint: 'Owners of stores on the free plan' },
  { id: 'paidPlan', label: 'Paid-plan stores', hint: 'Owners of stores on any paid plan' },
  { id: 'all', label: 'Everyone (deduped)', hint: 'Subscribers + all registered users, de-duplicated' },
];

export async function loadCampaigns(): Promise<Campaign[]> {
  const row = await prisma.platformSetting.findUnique({ where: { key: KEY } }).catch(() => null);
  if (!row?.value) return [];
  try { const v = JSON.parse(row.value); return Array.isArray(v) ? v : []; } catch { return []; }
}
export async function saveCampaigns(list: Campaign[]) {
  const value = JSON.stringify(list.slice(0, 200));
  await prisma.platformSetting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}
export function newCampaign(input: Partial<Campaign>, createdBy: string): Campaign {
  const now = new Date().toISOString();
  return {
    id: randomUUID(), name: input.name?.trim() || 'Untitled campaign',
    subject: input.subject?.trim() || 'Storvia news', preheader: input.preheader?.trim() || '',
    body: input.body || '', html: sanitizeEmailHtml(input.html || ''), ctaLabel: input.ctaLabel?.trim() || '', ctaUrl: input.ctaUrl?.trim() || '',
    audience: (AUDIENCES.some(a => a.id === input.audience) ? input.audience : 'platform') as Audience,
    status: 'draft', scheduledAt: null, sentAt: null, createdAt: now, updatedAt: now,
    recipients: 0, sent: 0, failed: 0, lastError: '', createdBy,
  };
}

/** Resolve a real audience from the database; always de-duplicated + lower-cased. */
export async function resolveAudience(audience: Audience): Promise<string[]> {
  const emails = new Set<string>();
  const add = (e?: string | null) => { const v = (e || '').toLowerCase().trim(); if (v.includes('@')) emails.add(v); };
  if (audience === 'platform' || audience === 'all') {
    (await prisma.subscriber.findMany({ where: { storeId: null, status: 'subscribed' }, select: { email: true } }))
      .forEach(s => add(s.email));
  }
  if (audience === 'users' || audience === 'all') {
    (await prisma.user.findMany({ where: { status: 'active' }, select: { email: true } })).forEach(u => add(u.email));
  }
  if (audience === 'storeOwners' || audience === 'freePlan' || audience === 'paidPlan') {
    const where: any = { status: 'active' };
    if (audience === 'freePlan') where.plan = 'free';
    if (audience === 'paidPlan') where.plan = { not: 'free' };
    const stores = await prisma.store.findMany({ where, select: { owner: { select: { email: true } } } });
    stores.forEach(s => add(s.owner?.email));
  }
  // Suppression honoured for every audience: a platform unsubscribe blocks
  // user/owner audiences too, not just the landing-page list.
  const suppressed = new Set((await prisma.subscriber.findMany({
    where: { storeId: null, status: 'unsubscribed' }, select: { email: true } }))
    .map(x => x.email.toLowerCase().trim()));
  return [...emails].filter(e => !suppressed.has(e));
}
export async function audienceCounts(): Promise<Record<Audience, number>> {
  const out = {} as Record<Audience, number>;
  for (const a of AUDIENCES) out[a.id] = (await resolveAudience(a.id)).length;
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
  const safeUrl = /^https?:\/\//i.test(c.ctaUrl) ? c.ctaUrl : '';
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
  const safeUrl = /^https?:\/\//i.test(c.ctaUrl) ? c.ctaUrl : '';
  const cta = c.ctaLabel && safeUrl ? `\n\n${c.ctaLabel}: ${safeUrl}` : '';
  return `${c.subject}\n\n${c.body}${cta}\n\n—\nYou are receiving this because you subscribed to Storvia or created a Storvia account.${unsubscribeUrl ? ` Unsubscribe: ${unsubscribeUrl}` : ''}`;
}

/**
 * Send a campaign for real. Refuses to fake success: without SMTP configured
 * it reports smtpConfigured=false and leaves the campaign unsent (draft),
 * instead of counting console-logged mail as delivered.
 */
export async function sendCampaign(id: string, actor: string) {
  const list = await loadCampaigns();
  const c = list.find(x => x.id === id);
  if (!c) return { error: 'Campaign not found.' as const };
  if (c.status === 'sent' || c.status === 'sending') return { error: `Campaign already ${c.status}. Duplicate it to send again.` as const };
  if (!c.subject.trim() || (!c.body.trim() && !c.html?.trim())) return { error: 'Subject and message (or HTML design) are required before sending.' as const };
  const startOfDay = new Date(); startOfDay.setUTCHours(0, 0, 0, 0);
  const sentToday = await prisma.activityLog.count({
    where: { action: 'newsletter.campaign.send', createdAt: { gte: startOfDay } } }).catch(() => 0);
  if (sentToday >= OWNER_CAMPAIGN_MAX_PER_DAY)
    return { error: `Campaign limit reached (${OWNER_CAMPAIGN_MAX_PER_DAY} per day). Try tomorrow.` as const };
  const recipients = await resolveAudience(c.audience);
  if (!recipients.length) return { error: 'This audience has no recipients yet.' as const };
  if (recipients.length > OWNER_CAMPAIGN_MAX_RECIPIENTS)
    return { error: `Audience has ${recipients.length} recipients — over the ${OWNER_CAMPAIGN_MAX_RECIPIENTS} per-campaign cap. Split the audience instead of sending a partial blast.` as const, recipients: recipients.length };
  if (!(await mailReady())) {
    c.lastError = 'SMTP is not configured (SMTP_HOST/SMTP_USER/SMTP_PASS), so nothing was sent.';
    c.updatedAt = new Date().toISOString(); await saveCampaigns(list);
    return { error: c.lastError, smtpConfigured: false, recipients: recipients.length };
  }
  c.status = 'sending'; c.recipients = recipients.length; c.sent = 0; c.failed = 0; c.lastError = '';
  await saveCampaigns(list);
  for (const to of recipients) {
    const token = makeConsentToken('unsubscribe', '', to);
    const page = `${siteUrl()}/newsletter/unsubscribe?t=${token}`;
    try {
      const r = await sendMail(to, c.subject, renderCampaignHtml(c, page), renderCampaignText(c, page), {
        headers: {
          'List-Unsubscribe': `<${siteUrl()}/api/newsletter/unsubscribe?t=${token}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      });
      if ((r as any)?.dev) c.failed++; else c.sent++;
    }
    catch (e: any) { c.failed++; c.lastError = String(e?.message || e).slice(0, 300); }
  }
  c.status = c.sent > 0 ? 'sent' : 'failed';
  c.sentAt = new Date().toISOString(); c.updatedAt = c.sentAt;
  await saveCampaigns(list);
  await logActivity(actor, 'newsletter.campaign.send', `${c.name} audience=${c.audience} sent=${c.sent} failed=${c.failed}`);
  return { ok: true as const, campaign: c };
}

/** Lazy scheduler: due scheduled campaigns send when the owner opens Campaigns / hits the API. */
export async function processDueCampaigns(actor: string) {
  const list = await loadCampaigns(); const now = Date.now(); let processed = 0;
  for (const c of list) {
    if (c.status === 'scheduled' && c.scheduledAt && new Date(c.scheduledAt).getTime() <= now) {
      await sendCampaign(c.id, actor); processed++;
    }
  }
  return processed;
}
