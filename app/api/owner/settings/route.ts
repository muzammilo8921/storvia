import {NextResponse} from 'next/server';
import {requireOwner, logActivity} from '@/lib/auth';
import {smtpConfigured,smtpDiagnostics,sendMail,mailErrorCode,mailErrorDetail} from '@/lib/mailer';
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
  if (body?.action === 'testEmail') {
    const to = String(body.to || owner.email).toLowerCase().trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return NextResponse.json({error:'Enter a valid email.'},{status:400});
    try {
      const r:any = await sendMail(to,'Storvia test email','<p>Storvia email is working. OTP codes will arrive like this.</p>','Storvia email is working.');
      return NextResponse.json({ok:true,sent:!!r.sent,via:r.via||'smtp',to,smtp:smtpDiagnostics()});
    } catch(e:any) {
      return NextResponse.json({ok:false,error:'Test email could not be sent.',mailError:mailErrorCode(e),mailDetail:mailErrorDetail(e),smtp:smtpDiagnostics()},{status:502});
    }
  }
  const result = await savePlatformSettings(body?.settings ?? body);
  if (!result.ok) return NextResponse.json({error: result.error}, {status: 400});
  await logActivity(owner.email, 'setting.save.batch', result.changed.join(','));
  return NextResponse.json({ok: true, settings: result.settings, changed: result.changed});
}
