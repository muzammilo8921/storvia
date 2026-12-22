import {requireOwner} from '@/lib/auth';
import {smtpConfigured} from '@/lib/mailer';
import {getPlatformSettings, PLATFORM_OWNER_EMAIL} from '@/lib/owner-settings';
import {OwnerSettingsForm} from '@/components/owner-settings-form';

export const dynamic = 'force-dynamic';

const chip = (ok: boolean): React.CSSProperties => ({
  display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700,
  background: ok ? 'rgba(34,197,94,.14)' : 'rgba(239,68,68,.14)', color: ok ? '#15803d' : '#b91c1c',
});

export default async function Page() {
  const owner = await requireOwner(); // layout already redirects non-owners
  const settings = await getPlatformSettings();
  const smtp = smtpConfigured();
  return (
    <div>
      <h1>System settings</h1>
      <p className="muted">Platform-wide settings, saved in the database. Maintenance mode, signup toggle and the announcement bar take effect immediately.</p>

      <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, maxWidth: 680, marginTop: 18}}>
        <div className="card"><span className="muted" style={{fontSize: 13}}>Platform owner</span>
          <p style={{margin: '6px 0 0', fontWeight: 700, wordBreak: 'break-all'}}>{PLATFORM_OWNER_EMAIL}</p>
          <span style={chip(!!owner)}>{owner ? 'You are OWNER' : 'Not owner'}</span></div>
        <div className="card"><span className="muted" style={{fontSize: 13}}>Email / OTP (SMTP)</span>
          <p style={{margin: '6px 0'}}><span style={chip(smtp)}>{smtp ? 'Configured' : 'Not configured'}</span></p>
          <span className="muted" style={{fontSize: 13}}>{smtp ? 'OTP + newsletter mail will send.' : 'Set SMTP_* in .env.local — mail is only logged until then.'}</span></div>
        <div className="card"><span className="muted" style={{fontSize: 13}}>Site status</span>
          <p style={{margin: '6px 0'}}><span style={chip(settings.maintenance === 'off')}>{settings.maintenance === 'on' ? 'Maintenance' : 'Live'}</span>{' '}
          <span style={chip(settings.signupOpen === 'on')}>{settings.signupOpen === 'on' ? 'Signups open' : 'Signups closed'}</span></p></div>
      </div>

      <OwnerSettingsForm initial={settings} />

      <div className="card" style={{marginTop: 18, maxWidth: 680}}>
        <h3 style={{marginTop: 0}}>Server secrets (.env.local)</h3>
        <p className="muted">OTP and newsletter mail use SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM.
        Owner access uses OWNER_EMAIL ({PLATFORM_OWNER_EMAIL}). These values live only in <b>.env.local</b> on the
        server/laptop, are never shown here, and must never be shared in chat. Change them in that file and restart the app.</p>
      </div>
    </div>
  );
}
