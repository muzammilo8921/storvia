import {requireOwner} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {getPlatformSettings} from '@/lib/owner-settings';
import {platformMailStatus} from '@/lib/platform-mail';
import {ownerProviderStatuses} from '@/lib/billing-server';
import {isOwnerEmail} from '@/lib/owner-role';
import {OwnerSettingsForm} from '@/components/owner-settings-form';
import {OwnerPaymentsSection, OwnerMailSection, OwnerOwnersSection} from '@/components/owner-settings-sections';
import {SettingsHub} from '@/components/settings-hub';

export const dynamic = 'force-dynamic';

const chip = (ok: boolean): React.CSSProperties => ({
  display: 'inline-block', padding: '4px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700,
  background: ok ? 'rgba(34,197,94,.14)' : 'rgba(239,68,68,.14)', color: ok ? '#15803d' : '#b91c1c',
});

export default async function Page() {
  const owner = await requireOwner();
  const [settings, mail, providers, ownerRows] = await Promise.all([
    getPlatformSettings(), platformMailStatus(),
    ownerProviderStatuses().then((ps:any[])=>ps.filter((x:any)=>x.id==='stripe')).catch(() => []),
    prisma.user.findMany({where: {role: 'OWNER'} as any,
      select: {id: true, name: true, email: true, status: true, emailVerifiedAt: true} as any,
      orderBy: {createdAt: 'asc'}}).catch(() => [] as any[]),
  ]);
  const owners = (ownerRows as any[]).map(u => ({
    id: u.id, name: u.name || '', email: u.email, status: u.status,
    verified: !!u.emailVerifiedAt, primary: isOwnerEmail(u.email)}));
  const connected = providers.filter((p: any) => p.connected).length;
  return (
    <div style={{width: '100%', minWidth: 0}}>
      <h1>Settings</h1>
      <p className="muted">Everything for the platform, in one place.</p>
      <div style={{display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14}}>
        <span style={chip(settings.maintenance === 'off')}>
          {settings.maintenance === 'on' ? 'Maintenance' : 'Site live'}</span>
        <span style={chip(settings.signupOpen === 'on')}>
          {settings.signupOpen === 'on' ? 'Signups open' : 'Signups closed'}</span>
        <span style={chip(!!mail.configured)}>Email {mail.configured ? 'on' : 'off'}</span>
        <span style={chip(connected > 0)}>Stripe {connected? 'connected':'not connected'}</span>
        <span style={chip(true)}>{owners.length} owner{owners.length === 1 ? '' : 's'}</span>
      </div>

      <h2 style={{marginTop: 26}}>General</h2>
      <OwnerSettingsForm initial={settings} />
      <OwnerPaymentsSection initial={providers} />
      <OwnerMailSection initial={mail} />
      <OwnerOwnersSection initial={owners} meEmail={owner?.email || ''} />
      <SettingsHub />
    </div>
  );
}
