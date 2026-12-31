import Link from 'next/link';
import {requireStore} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {parseStoreSettings} from '@/lib/store-settings';
import {getStoreMail} from '@/lib/store-mail';
import {connectionLabel} from '@/lib/human-status';
import {hasApp} from '@/lib/apps';
import {whatsappTruth} from '@/lib/whatsapp';
import {metaStatus} from '@/lib/meta-pixel';
import {PIXEL_FIELDS} from '@/lib/pixel-ids';
export const dynamic = 'force-dynamic';
export const metadata={title:'Integrations'}; // dec30-next99 own tab title (was layout default)

/* Seller integrations — sab yahin panel se, coding nahi.
   Har card live halat dikhata hai aur seedha usi setting par le jata hai. */
export default async function Page({params}: {params: Promise<{storeSlug: string}>}) {
  const {storeSlug} = await params;
  const ctx = await requireStore(storeSlug); if (!ctx) return null;
  if (!['owner', 'admin'].includes(ctx.role))
    return <div><h1>Integrations</h1><p className="muted">Only the store owner/admin can manage integrations.</p></div>;
  const s: any = parseStoreSettings(ctx.store.settings);
  const [payments, mailRow, apiKeys] = await Promise.all([
    prisma.storePaymentConnection.findMany({where: {storeId: ctx.store.id},
      select: {provider: true, status: true, lastVerifiedAt: true}}).catch(() => [] as any[]),
    getStoreMail(ctx.store.id).catch(() => null),
    (prisma as any).apiKey?.count?.({where: {storeId: ctx.store.id}}).catch(() => 0) ?? 0,
  ]);
  const mail: any = mailRow; const mailOk = !!mail && (mail.hasPassword || mail.provider !== 'smtp');
  // Only IDs that pass the storefront loader's own validators count —
  // a malformed saved ID never loads, so it is not "set up".
  const pixelSet = PIXEL_FIELDS.filter(f => f.valid(s[f.key])).map(f => f.key);
  const pixels = pixelSet.length;
  const meta = metaStatus(s);
  const otherPixels = pixelSet.filter(k => k !== 'metaPixelId').length;
  const wa = whatsappTruth(s, hasApp(ctx.store as any, 'whatsapp'));
  const base = `/dashboard/${storeSlug}`;
  const payVerified = payments.filter((p: any) => p.lastVerifiedAt).length;
  // "Connected" only when EVERY saved method is verified — one verified
  // method must not cover an untested second one.
  const payOk = payments.length && payVerified === payments.length
    ? payments.map((p: any) => p.lastVerifiedAt).sort().pop() : null;
  const cards = [
    {icon: '💳', title: 'Payment methods',
     state: connectionLabel({set: payments.length > 0, lastOkAt: payOk}),
     next: payments.length && !payOk ? `Next: ${payVerified} of ${payments.length} verified — run Test in Payments, or place a small test order, for the rest.` : '',
     line: payments.length ? `${payments.length} method${payments.length===1?'':'s'} set up — ${payments.map((p: any) => p.provider).join(', ')}`
       : 'No online method yet. Pick one for your country.',
     href: `${base}/settings/payments`, btn: 'Add / manage'},
    {icon: '✉', title: 'Store email',
     state: connectionLabel({set: mailOk, lastOkAt: mail?.lastVerifiedAt}),
     next: mailOk && !mail?.lastVerifiedAt ? 'Next: send yourself a test email from Notifications.' : '',
     line: mailOk ? `Order emails are sent from ${mail.username || mail.fromEmail || 'your email'}.`
       : 'Connect your email — order emails will be sent from it.',
     href: `${base}/settings/notifications`, btn: mailOk ? 'Manage' : 'Connect'},
    {icon: '🎯', title: 'Pixels & analytics',
     // Meta "verified" only when Meta accepted the pixel+token pair
     // (metaVerifiedAt); other pixels are set-but-untested, never covered
     // by Meta's verification.
     state: meta.verified && !otherPixels
       ? {label: `Meta verified${meta.verifiedAt ? ` · ${new Date(meta.verifiedAt).toLocaleDateString(undefined,{day:'numeric',month:'short'})}` : ''}`, tone: 'ok' as const}
       : connectionLabel({set: pixels > 0}),
     next: pixels && !(meta.verified && !otherPixels) ? 'Next: open your store and check the pixel tool sees a visit.' : '',
     line: !pixels ? 'Meta, TikTok, GA4, GTM — just paste the ID.'
       : [meta.connected ? `Meta ${meta.verified ? 'verified with Meta' : 'set · not tested'}` : '',
          otherPixels ? `${otherPixels} other pixel${otherPixels===1?'':'s'} set · not tested` : '']
         .filter(Boolean).join(' · ') + '.',
     href: `${base}/settings#settings-meta-pixel`, btn: 'Manage'},
    {icon: '💬', title: 'WhatsApp',
     // True state: button needs the app installed AND a usable number
     // (phone fallback counts). Door = the full button editor in Apps;
     // the General number field writes the same number (canonical home
     // still to be decided — neither door is removed here).
     state: {label: wa.label, tone: wa.tone},
     next: wa.next,
     line: wa.line,
     href: `${base}/apps#app-whatsapp`, btn: wa.installed ? 'Manage in Apps' : 'Install in Apps'},
    {icon: '🌐', title: 'Custom domain',
     // Only 'live' serves the store; 'verified' = DNS proven, hosting/SSL
     // not attached yet — never label it Connected/live.
     state: s.customDomain && s.domainStatus === 'live'
       ? {label: 'Connected · domain live', tone: 'ok' as const}
       : s.customDomain && s.domainStatus === 'verified'
       ? {label: 'DNS verified · not live yet', tone: 'warn' as const}
       : connectionLabel({set: !!s.customDomain}),
     next: s.customDomain && s.domainStatus !== 'live' ? 'Next: finish the steps in Domains — verified/pending is not live yet.' : '',
     line: s.customDomain ? `${s.customDomain} — ${s.domainStatus || 'pending'}` : 'Connect your own domain in Domains.',
     href: `${base}/settings/domains`, btn: 'Manage'},
    {icon: '🔑', title: 'API & order updates',
     state: connectionLabel({set: apiKeys > 0}),
     next: apiKeys ? 'Next: make one test call from Developer.' : '',
     line: apiKeys ? `${apiKeys} API key${apiKeys===1?'':'s'} created.` : 'API keys and order updates for your developer, right here.',
     href: `${base}/settings/developer`, btn: 'Manage'},
  ];
  const chip = (tone: string): React.CSSProperties => ({
    display: 'inline-block', padding: '8px 16px', borderRadius: 999, fontSize: 13, fontWeight: 700, maxWidth: '100%', overflowWrap: 'anywhere', textAlign: 'center',
    background: tone === 'ok' ? 'rgba(34,197,94,.14)' : tone === 'warn' ? 'rgba(245,158,11,.16)' : 'rgba(239,68,68,.12)',
    color: tone === 'ok' ? '#15803d' : tone === 'warn' ? '#92400e' : '#b91c1c'});
  return <div>
    <h1>Integrations</h1>
    <p className="muted">Everything is set up from this panel — no coding.
      “Connected” is only shown when a real test succeeded; otherwise “Set · Not tested”.</p>
    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(260px,100%),1fr))', gap: 16, marginTop: 16}}>
      {cards.map(c => (
        <section key={c.title} className="card" style={{margin: 0}}>
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
            <b>{c.icon} {c.title}</b>
            <span style={chip(c.state.tone)}>{c.state.label}</span>
          </div>
          <p className="muted" style={{fontSize: 13, margin: '8px 0'}}>{c.line}</p>
          {c.next && <p style={{fontSize: 13, margin: '0 0 16px', fontWeight: 600}}>{c.next}</p>}
          <Link className="btn small" style={{minHeight: 48, display: 'inline-flex', alignItems: 'center'}} href={c.href}>{c.btn}</Link>
        </section>
      ))}
    </div>
  </div>;
}
