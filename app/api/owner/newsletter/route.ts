import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireOwner, logActivity } from '@/lib/auth';
import { sendMail, mailReady } from '@/lib/mailer';
import {
  AUDIENCES, audienceCounts, loadCampaigns, saveCampaigns, newCampaign,
  resolveAudience, renderCampaignHtml, renderCampaignText, sendCampaign, processDueCampaigns, type Campaign,
} from '@/lib/newsletter-campaigns';

export const dynamic = 'force-dynamic';
const S = z.object({
  action: z.string().max(40), id: z.string().max(80).optional().default(''),
  name: z.string().max(140).optional().default(''), subject: z.string().max(200).optional().default(''),
  preheader: z.string().max(200).optional().default(''), body: z.string().max(20000).optional().default(''),
  html: z.string().max(120000).optional().default(''),
  ctaLabel: z.string().max(80).optional().default(''), ctaUrl: z.string().max(500).optional().default(''),
  audience: z.enum(['platform', 'users', 'storeOwners', 'freePlan', 'paidPlan', 'all']).optional().default('platform'),
  scheduledAt: z.string().max(40).optional().default(''),
});

export async function GET() {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: 'Owner only.' }, { status: 403 });
  await processDueCampaigns(owner.email).catch(() => 0);
  const [campaigns, counts] = await Promise.all([loadCampaigns(), audienceCounts()]);
  return NextResponse.json({ campaigns, counts, audiences: AUDIENCES, smtpConfigured: await mailReady(), ownerEmail: owner.email });
}

export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({ error: 'Owner only.' }, { status: 403 });
  const p = S.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Invalid input.' }, { status: 400 });
  const d = p.data;
  try {
    const list = await loadCampaigns();
    const find = () => list.find(c => c.id === d.id);
    const apply = (c: Campaign) => {
      c.name = d.name.trim() || c.name; c.subject = d.subject; c.preheader = d.preheader;
      c.body = d.body; c.html = d.html; c.ctaLabel = d.ctaLabel; c.ctaUrl = d.ctaUrl; c.audience = d.audience;
      c.updatedAt = new Date().toISOString();
    };
    switch (d.action) {
      case 'create': {
        const c = newCampaign(d, owner.email); list.unshift(c); await saveCampaigns(list);
        await logActivity(owner.email, 'newsletter.campaign.create', c.name);
        return NextResponse.json({ ok: true, campaign: c });
      }
      case 'update': {
        const c = find(); if (!c) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 });
        if (c.status === 'sent' || c.status === 'sending') return NextResponse.json({ error: 'Sent campaigns cannot be edited. Duplicate it instead.' }, { status: 400 });
        apply(c); await saveCampaigns(list);
        return NextResponse.json({ ok: true, campaign: c });
      }
      case 'schedule': {
        const c = find(); if (!c) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 });
        const when = new Date(d.scheduledAt);
        if (!d.scheduledAt || isNaN(when.getTime()) || when.getTime() <= Date.now())
          return NextResponse.json({ error: 'Pick a future date and time to schedule.' }, { status: 400 });
        apply(c); c.status = 'scheduled'; c.scheduledAt = when.toISOString(); await saveCampaigns(list);
        await logActivity(owner.email, 'newsletter.campaign.schedule', `${c.name} at ${c.scheduledAt}`);
        return NextResponse.json({ ok: true, campaign: c });
      }
      case 'unschedule': {
        const c = find(); if (!c) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 });
        c.status = 'draft'; c.scheduledAt = null; c.updatedAt = new Date().toISOString(); await saveCampaigns(list);
        return NextResponse.json({ ok: true, campaign: c });
      }
      case 'duplicate': {
        const c = find(); if (!c) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 });
        const copy = newCampaign({ ...c, name: `${c.name} (copy)` }, owner.email);
        list.unshift(copy); await saveCampaigns(list);
        return NextResponse.json({ ok: true, campaign: copy });
      }
      case 'delete': {
        await saveCampaigns(list.filter(c => c.id !== d.id));
        await logActivity(owner.email, 'newsletter.campaign.delete', d.id);
        return NextResponse.json({ ok: true });
      }
      case 'test': {
        if (!d.subject.trim() || (!d.body.trim() && !d.html.trim())) return NextResponse.json({ error: 'Add a subject and message (or HTML design) first.' }, { status: 400 });
        if (!(await mailReady())) return NextResponse.json({ error: 'Email is not configured. Set it in Owner → Settings → Email / OTP.' }, { status: 400 });
        const draft = newCampaign(d, owner.email);
        await sendMail(owner.email, `[Test] ${d.subject}`, renderCampaignHtml(draft), renderCampaignText(draft));
        return NextResponse.json({ ok: true, sentTo: owner.email });
      }
      case 'send': {
        // Persist latest edits first when the client sends them with the send.
        const c = find();
        if (c && (d.subject || d.body || d.html)) { if (c.status !== 'sent' && c.status !== 'sending') { apply(c); await saveCampaigns(list); } }
        const r = await sendCampaign(d.id, owner.email);
        if ('error' in r && r.error) return NextResponse.json({ error: r.error, smtpConfigured: (r as any).smtpConfigured, recipients: (r as any).recipients }, { status: 400 });
        return NextResponse.json(r);
      }
      case 'preview-count': {
        return NextResponse.json({ ok: true, recipients: (await resolveAudience(d.audience)).length });
      }
      default: return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    }
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message || 'Could not complete action.').slice(0, 300) }, { status: 400 });
  }
}
