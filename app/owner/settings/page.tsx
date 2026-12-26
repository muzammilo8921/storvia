import Link from 'next/link';
import {requireOwner} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {getPlatformSettings} from '@/lib/owner-settings';
import {platformMailStatus} from '@/lib/platform-mail';
import {ownerProviderStatuses} from '@/lib/billing-server';
import {isOwnerEmail} from '@/lib/owner-role';
import {FEATURE_CATEGORIES} from '@/lib/features-catalog';
import {OwnerSettingsForm} from '@/components/owner-settings-form';
import {OwnerPaymentsSection, OwnerMailSection, OwnerOwnersSection, OwnerPasswordSection, OwnerIntegrationsSection} from '@/components/owner-settings-sections';
import {platformIntegrationsStatus} from '@/lib/platform-integrations';
import {FeatureCenter} from '@/components/feature-center';
import {cronStatuses} from '@/lib/cron-jobs';import {OwnerCronSection} from '@/components/owner-cron';

export const dynamic = 'force-dynamic';

const chip = (ok: boolean): React.CSSProperties => ({
  display: 'inline-block', padding: '4px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700,
  background: ok ? 'rgba(34,197,94,.14)' : 'rgba(239,68,68,.14)', color: ok ? '#15803d' : '#b91c1c',
});

/* Left tabs, plain words: what it is + its live status on the right,
   so the owner sees what needs attention without opening each tab. */
const TABS = [
  {id: 'general', label: 'General', icon: '⚙', hint: 'Site name, signups, maintenance'},
  {id: 'payments', label: 'Payments · Stripe', icon: '💳', hint: 'Subscription money — Stripe only'},
  {id: 'email', label: 'Email / OTP', icon: '✉', hint: 'OTP codes bhejnay wali email'},
  {id: 'owners', label: 'Owners', icon: '👤', hint: 'Who can open this panel'},
  {id: 'password', label: 'My password', icon: '🔐', hint: 'Change your owner password'},
  {id: 'integrations', label: 'Integrations', icon: '🔌', hint: 'Vercel, storage, site — panel se'},
  {id: 'cron', label: 'Scheduled jobs', icon: '⏰', hint: 'Cron status, run now'},
  {id: 'features', label: 'Features', icon: '✨', hint: 'Indexed outcomes, tab wise'},
];

export default async function Page({searchParams}: {searchParams: Promise<{tab?: string; cat?: string}>}) {
  const owner = await requireOwner();
  const sp = await searchParams;
  const tab = TABS.some(t => t.id === sp.tab) ? sp.tab! : 'general';
  const cat = FEATURE_CATEGORIES.some(c => c.id === sp.cat) ? sp.cat! : 'all';
  const [settings, mail, providers, ownerRows, integrations, cronJobs] = await Promise.all([
    getPlatformSettings(), platformMailStatus(),
    ownerProviderStatuses().then((ps: any[]) => ps.filter((x: any) => x.id === 'stripe')).catch(() => []),
    prisma.user.findMany({where: {role: 'OWNER'} as any,
      select: {id: true, name: true, email: true, status: true, emailVerifiedAt: true} as any,
      orderBy: {createdAt: 'asc'}}).catch(() => [] as any[]),
    platformIntegrationsStatus().catch(() => null),cronStatuses().catch(()=>[]),
  ]);
  const owners = (ownerRows as any[]).map(u => ({
    id: u.id, name: u.name || '', email: u.email, status: u.status,
    verified: !!u.emailVerifiedAt, primary: isOwnerEmail(u.email)}));
  const connected = providers.filter((p: any) => p.connected).length;
  const status: Record<string, string> = {
    general: settings.maintenance === 'on' ? 'Paused' : 'Live',
    payments: connected ? 'Connected' : 'Not set',
    email: mail.configured ? 'On' : 'Off',
    owners: String(owners.length),
    password: '',
    integrations: [integrations?.vercel?.configured, integrations?.blob?.configured, integrations?.site?.siteUrl].filter(Boolean).length + '/3',
    cron: cronJobs.some((j:any)=>!j.secretConfigured)?'Secret missing':'OK',features: '1000 indexed',
  };
  return (
    <div className="set-shell">
      <aside className="set-side">
        <h2>Settings</h2>
        <p className="set-sub">Ek tab chunein — har setting apni jagah.</p>
        <nav className="set-nav" aria-label="Settings">
          {TABS.map(t => (
            <Link key={t.id} href={`/owner/settings?tab=${t.id}`}
              className={`set-link${tab === t.id ? ' on' : ''}`} aria-current={tab === t.id ? 'page' : undefined}>
              <span aria-hidden>{t.icon}</span>
              <span>{t.label}<small style={{display: 'block', fontWeight: 500, opacity: .65, fontSize: 11.5}}>{t.hint}</small></span>
              {status[t.id] && <span className="n">{status[t.id]}</span>}
            </Link>
          ))}
        </nav>
        {tab === 'features' && <>
        <div className="set-group">Feature categories</div>
        <nav className="set-nav" aria-label="Feature categories">
          {FEATURE_CATEGORIES.map(c => (
            <Link key={c.id} href={`/owner/settings?tab=features&cat=${c.id}`}
              className={`set-link${tab === 'features' && cat === c.id ? ' on' : ''}`}>
              <span aria-hidden>{c.icon}</span>{c.label}
            </Link>
          ))}
        </nav></>}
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
        {tab === 'payments' && <><h1>Payments · Stripe</h1><p className="muted">Sirf Stripe — users apni Storvia subscription yahan se dete hain. Seller ke apne payment methods unke panel mein hain.</p><OwnerPaymentsSection initial={providers} /></>}
        {tab === 'email' && <><h1>Email / OTP</h1><p className="muted">OTP codes is email se jate hain. Email ya app password yahin badlein — redeploy nahi chahiye.</p><OwnerMailSection initial={mail} /></>}
        {tab === 'owners' && <><h1>Owners</h1><p className="muted">Jo owner hai, wo ye panel khol sakta hai.</p><OwnerOwnersSection initial={owners} meEmail={owner?.email || ''} /></>}
        {tab === 'password' && <><h1>My password</h1><p className="muted">Email par code aayega, phir naya password set hoga. Sab sessions logout ho jayenge.</p><OwnerPasswordSection meEmail={owner?.email || ''} /></>}
        {tab === 'integrations' && <><h1>Integrations</h1><p className="muted">Owner integrations yahin panel se. Site/domain routing server setting se bhi bandha hai — panel value aur server value alag hon to routing server wali chalegi.</p><OwnerIntegrationsSection initial={integrations} /></>}
        {tab === 'features' && <><h1>Features</h1><p className="muted">Har feature apni jagah — Open se asli control khulta hai.</p><FeatureCenter audience="all" initialCat={cat} /></>}
        {tab === 'cron' && <><h1>Scheduled jobs</h1><p className="muted">Har job ka schedule, last run aur Run now.</p><OwnerCronSection initial={cronJobs} /></>}
      </div>
    </div>
  );
}
