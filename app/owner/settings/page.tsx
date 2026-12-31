import {requireOwner} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {getPlatformSettings} from '@/lib/owner-settings';
import {platformMailStatus} from '@/lib/platform-mail';
import {ownerProviderStatuses} from '@/lib/billing-server';
import {isOwnerEmail} from '@/lib/owner-role';
import {FEATURE_CATEGORIES} from '@/lib/features-catalog';
import {OwnerSettingsForm} from '@/components/owner-settings-form';
import {OwnerPaymentsSection, OwnerMailSection, OwnerOwnersSection, OwnerPasswordSection, OwnerIntegrationsSection, OwnerWhatsAppSection} from '@/components/owner-settings-sections';
import {platformIntegrationsStatus} from '@/lib/platform-integrations';
import {whatsappGatewayStatus} from '@/lib/whatsapp-gateway';
import {FeatureCenter} from '@/components/feature-center';
import {cronStatuses} from '@/lib/cron-jobs';import {OwnerCronSection} from '@/components/owner-cron';
import {OwnerSettingsNav} from '@/components/owner-settings-nav';

export const dynamic = 'force-dynamic';

/* Left tabs, plain words: what it is + its live status on the right,
   so the owner sees what needs attention without opening each tab. */
const TABS = [
  {id: 'general', label: 'General', icon: '⚙', hint: 'Site name, signups, maintenance'},
  {id: 'payments', label: 'Payments · Stripe', icon: '💳', hint: 'Subscription money — Stripe only'},
  {id: 'email', label: 'OTP · Email/WhatsApp', icon: '✉', hint: 'Email aur WhatsApp par OTP codes'},
  {id: 'owners', label: 'Owners', icon: '👤', hint: 'Who can open this panel'},
  {id: 'password', label: 'My password', icon: '🔐', hint: 'Change your owner password'},
  {id: 'integrations', label: 'Integrations', icon: '🔌', hint: 'Vercel, storage, site, backup — panel se'},
  {id: 'cron', label: 'Scheduled jobs', icon: '⏰', hint: 'Cron status, run now'},
  {id: 'features', label: 'Features', icon: '✨', hint: 'Indexed outcomes, tab wise'},
];

// dec30-next99: tab title follows the open settings tab (was the
// layout default "Owner overview" for all 8 tabs).
export async function generateMetadata({searchParams}: {searchParams: Promise<{tab?: string}>}) {
  const sp = await searchParams;
  const tab = TABS.find(t => t.id === sp.tab) || TABS[0];
  return {title: `${tab.label} settings`};
}

export default async function Page({searchParams}: {searchParams: Promise<{tab?: string; cat?: string; q?: string; f?: string; pinned?: string}>}) {
  const owner = await requireOwner();
  const sp = await searchParams;
  const tab = TABS.some(t => t.id === sp.tab) ? sp.tab! : 'general';
  const cat = FEATURE_CATEGORIES.some(c => c.id === sp.cat) ? sp.cat! : 'all';
  const [settings, mail, providers, ownerRows, integrations, cronJobs, whatsapp] = await Promise.all([
    getPlatformSettings(), platformMailStatus(),
    ownerProviderStatuses().then((ps: any[]) => ps.filter((x: any) => x.id === 'stripe')).catch(() => []),
    prisma.user.findMany({where: {role: 'OWNER'} as any,
      select: {id: true, name: true, email: true, status: true, emailVerifiedAt: true} as any,
      orderBy: {createdAt: 'asc'}}).catch(() => [] as any[]),
    platformIntegrationsStatus().catch(() => null),cronStatuses().catch(()=>[]),
    whatsappGatewayStatus().catch(() => null),
  ]);
  const owners = (ownerRows as any[]).map(u => ({
    id: u.id, name: u.name || '', email: u.email, status: u.status,
    verified: !!u.emailVerifiedAt, primary: isOwnerEmail(u.email)}));
  const connected = providers.filter((p: any) => p.connected).length;
  const status: Record<string, string> = {
    general: settings.maintenance === 'on' ? 'Paused' : 'Live',
    payments: connected ? 'Keys saved · Not tested' : 'Not set',
    email: `Email ${mail.configured ? 'on' : 'off'} · WhatsApp ${whatsapp?.configured ? 'on' : 'off'}`,
    owners: String(owners.length),
    password: '',
    integrations: [integrations?.vercel?.configured, integrations?.blob?.configured, integrations?.site?.siteUrl].filter(Boolean).length + '/3',
    cron: cronJobs.some((j:any)=>!j.secretConfigured)?'Secret missing':'OK',features: '1000 indexed',
  };
  return (
    <div className="set-shell">
      <OwnerSettingsNav tabs={TABS} tab={tab} status={status} />
      <div className="set-main">
        {tab === 'general' && <>
          <h1>General</h1>
          {/* Status lives once, in the left tabs — no duplicate chip row. */}
          <OwnerSettingsForm initial={settings} />
        </>}
        {tab === 'payments' && <><h1>Payments · Stripe</h1><p className="muted">Sirf Stripe — users apni Storvia subscription yahan se dete hain. Seller ke apne payment methods unke panel mein hain.</p><OwnerPaymentsSection initial={providers} /></>}
        {tab === 'email' && <><h1>OTP · Email/WhatsApp</h1><p className="muted">Users signup/login par Email ya WhatsApp code chun sakte hain. Dono yahin panel se set hote hain — redeploy nahi chahiye.</p><OwnerMailSection initial={mail} /><OwnerWhatsAppSection initial={whatsapp} /></>}
        {tab === 'owners' && <><h1>Owners</h1><p className="muted">Jo owner hai, wo ye panel khol sakta hai.</p><OwnerOwnersSection initial={owners} meEmail={owner?.email || ''} /></>}
        {tab === 'password' && <><h1>My password</h1><p className="muted">Email par code aayega, phir naya password set hoga. Sab sessions logout ho jayenge.</p><OwnerPasswordSection meEmail={owner?.email || ''} /></>}
        {tab === 'integrations' && <><h1>Integrations</h1><p className="muted">Owner integrations yahin panel se. Site/domain routing server setting se bhi bandha hai — panel value aur server value alag hon to routing server wali chalegi.</p><OwnerIntegrationsSection initial={integrations} /></>}
        {tab === 'features' && <><h1>Features</h1><p className="muted">Har feature apni jagah — Open se asli control khulta hai.</p><FeatureCenter audience="all" initialCat={cat} initialQ={sp.q || ''} initialFeature={sp.f || ''} initialPinned={sp.pinned || ''} /></>}
        {tab === 'cron' && <><h1>Scheduled jobs</h1><p className="muted">Har job ka schedule, last run aur Run now.</p><OwnerCronSection initial={cronJobs} /></>}
      </div>
    </div>
  );
}
