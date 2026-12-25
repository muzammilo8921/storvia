import Link from 'next/link';
import {requireStore} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {parseStoreSettings} from '@/lib/store-settings';
import {getStoreMail} from '@/lib/store-mail';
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
      select: {provider: true, status: true}}).catch(() => [] as any[]),
    getStoreMail(ctx.store.id).catch(() => null),
    (prisma as any).apiKey?.count?.({where: {storeId: ctx.store.id}}).catch(() => 0) ?? 0,
  ]);
  const mail: any = mailRow; const mailOk = !!mail && (mail.hasPassword || mail.provider !== 'smtp');
  const pixels = ['metaPixelId', 'tiktokPixelId', 'gaId', 'gtmId'].filter(k => s[k]).length;
  const base = `/dashboard/${storeSlug}`;
  const cards = [
    {icon: '💳', title: 'Payment methods', ok: payments.length > 0,
     line: payments.length ? `${payments.length} method laga hai — ${payments.map((p: any) => p.provider).join(', ')}`
       : 'Abhi koi online method nahi. Country ke hisab se list se chunein.',
     href: `${base}/settings/payments`, btn: 'Add / manage'},
    {icon: '✉', title: 'Store email', ok: mailOk,
     line: mailOk ? `Order emails ${mail.username || mail.fromEmail || 'apni email'} se jati hain.`
       : 'Apni email lagayein, order emails usi se jayengi.',
     href: `${base}/settings/notifications`, btn: mailOk ? 'Manage' : 'Connect'},
    {icon: '🎯', title: 'Pixels & analytics', ok: pixels > 0,
     line: pixels ? `${pixels} pixel laga hai (Meta/TikTok/GA4/GTM).` : 'Meta, TikTok, GA4, GTM — ID paste karein, bas.',
     href: `${base}/settings`, btn: 'Manage'},
    {icon: '💬', title: 'WhatsApp', ok: !!s.whatsapp,
     line: s.whatsapp ? `WhatsApp button ${s.whatsapp} par khulta hai.` : 'Number lagayein, store par WhatsApp button aa jayega.',
     href: `${base}/settings`, btn: 'Manage'},
    {icon: '🌐', title: 'Custom domain', ok: !!s.customDomain,
     line: s.customDomain ? `${s.customDomain} — ${s.domainStatus || 'pending'}` : 'Apna domain lagayein, SSL khud lag jayega.',
     href: `${base}/settings/domains`, btn: 'Manage'},
    {icon: '🔑', title: 'API & webhooks', ok: apiKeys > 0,
     line: apiKeys ? `${apiKeys} API key bani hai.` : 'Developer ke liye API key aur webhooks yahin se.',
     href: `${base}/settings/developer`, btn: 'Manage'},
  ];
  const chip = (ok: boolean): React.CSSProperties => ({
    display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700,
    background: ok ? 'rgba(34,197,94,.14)' : 'rgba(239,68,68,.14)', color: ok ? '#15803d' : '#b91c1c'});
  return <div>
    <h1>Integrations</h1>
    <p className="muted">Sab kuch yahin panel se lagega — coding nahi chahiye.</p>
    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(260px,100%),1fr))', gap: 12, marginTop: 16}}>
      {cards.map(c => (
        <section key={c.title} className="card" style={{margin: 0}}>
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8}}>
            <b>{c.icon} {c.title}</b>
            <span style={chip(c.ok)}>{c.ok ? 'Connected' : 'Not set'}</span>
          </div>
          <p className="muted" style={{fontSize: 13, margin: '8px 0 12px'}}>{c.line}</p>
          <Link className="btn small" href={c.href}>{c.btn}</Link>
        </section>
      ))}
    </div>
  </div>;
}
