import {jsonRoute,safeErrorMessage} from '@/lib/api-error';
import {readJsonCapped} from '@/lib/capped-body';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireOwner, logActivity } from '@/lib/auth';
import {hashPassword,verifyPassword} from '@/lib/password';
import { sendMail, mailReady } from '@/lib/mailer';
import {
  AUDIENCES, audienceCounts, loadCampaigns, mutateCampaigns, newCampaign, publicCampaign,
  resolveAudience, AudienceTooLargeError, renderCampaignHtml, renderCampaignText, sendCampaign,
  fillCampaignSubject, claimOwnerTestSlot, type Campaign,
} from '@/lib/newsletter-campaigns';
import { sharedRateLimited } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';
const S = z.object({
  action: z.string().max(40), id: z.string().max(80).optional().default(''),
  // No defaults on editable fields: omitted must mean "keep stored",
  // never wipe subject/body or silently reset audience to 'platform'
  // on a partial update/schedule/send.
  name: z.string().max(140).optional(), subject: z.string().max(200).optional(),
  preheader: z.string().max(200).optional(), body: z.string().max(20000).optional(),
  html: z.string().max(120000).optional(),
  ctaLabel: z.string().max(80).optional(),
  // CTA scheme allowlist at save time too (render also guards): no
  // javascript:/data: URLs stored in a campaign, ever.
  ctaUrl: z.string().max(500).refine(v => !v.trim() || /^https?:\/\//i.test(v.trim()),
    { message: 'CTA link must start with http:// or https://' }).optional(),
  audience: z.enum(['platform', 'users', 'storeOwners', 'freePlan', 'paidPlan', 'all']).optional(),
  scheduledAt: z.string().max(40).optional().default(''),
  password: z.string().max(200).optional().default(''),
});

async function GETHandler() {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: 'Owner only.' }, { status: 403 });
  // audienceCounts resolves every audience in full: cap polling abuse.
  if (await sharedRateLimited(null, 'owner-campaign-list', owner.id, 120, 3600_000))
    return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 });
  // GET never mutates: due scheduled / stale-sending campaigns are sent
  // by cron (app/api/cron/marketing), not as a side effect of reading
  // this list — a prefetched or merely opened page must not blast mail.
  const [campaigns, counts] = await Promise.all([loadCampaigns(), audienceCounts()]);
  return NextResponse.json({ campaigns: campaigns.map(publicCampaign), counts, audiences: AUDIENCES, smtpConfigured: await mailReady(), ownerEmail: owner.email }, { headers: { 'Cache-Control': 'no-store' } });
}

// Sending (or scheduling) a blast to every user is a sensitive action:
// password reauth, same as announcement.email / newsletter.send in
// app/api/owner/route.ts. A hijacked owner session alone cannot blast.
async function reauth(owner: any, password: string) {
  // Durable shared limiter: in-memory reset per serverless instance.
  if (await sharedRateLimited(null, 'owner-campaign-reauth', owner.id, 20, 3600_000))
    return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  const ok = !!owner.passwordHash && await verifyPassword(password || '', owner.passwordHash);
  if (ok) { // stale-bind: demoted/suspended/reset since snapshot must not blast
    const { assertOwnerFresh } = await import('@/lib/owner-admin');
    const stale = await assertOwnerFresh(owner);
    if (stale && !stale.ok) return NextResponse.json({ error: stale.error }, { status: stale.status });
  }
  return ok ? null
    : NextResponse.json({ error: 'Enter your owner password to confirm this action.' }, { status: 401 });
}

