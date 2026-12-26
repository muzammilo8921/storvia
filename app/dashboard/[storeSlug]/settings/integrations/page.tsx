import Link from 'next/link';
import {requireStore} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {parseStoreSettings} from '@/lib/store-settings';
import {getStoreMail} from '@/lib/store-mail';
import {connectionLabel} from '@/lib/human-status';
export const dynamic = 'force-dynamic';

/* Seller integrations — sab yahin panel se, coding nahi.
   Har card live halat dikhata hai aur seedha usi setting par le jata hai. */
export default async function Page({params}: {params: Promise<{storeSlug: string}>}) {
  const {storeSlug} = await params;
  const ctx = await requireStore(storeSlug); if (!ctx) return null;
  if (!['owner', 'admin'].includes(ctx.role))
    return <div><h1>Integrations</h1><p className="muted">Integrations store owner/admin hi laga sakta hai.</p></div>;
  const s: any = parseStoreSettings(ctx.store.settings);
  const [payments, mailRow, apiKeys] = await Promise.all([
    prisma.storePaymentConnection.findMany({where: {storeId: ctx.store.id},
      select: {provider: true, status: true, lastVerifiedAt: true}}).catch(() => [] as any[]),
    getStoreMail(ctx.store.id).catch(() => null),
    (prisma as any).apiKey?.count?.({where: {storeId: ctx.store.id}}).catch(() => 0) ?? 0,
  ]);
  const mail: any = mailRow; const mailOk = !!mail && (mail.hasPassword || mail.provider !== 'smtp');
  const pixels = ['metaPixelId', 'tiktokPixelId', 'gaId', 'gtmId'].filter(k => s[k]).length;
  const base = `/dashboard/${storeSlug}`;
  const payVerified = payments.filter((p: any) => p.lastVerifiedAt).length;
  // "Connected" only when EVERY saved method is verified — one verified
  // method must not cover an untested second one.
  const payOk = payments.length && payVerified === payments.length
    ? payments.map((p: any) => p.lastVerifiedAt).sort().pop() : null;
  const cards = [
    {icon: '💳', title: 'Payment methods',
     state: connectionLabel({set: payments.length > 0, lastOkAt: payOk}),
     next: payments.length && !payOk ? `Next: ${payVerified} of ${payments.length} verified — run Test in Payments / place a small test order for the rest.` : '',
     line: payments.length ? `${payments.length} method laga hai — ${payments.map((p: any) => p.provider).join(', ')}`
       : 'Abhi koi online method nahi. Country ke hisab se list se chunein.',
     href: `${base}/settings/payments`, btn: 'Add / manage'},
    {icon: '✉', title: 'Store email',
     state: connectionLabel({set: mailOk, lastOkAt: mail?.lastVerifiedAt}),
     next: mailOk && !mail?.lastVerifiedAt ? 'Next: send yourself a test email from Notifications.' : '',
     line: mailOk ? `Order emails ${mail.username || mail.fromEmail || 'apni email'} se jati hain.`
       : 'Apni email lagayein, order emails usi se jayengi.',
     href: `${base}/settings/notifications`, btn: mailOk ? 'Manage' : 'Connect'},
    {icon: '🎯', title: 'Pixels & analytics',
     state: connectionLabel({set: pixels > 0}),
     next: pixels ? 'Next: open your store and check the pixel tool sees a visit.' : '',
     line: pixels ? `${pixels} pixel laga hai (Meta/TikTok/GA4/GTM).` : 'Meta, TikTok, GA4, GTM — ID paste karein, bas.',
     href: `${base}/settings`, btn: 'Manage'},
    {icon: '💬', title: 'WhatsApp',
     state: connectionLabel({set: !!s.whatsapp}),
     next: s.whatsapp ? 'Next: open your store and tap the WhatsApp button once.' : '',
     line: s.whatsapp ? `WhatsApp button ${s.whatsapp} par khulta hai.` : 'Number lagayein, store par WhatsApp button aa jayega.',
     href: `${base}/settings`, btn: 'Manage'},
    {icon: '🌐', title: 'Custom domain',
     state: s.customDomain && (s.domainStatus === 'active' || s.domainStatus === 'verified')
       ? {label: s.domainVerifiedAt ? `Connected · last ok ${new Date(s.domainVerifiedAt).toLocaleDateString(undefined,{day:'numeric',month:'short'})}` : 'Connected · domain live', tone: 'ok' as const}
       : connectionLabel({set: !!s.customDomain}),
     next: s.customDomain && s.domainStatus !== 'active' ? 'Next: finish the DNS steps in Domains — pending is not live yet.' : '',
     line: s.customDomain ? `${s.customDomain} — ${s.domainStatus || 'pending'}` : 'Apna domain lagayein, SSL khud lag jayega.',
     href: `${base}/settings/domains`, btn: 'Manage'},
    {icon: '🔑', title: 'API & order updates',
     state: connectionLabel({set: apiKeys > 0}),
     next: apiKeys ? 'Next: make one test call from Developer.' : '',
     line: apiKeys ? `${apiKeys} API key bani hai.` : 'Developer ke liye API key aur order updates yahin se.',
     href: `${base}/settings/developer`, btn: 'Manage'},
  ];
  const chip = (tone: string): React.CSSProperties => ({
    display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
    background: tone === 'ok' ? 'rgba(34,197,94,.14)' : tone === 'warn' ? 'rgba(245,158,11,.16)' : 'rgba(239,68,68,.12)',
    color: tone === 'ok' ? '#15803d' : tone === 'warn' ? '#92400e' : '#b91c1c'});
  return <div>
    <h1>Integrations</h1>
    <p className="muted">Sab kuch yahin panel se lagega — coding nahi chahiye.
      “Connected” sirf tab likha hai jab test asal mein kamyab hua ho; warna “Set · Not tested”.</p>
    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(260px,100%),1fr))', gap: 12, marginTop: 16}}>
      {cards.map(c => (
        <section key={c.title} className="card" style={{margin: 0}}>
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8}}>
            <b>{c.icon} {c.title}</b>
            <span style={chip(c.state.tone)}>{c.state.label}</span>
          </div>
          <p className="muted" style={{fontSize: 13, margin: '8px 0 4px'}}>{c.line}</p>
          {c.next && <p style={{fontSize: 13, margin: '0 0 10px', fontWeight: 600}}>{c.next}</p>}
          <Link className="btn small" style={{minHeight: 44, display: 'inline-flex', alignItems: 'center'}} href={c.href}>{c.btn}</Link>
        </section>
      ))}
    </div>
  </div>;
}
