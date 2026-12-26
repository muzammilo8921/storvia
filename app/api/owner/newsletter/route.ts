import {jsonRoute,safeErrorMessage} from '@/lib/api-error';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireOwner, logActivity } from '@/lib/auth';
import bcrypt from 'bcryptjs';
import { sendMail, mailReady } from '@/lib/mailer';
import {
  AUDIENCES, audienceCounts, loadCampaigns, mutateCampaigns, newCampaign, publicCampaign,
  resolveAudience, renderCampaignHtml, renderCampaignText, sendCampaign,
  fillCampaignSubject, claimOwnerTestSlot, type Campaign,
} from '@/lib/newsletter-campaigns';
import { sharedRateLimited } from '@/lib/auth-guard';

export const dynamic = 'force-dynamic';
const S = z.object({
  action: z.string().max(40), id: z.string().max(80).optional().default(''),
  name: z.string().max(140).optional().default(''), subject: z.string().max(200).optional().default(''),
  preheader: z.string().max(200).optional().default(''), body: z.string().max(20000).optional().default(''),
  html: z.string().max(120000).optional().default(''),
  ctaLabel: z.string().max(80).optional().default(''), ctaUrl: z.string().max(500).optional().default(''),
  audience: z.enum(['platform', 'users', 'storeOwners', 'freePlan', 'paidPlan', 'all']).optional().default('platform'),
  scheduledAt: z.string().max(40).optional().default(''),
  password: z.string().max(200).optional().default(''),
});

async function GETHandler() {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: 'Owner only.' }, { status: 403 });
  // GET never mutates: due scheduled / stale-sending campaigns are sent
  // by cron (app/api/cron/marketing), not as a side effect of reading
  // this list — a prefetched or merely opened page must not blast mail.
  const [campaigns, counts] = await Promise.all([loadCampaigns(), audienceCounts()]);
  return NextResponse.json({ campaigns: campaigns.map(publicCampaign), counts, audiences: AUDIENCES, smtpConfigured: await mailReady(), ownerEmail: owner.email });
}

// Sending (or scheduling) a blast to every user is a sensitive action:
// password reauth, same as announcement.email / newsletter.send in
// app/api/owner/route.ts. A hijacked owner session alone cannot blast.
async function reauth(owner: any, password: string) {
  // Durable shared limiter: in-memory reset per serverless instance.
  if (await sharedRateLimited(null, 'owner-campaign-reauth', owner.id, 20, 3600_000))
    return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  const ok = !!owner.passwordHash && await bcrypt.compare(password || '', owner.passwordHash);
  return ok ? null
    : NextResponse.json({ error: 'Enter your owner password to confirm this action.' }, { status: 401 });
}

async function POSTHandler(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: 'Owner only.' }, { status: 403 });
  const p = S.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Invalid input.' }, { status: 400 });
  const d = p.data;
  try {
    const apply = (c: Campaign) => {
      c.name = d.name.trim() || c.name; c.subject = d.subject; c.preheader = d.preheader;
      c.body = d.body; c.html = d.html; c.ctaLabel = d.ctaLabel; c.ctaUrl = d.ctaUrl; c.audience = d.audience;
      c.updatedAt = new Date().toISOString();
    };
    const notFound = { error: 'Campaign not found.', status: 404 } as const;
    switch (d.action) {
      case 'create': {
        const c = newCampaign(d, owner.email);
        await mutateCampaigns(list => { list.unshift(c); return { write: true, value: undefined }; });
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
          const copy = newCampaign({ ...c, name: `${c.name} (copy)` }, owner.email);
          list.unshift(copy); return { write: true, value: { campaign: publicCampaign(copy) } };
        });
        if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
        return NextResponse.json({ ok: true, campaign: r.campaign });
      }
      case 'delete': {
        // Deleting a scheduled blast needs reauth; draft cleanup doesn't.
        const target = (await loadCampaigns()).find(x => x.id === d.id);
        if (target?.status === 'scheduled') {
          const denied = await reauth(owner, d.password); if (denied) return denied;
        }
        const r = await mutateCampaigns(list => {
          const c = list.find(x => x.id === d.id);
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
        if (!d.subject.trim() || (!d.body.trim() && !d.html.trim())) return NextResponse.json({ error: 'Add a subject and message (or HTML design) first.' }, { status: 400 });
        if (!(await mailReady())) return NextResponse.json({ error: 'Email is not configured. Set it in Owner → Settings → Email / OTP.' }, { status: 400 });
        // Claim the test slot (log row) atomically BEFORE sending:
        // count -> send -> log let parallel tests all pass the count.
        if (!(await claimOwnerTestSlot(owner.email, d.subject.slice(0, 120))))
          return NextResponse.json({ error: 'Test limit reached (10 per day).' }, { status: 429 });
        const draft = newCampaign(d, owner.email);
        await sendMail(owner.email, `[Test] ${fillCampaignSubject(d.subject)}`, renderCampaignHtml(draft), renderCampaignText(draft));
        return NextResponse.json({ ok: true, sentTo: owner.email });
      }
      case 'send': {
        const denied = await reauth(owner, d.password); if (denied) return denied;
        if (await sharedRateLimited(null, 'owner-campaign-send', owner.email, 10, 3600_000))
          return NextResponse.json({ error: 'Too many send attempts. Try again in an hour.' }, { status: 429 });
        // Persist latest edits first when the client sends them with the send.
        if (d.subject || d.body || d.html) {
          await mutateCampaigns(list => {
            const c = list.find(x => x.id === d.id);
            if (c && c.status !== 'sent' && c.status !== 'sending') apply(c);
            return { write: true, value: undefined };
          });
        }
        const r = await sendCampaign(d.id, owner.email);
        if ('error' in r && r.error) return NextResponse.json({ error: r.error, smtpConfigured: (r as any).smtpConfigured, recipients: (r as any).recipients }, { status: 400 });
        return NextResponse.json(r);
      }
      case 'preview-count': {
        if (await sharedRateLimited(null, 'owner-campaign-preview', owner.email, 60, 3600_000))
          return NextResponse.json({ error: 'Too many audience previews. Try again in an hour.' }, { status: 429 });
        return NextResponse.json({ ok: true, recipients: (await resolveAudience(d.audience)).length });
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
