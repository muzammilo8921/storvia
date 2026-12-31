import {jsonRoute} from '@/lib/api-error';
import {readJsonCapped} from '@/lib/capped-body';
import { NextResponse } from 'next/server';
import {assertStoreWritable} from '@/lib/tenant';
import { z } from 'zod';
import { requireStore, logActivity } from '@/lib/auth';
import { sharedRateLimited } from '@/lib/auth-guard';
import { smtpConfigured } from '@/lib/mailer';
import {
  TEMPLATE_KEYS, parseTemplateSettings, saveTemplateSettings,
  renderTemplate, sampleVars, type EmailTemplateKey,
} from '@/lib/email-templates';

export const dynamic = 'force-dynamic';

/** Per-store email templates editor API (Agent 83). Static segment beside [resource]. */
async function GETHandler(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const cfg = parseTemplateSettings(ctx.store.settings);
  return NextResponse.json({ ...cfg, smtpConfigured: smtpConfigured(), sample: sampleVars(ctx.store) });
}

const Template = z.object({
  subject: z.string().max(200), body: z.string().max(8000),
  enabled: z.boolean(), ctaLabel: z.string().max(60), ctaUrl: z.string().max(500),
});
const Put = z.object({
  accent: z.string().regex(/^#[0-9a-f]{6}$/i).default('#4d7c0f'),
  fromName: z.string().max(80).default(''),
  templates: z.record(z.string(), Template),
});

async function PUTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  if (!['owner', 'admin'].includes(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  const p = Put.safeParse(await readJsonCapped(req,1048576));
  if (!p.success) return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  const templates: any = {};
  for (const k of TEMPLATE_KEYS) if (p.data.templates[k]) templates[k] = p.data.templates[k];
  await saveTemplateSettings(ctx.store.id, { accent: p.data.accent, fromName: p.data.fromName, templates });
  await logActivity(ctx.user.email, 'email_templates.saved', slug);
  return NextResponse.json({ ok: true });
}

const Post = z.object({
  action: z.enum(['preview', 'test']),
  key: z.enum(TEMPLATE_KEYS as [EmailTemplateKey, ...EmailTemplateKey[]]),
  to: z.string().email().optional(),
  draft: Template.optional(),
  accent: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  fromName: z.string().max(80).optional(),
});

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
  if (!ctx) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const p = Post.safeParse(await readJsonCapped(req,1048576));
  if (!p.success) return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  const cfg = parseTemplateSettings(ctx.store.settings);
  const saved = cfg.templates.find(t => t.key === p.data.key)!;
  const t = p.data.draft ? { ...saved, ...p.data.draft } : saved;

  if (p.data.action === 'preview') {
    return NextResponse.json(renderTemplate(t, sampleVars(ctx.store),
      { accent: p.data.accent || cfg.accent, fromName: p.data.fromName ?? cfg.fromName, storeName: ctx.store.name }));
  }
  // test send: owner/admin only, rate-limited, defaults to the signed-in user
  if (!['owner', 'admin'].includes(ctx.role))
    return NextResponse.json({ error: 'Owner/admin only.' }, { status: 403 });
  if (await sharedRateLimited(null, 'email-template-test', ctx.store.id, 10, 3600_000))
    return NextResponse.json({ error: 'Too many test emails. Try again later.' }, { status: 429 });
  // Test mail goes to the signed-in seller only (the button says
  // "Send test to me"): an arbitrary recipient turned this into a
  // store-branded spam/phishing sender with sample order data.
  // dec31-next117: 'send test to me' must mean a VERIFIED inbox. A
  // WhatsApp-signup account can carry an unverified given email —
  // mailing the arbitrary draft (subject/body/CTA) there was a
  // store-branded spam/phishing sender to a victim address.
  if (!(ctx.user as any).emailVerifiedAt)
    return NextResponse.json({ error: 'Test email ke liye pehle apna email verify karein — WhatsApp account par diya gaya email abhi verified nahi hai.' }, { status: 400 });
  const to = ctx.user.email.toLowerCase();
  // Send the current draft if given, without requiring a save first.
  const rendered = renderTemplate({ ...t, enabled: true }, sampleVars(ctx.store),
    { accent: p.data.accent || cfg.accent, fromName: p.data.fromName ?? cfg.fromName, storeName: ctx.store.name });
  const { sendMail } = await import('@/lib/mailer');
  const { logEmail } = await import('@/lib/store-mail');
  try {
    const r: any = await sendMail(to, `[Test] ${rendered.subject}`, rendered.html, rendered.text, { storeId: ctx.store.id });
    await logEmail(ctx.store.id, `test:${p.data.key}`, to, `[Test] ${rendered.subject}`, r?.dev ? 'dev' : 'sent');
    await logActivity(ctx.user.email, 'email_templates.test', `${slug} ${p.data.key} -> ${to}`);
    return NextResponse.json({ ok: true, to, dev: !!r?.dev, via: r?.via || 'platform', smtpConfigured: smtpConfigured() });
  } catch (e: any) {
    await logEmail(ctx.store.id, `test:${p.data.key}`, to, `[Test] ${rendered.subject}`, 'failed', e?.message || '');
    return NextResponse.json({ error: 'Test email could not be sent. Connect your store mail above, or check the server SMTP settings.' }, { status: 502 });
  }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const PUT=jsonRoute(PUTHandler);
export const POST=jsonRoute(POSTHandler);
