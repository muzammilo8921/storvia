import {requireOwner} from '@/lib/auth';
import {smtpConfigured,smtpDiagnostics} from '@/lib/mailer';
import {getPlatformSettings, PLATFORM_OWNER_EMAIL} from '@/lib/owner-settings';
import {OwnerSettingsForm} from '@/components/owner-settings-form';
import {MailTestButton} from '@/components/mail-test-button';

export const dynamic = 'force-dynamic';

const chip = (ok: boolean): React.CSSProperties => ({
  display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700,
  background: ok ? 'rgba(34,197,94,.14)' : 'rgba(239,68,68,.14)', color: ok ? '#15803d' : '#b91c1c',
});

export default async function Page() {
  const owner = await requireOwner(); // layout already redirects non-owners
  const settings = await getPlatformSettings();
  const smtp = smtpConfigured();
  const smtpDiag = smtpDiagnostics();
  return (
    <div>
      <h1>System settings</h1>
      <p className="muted">Platform-wide settings, saved in the database. Maintenance mode, signup toggle and the announcement bar take effect immediately.</p>

      <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, maxWidth: 680, marginTop: 18}}>
        <div className="card"><span className="muted" style={{fontSize: 13}}>Platform owner</span>
          <p style={{margin: '6px 0 0', fontWeight: 700, wordBreak: 'break-all'}}>{PLATFORM_OWNER_EMAIL||'Not configured — set OWNER_EMAIL in server env'}</p>
          <span style={chip(!!owner)}>{owner ? 'You are OWNER' : 'Not owner'}</span></div>
        <div className="card"><span className="muted" style={{fontSize: 13}}>Email / OTP (SMTP)</span>
          <p style={{margin: '6px 0'}}><span style={chip(smtp)}>{smtp ? 'Configured' : 'Not configured'}</span></p>
          <span className="muted" style={{fontSize: 13}}>{smtpDiag.provider ? `Sending via ${smtpDiag.provider} as ${smtpDiag.mailFromEmail||''} — OTP mail bypasses Gmail SMTP.` : smtp ? `Sending via ${smtpDiag.host}:${smtpDiag.port} as ${smtpDiag.smtpUser||''} (pass length ${smtpDiag.passLength}).${smtpDiag.passLooksLikeAppPassword?'':' Warning: SMTP_PASS is not 16 characters, so it is not a Gmail App Password — EAUTH until fixed.'} If Gmail keeps rejecting (EAUTH), set BREVO_API_KEY + MAIL_FROM_EMAIL in Vercel Production (Brevo free 300/day, verify one sender email, no domain needed) and redeploy.` : 'Set BREVO_API_KEY + MAIL_FROM_EMAIL (free, recommended) or SMTP_HOST/SMTP_USER/SMTP_PASS in Vercel Production env and redeploy.'}</span><MailTestButton/></div>
        <div className="card"><span className="muted" style={{fontSize: 13}}>Site status</span>
          <p style={{margin: '6px 0'}}><span style={chip(settings.maintenance === 'off')}>{settings.maintenance === 'on' ? 'Maintenance' : 'Live'}</span>{' '}
          <span style={chip(settings.signupOpen === 'on')}>{settings.signupOpen === 'on' ? 'Signups open' : 'Signups closed'}</span></p></div>
      </div>

      <OwnerSettingsForm initial={settings} />

      <div className="card" style={{marginTop:18,maxWidth:680}}>
        <h3 style={{marginTop:0}}>Plan billing providers</h3>
        <p className="muted">Free 1 month, then Growth Rs 1,499 / Pro Rs 3,499. Keys go in server env
        (or encrypted storage) only — never in this page, chat, or the database in plain text.
        Hosted checkout only; card data never touches Storvia.</p>
        {[
          ['Safepay (Pakistan)','SAFEPAY_API_KEY + SAFEPAY_SECRET_KEY + SAFEPAY_WEBHOOK_SECRET',!!(process.env.SAFEPAY_API_KEY&&process.env.SAFEPAY_SECRET_KEY)],
          ['PayFast (Pakistan)','PAYFAST_MERCHANT_ID + PAYFAST_SECURED_KEY',!!(process.env.PAYFAST_MERCHANT_ID&&process.env.PAYFAST_SECURED_KEY)],
          ['Stripe (supported-country entity only)','STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET',!!process.env.STRIPE_SECRET_KEY],
          ['Bank transfer / manual','BILLING_MANUAL_INSTRUCTIONS',!!process.env.BILLING_MANUAL_INSTRUCTIONS],
        ].map(([name,env,ok])=>(
          <p key={name as string} style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
            <span><b>{name}</b><br/><span className="muted" style={{fontSize:13}}>{env}</span></span>
            <span style={chip(!!ok)}>{ok?'Keys set':'Not connected'}</span></p>
        ))}
        <p className="muted" style={{fontSize:13}}>Set keys in Vercel env, redeploy, then webhook + hosted checkout must be activated in code before sellers can pay online. Until then seller Billing shows manual payment only.</p>
      </div>

      <div className="card" style={{marginTop: 18, maxWidth: 680}}>
        <h3 style={{marginTop: 0}}>Server secrets (.env.local)</h3>
        <p className="muted">OTP and newsletter mail use SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM.
        Owner identity comes only from the OWNER_EMAIL server env var. These values live only in <b>.env.local</b> on the
        server/laptop, are never shown here, and must never be shared in chat. Change them in that file and restart the app.</p>
      </div>
    </div>
  );
}
