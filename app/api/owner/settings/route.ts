import {NextResponse} from 'next/server';
import {requireOwner, logActivity} from '@/lib/auth';
import {smtpConfigured,smtpDiagnostics} from '@/lib/mailer';
import {getPlatformSettings, savePlatformSettings, PLATFORM_OWNER_EMAIL} from '@/lib/owner-settings';

export const dynamic = 'force-dynamic';

/** Owner-only platform settings. Secrets are never returned — only whether
 *  SMTP is configured. */
export async function GET() {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({error: 'Owner only.'}, {status: 403});
  return NextResponse.json({
    ok: true,
    settings: await getPlatformSettings(),
    ownerEmail: PLATFORM_OWNER_EMAIL||owner.email,
    smtpConfigured: smtpConfigured(),
    smtp: smtpDiagnostics(),
  });
}

/** Body: {settings: {siteName?, supportEmail?, maintenance?, ...}}
 *  Saved as one validated transaction (replaces 5 sequential setting.save calls). */
export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({error: 'Owner only.'}, {status: 403});
  const body = await req.json().catch(() => null);
  const result = await savePlatformSettings(body?.settings ?? body);
  if (!result.ok) return NextResponse.json({error: result.error}, {status: 400});
  await logActivity(owner.email, 'setting.save.batch', result.changed.join(','));
  return NextResponse.json({ok: true, settings: result.settings, changed: result.changed});
}