async function POSTHandler(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: 'Owner only.' }, { status: 403 });
  const p = S.safeParse(await readJsonCapped(req,1048576));
  if (!p.success) return NextResponse.json({ error: 'Invalid input.' }, { status: 400 });
  const d = p.data;
  try {
    const apply = (c: Campaign) => {
      if (d.name !== undefined) c.name = d.name.trim() || c.name;
      if (d.subject !== undefined) c.subject = d.subject;
      if (d.preheader !== undefined) c.preheader = d.preheader;
      if (d.body !== undefined) c.body = d.body;
      if (d.html !== undefined) c.html = d.html;
      if (d.ctaLabel !== undefined) c.ctaLabel = d.ctaLabel;
      if (d.ctaUrl !== undefined) c.ctaUrl = d.ctaUrl;
      if (d.audience !== undefined) c.audience = d.audience;
      c.updatedAt = new Date().toISOString();
    };
    const notFound = { error: 'Campaign not found.', status: 404 } as const;
    switch (d.action) {
      case 'create': {
        const c = newCampaign(d, owner.email);
        const full = await mutateCampaigns(list => {
          if (list.length >= 200) return { write: false, value: true };
          list.unshift(c); return { write: true, value: false };
        });
        if (full) return NextResponse.json({ error: 'Campaign limit reached (200). Delete old campaigns first.' }, { status: 409 });
        await logActivity(owner.email, 'newsletter.campaign.create', c.name);
        return NextResponse.json({ ok: true, campaign: publicCampaign(c) });
      }
      case 'update': {
        const r = await mutateCampaigns(list => {
          const c = list.find(x => x.id === d.id);
          if (!c) return { write: false, value: notFound };
          if (c.status === 'sent' || c.status === 'sending')
            return { write: false, value: { error: 'Sent campaigns cannot be edited. Duplicate it instead.', status: 400 } as const };
          apply(c);
          // Editing a SCHEDULED campaign unschedules it: password reauth
          // approved the old content/audience, so cron must not blast
          // edited content that was never re-confirmed.
          const unscheduled = c.status === 'scheduled';
          if (unscheduled) { c.status = 'draft'; c.scheduledAt = null; }
          return { write: true, value: { campaign: publicCampaign(c), unscheduled } };
        });
        if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
        return NextResponse.json({ ok: true, campaign: r.campaign,
          ...(r.unscheduled ? { message: 'Campaign edited and unscheduled. Schedule it again to confirm the new content.' } : {}) });
      }
      case 'schedule': {
        const denied = await reauth(owner, d.password); if (denied) return denied;
        const when = new Date(d.scheduledAt);
        if (!d.scheduledAt || isNaN(when.getTime()) || when.getTime() <= Date.now())
          return NextResponse.json({ error: 'Pick a future date and time to schedule.' }, { status: 400 });
        const r = await mutateCampaigns(list => {
          const c = list.find(x => x.id === d.id);
          if (!c) return { write: false, value: notFound };
          // Scheduling a sent/sending campaign would silently re-arm it.
          if (c.status === 'sent' || c.status === 'sending')
            return { write: false, value: { error: 'This campaign was already sent. Duplicate it to send again.', status: 400 } as const };
          apply(c); c.status = 'scheduled'; c.scheduledAt = when.toISOString(); c.lastError = '';
          return { write: true, value: { campaign: publicCampaign(c), name: c.name } };
        });
        if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
        await logActivity(owner.email, 'newsletter.campaign.schedule', `${r.name} at ${when.toISOString()}`);
        return NextResponse.json({ ok: true, campaign: r.campaign });
      }
      case 'unschedule': {
        const denied = await reauth(owner, d.password); if (denied) return denied;
        const r = await mutateCampaigns(list => {
          const c = list.find(x => x.id === d.id);
          if (!c) return { write: false, value: notFound };
          if (c.status !== 'scheduled')
            return { write: false, value: { error: 'Only a scheduled campaign can be unscheduled.', status: 400 } as const };
          c.status = 'draft'; c.scheduledAt = null; c.updatedAt = new Date().toISOString();
          return { write: true, value: { campaign: publicCampaign(c) } };
        });
        if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
        return NextResponse.json({ ok: true, campaign: r.campaign });
      }
      case 'duplicate': {
        const r = await mutateCampaigns(list => {
          const c = list.find(x => x.id === d.id);
          if (!c) return { write: false, value: notFound };
          if (list.length >= 200)
            return { write: false, value: { error: 'Campaign limit reached (200). Delete old campaigns first.', status: 409 } as const };
          const copy = newCampaign({ ...c, name: `${c.name} (copy)` }, owner.email);
          list.unshift(copy); return { write: true, value: { campaign: publicCampaign(copy) } };
        });
        if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
        return NextResponse.json({ ok: true, campaign: r.campaign });
      }
      case 'delete': {
        // Deleting a scheduled blast needs reauth; draft cleanup doesn't.
        const target = (await loadCampaigns()).find(x => x.id === d.id);
        let reauthed = false;
        if (target?.status === 'scheduled') {
          const denied = await reauth(owner, d.password); if (denied) return denied;
          reauthed = true;
        }
        const r = await mutateCampaigns(list => {
          const c = list.find(x => x.id === d.id);
          // Scheduled between the read above and this write: reauth was
          // not done for it, so refuse rather than delete unconfirmed.
          if (c?.status === 'scheduled' && !reauthed)
            return { write: false, value: { error: 'Enter your owner password to confirm this action.', status: 401 } as const };
          if (c?.status === 'sending'
            && Date.now() - new Date(c.heartbeatAt || c.updatedAt || 0).getTime() < 3 * 60_000)
            return { write: false, value: { error: 'This campaign is sending right now — wait for it to finish before deleting.', status: 409 } as const };
          const i = list.findIndex(x => x.id === d.id);
          if (i >= 0) list.splice(i, 1);
          return { write: true, value: { ok: true as const } };
        });
        if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
        await logActivity(owner.email, 'newsletter.campaign.delete', d.id);
        return NextResponse.json({ ok: true });
      }
      case 'test': {
        const denied = await reauth(owner, d.password); if (denied) return denied;
        if (!d.subject?.trim() || (!d.body?.trim() && !d.html?.trim())) return NextResponse.json({ error: 'Add a subject and message (or HTML design) first.' }, { status: 400 });
        if (!(await mailReady())) return NextResponse.json({ error: 'Email is not configured. Set it in Owner → Settings → Email / OTP.' }, { status: 400 });
        // Claim the test slot (log row) atomically BEFORE sending:
        // count -> send -> log let parallel tests all pass the count.
        if (!(await claimOwnerTestSlot(owner.email, (d.subject || '').slice(0, 120))))
          return NextResponse.json({ error: 'Test limit reached (10 per day).' }, { status: 429 });
        const draft = newCampaign(d, owner.email);
        await sendMail(owner.email, `[Test] ${fillCampaignSubject(d.subject || '')}`, renderCampaignHtml(draft), renderCampaignText(draft));
        return NextResponse.json({ ok: true, sentTo: owner.email });
      }
      case 'send': {
        const denied = await reauth(owner, d.password); if (denied) return denied;
        if (await sharedRateLimited(null, 'owner-campaign-send', owner.email, 10, 3600_000))
          return NextResponse.json({ error: 'Too many send attempts. Try again in an hour.' }, { status: 429 });
        // Persist latest edits first when the client sends them with the send.
        if (d.subject !== undefined || d.body !== undefined || d.html !== undefined
            || d.audience !== undefined || d.ctaLabel !== undefined || d.ctaUrl !== undefined
            || d.preheader !== undefined || d.name !== undefined) {
          await mutateCampaigns(list => {
            const c = list.find(x => x.id === d.id);
            if (!c || c.status === 'sent' || c.status === 'sending')
              return { write: false, value: undefined };
            apply(c);
            return { write: true, value: undefined };
          });
        }
        const r = await sendCampaign(d.id, owner.email);
        if ('error' in r && r.error) return NextResponse.json({ error: r.error, smtpConfigured: (r as any).smtpConfigured, recipients: (r as any).recipients }, { status: 400 });
        return NextResponse.json(r);
      }
      case 'preview-count': {
        if (!d.audience) return NextResponse.json({ error: 'Pick an audience.' }, { status: 400 });
        if (await sharedRateLimited(null, 'owner-campaign-preview', owner.email, 60, 3600_000))
          return NextResponse.json({ error: 'Too many audience previews. Try again in an hour.' }, { status: 429 });
        try {
          return NextResponse.json({ ok: true, recipients: (await resolveAudience(d.audience)).length });
        } catch (e) {
          if (e instanceof AudienceTooLargeError)
            return NextResponse.json({ ok: true, recipients: e.cap + 1, overCap: true });
          throw e;
        }
      }
      default: return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    }
  } catch (e: any) {
    return NextResponse.json({ error: safeErrorMessage(e, 'Could not complete action.') }, { status: 400 });
  }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
