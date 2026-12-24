import Link from 'next/link';
import {requireOwner} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {getPlatformSettings} from '@/lib/owner-settings';
import {platformMailStatus} from '@/lib/platform-mail';
import {ownerProviderStatuses} from '@/lib/billing-server';
import {isOwnerEmail} from '@/lib/owner-role';
import {FEATURE_CATEGORIES} from '@/lib/features-catalog';
import {OwnerSettingsForm} from '@/components/owner-settings-form';
import {OwnerPaymentsSection, OwnerMailSection, OwnerOwnersSection} from '@/components/owner-settings-sections';
import {FeatureCenter} from '@/components/feature-center';

export const dynamic = 'force-dynamic';

const chip = (ok: boolean): React.CSSProperties => ({
  display: 'inline-block', padding: '4px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700,
  background: ok ? 'rgba(34,197,94,.14)' : 'rgba(239,68,68,.14)', color: ok ? '#15803d' : '#b91c1c',
});

const TABS = [
  {id: 'general', label: 'General', icon: '⚙'},
  {id: 'payments', label: 'Payments · Stripe', icon: '💳'},
  {id: 'email', label: 'Email / OTP', icon: '✉'},
  {id: 'owners', label: 'Owners', icon: '👤'},
  {id: 'features', label: 'Features · 1000', icon: '✨'},
];

export default async function Page({searchParams}: {searchParams: Promise<{tab?: string; cat?: string}>}) {
  const owner = await requireOwner();
  const sp = await searchParams;
  const tab = TABS.some(t => t.id === sp.tab) ? sp.tab! : 'general';
  const cat = FEATURE_CATEGORIES.some(c => c.id === sp.cat) ? sp.cat! : 'all';
  const [settings, mail, providers, ownerRows] = await Promise.all([
    getPlatformSettings(), platformMailStatus(),
    ownerProviderStatuses().then((ps: any[]) => ps.filter((x: any) => x.id === 'stripe')).catch(() => []),
    prisma.user.findMany({where: {role: 'OWNER'} as any,
      select: {id: true, name: true, email: true, status: true, emailVerifiedAt: true} as any,
      orderBy: {createdAt: 'asc'}}).catch(() => [] as any[]),
  ]);
  const owners = (ownerRows as any[]).map(u => ({
    id: u.id, name: u.name || '', email: u.email, status: u.status,
    verified: !!u.emailVerifiedAt, primary: isOwnerEmail(u.email)}));
  const connected = providers.filter((p: any) => p.connected).length;
  return (
    <div className="set-shell">
      <aside className="set-side">
        <h2>Settings</h2>
        <p className="set-sub">Platform ki har setting, tab wise.</p>
        <nav className="set-nav" aria-label="Settings">
          {TABS.map(t => (
            <Link key={t.id} href={`/owner/settings?tab=${t.id}`}
              className={`set-link${tab === t.id ? ' on' : ''}`} aria-current={tab === t.id ? 'page' : undefined}>
              <span aria-hidden>{t.icon}</span>{t.label}
            </Link>
          ))}
        </nav>
        <div className="set-group">Features · 1000</div>
        <nav className="set-nav" aria-label="Feature categories">
          {FEATURE_CATEGORIES.map(c => (
            <Link key={c.id} href={`/owner/settings?tab=features&cat=${c.id}`}
              className={`set-link${tab === 'features' && cat === c.id ? ' on' : ''}`}>
              <span aria-hidden>{c.icon}</span>{c.label}<span className="n">40</span>
            </Link>
          ))}
        </nav>
      </aside>
      <div className="set-main">
        {tab === 'general' && <>
          <h1>General</h1>
          <div style={{display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0 18px'}}>
            <span style={chip(settings.maintenance === 'off')}>{settings.maintenance === 'on' ? 'Maintenance' : 'Site live'}</span>
            <span style={chip(settings.signupOpen === 'on')}>{settings.signupOpen === 'on' ? 'Signups open' : 'Signups closed'}</span>
            <span style={chip(!!mail.configured)}>Email {mail.configured ? 'on' : 'off'}</span>
            <span style={chip(connected > 0)}>Stripe {connected ? 'connected' : 'not connected'}</span>
            <span style={chip(true)}>{owners.length} owner{owners.length === 1 ? '' : 's'}</span>
          </div>
          <OwnerSettingsForm initial={settings} />
        </>}
        {tab === 'payments' && <><h1>Payments</h1><OwnerPaymentsSection initial={providers} /></>}
        {tab === 'email' && <><h1>Email / OTP</h1><OwnerMailSection initial={mail} /></>}
        {tab === 'owners' && <><h1>Owners</h1><OwnerOwnersSection initial={owners} meEmail={owner?.email || ''} /></>}
        {tab === 'features' && <><h1>Features</h1><FeatureCenter key={cat} audience="all" initialCat={cat} /></>}
      </div>
    </div>
  );
}
