import Link from 'next/link';
import {prisma} from '@/lib/prisma';
import {getUser} from '@/lib/auth';
import {Logo} from '@/components/ui';
import {LogoutButton} from '@/components/forms';
import {SupportTickets} from '@/components/support-tickets';import {GuestSupportForm} from '@/components/guest-support-form';
import {buildMetadata} from '@/lib/seo';
import {getPlatformSettings} from '@/lib/owner-settings';
export const metadata=buildMetadata({
  title:'Support',
  description:'Storvia support: answers before you start, and tickets for sellers.',
  path:'/support',
});
export const dynamic = 'force-dynamic';
export default async function Page() {
  const user = await getUser();
  // Owner-configured public support email ('' until set in owner settings;
  // never default to a personal address). Suspended users cannot log in,
  // so tickets alone would leave "contact support" with no route.
  const supportEmail = user ? '' : (await getPlatformSettings()).supportEmail;
  // Pre-sales visitors get real answers, not a dead login wall.
  if (!user) return <div>
    <header className="header"><div className="container header-in"><Logo/>
      <div className="row"><Link className="btn secondary small" href="/login?next=%2Fsupport">Login</Link>
      <Link className="btn small" href="/signup">Start free month</Link></div></div></header>
    <div className="container" style={{paddingTop: 40, paddingBottom: 60, maxWidth: 820}}>
      <h1 style={{margin: '0 0 6px', letterSpacing: -1}}>Storvia support</h1>
      <p className="muted">Free for 1 month, everything included. Growth Rs 1,499/month, Pro Rs 3,499/month.</p>
      <div className="grid" style={{gridTemplateColumns:'repeat(auto-fill,minmax(min(240px,100%),1fr))',margin:'24px 0'}}>
        <Link className="card" href="/faq"><b>FAQ</b>
          <p className="muted" style={{margin:'8px 0 0'}}>Plans, billing, payments and domains.</p></Link>
        <Link className="card" href="/#pricing"><b>Pricing</b>
          <p className="muted" style={{margin:'8px 0 0'}}>Everything included on every plan.</p></Link>
        <Link className="card" href="/docs"><b>Guides</b>
          <p className="muted" style={{margin:'8px 0 0'}}>Themes, sections and developer docs.</p></Link>
      </div>
      <GuestSupportForm/><p className="muted">Already selling? <Link href="/login?next=%2Fsupport" style={{color:'#65a30d',fontWeight:700}}>Log in to open a ticket</Link> — replies stay in your ticket thread.</p>
      <div className="card" style={{marginTop:24}}>
        <b>Suspended or can’t log in?</b>
        <p className="muted" style={{margin:'8px 0 0'}}>A suspended account can’t log in or sign up again with the same email. {supportEmail
          ? <>Email <a href={`mailto:${supportEmail}?subject=${encodeURIComponent('Storvia account suspended')}`} style={{color:'#65a30d',fontWeight:700}}>{supportEmail}</a> from your account email and we’ll review it.</>
          : <>See the <Link href="/faq#faq-my-account-is-suspended-what-do-i-do-" style={{color:'#65a30d',fontWeight:700}}>suspended-account answer</Link> in the FAQ.</>}</p>
      </div>
      <p className="muted" style={{marginTop:24}}>
        <Link href="/faq">FAQ</Link>{' · '}<Link href="/#pricing">Pricing</Link>{' · '}
        <Link href="/terms">Terms</Link>{' · '}<Link href="/accessibility">Accessibility</Link>{' · '}<Link href="/privacy">Privacy</Link></p>
    </div>
  </div>;
  const stores = await prisma.store.findMany({
    where: {OR: [{ownerId: user.id}, {staff: {some: {email: user.email, status: 'active'}}}]},
    select: {slug: true, name: true}, orderBy: {name: 'asc'},
  }).catch(() => []);
  return <div>
    <header className="header"><div className="container header-in"><Logo/>
      <div className="row"><Link className="btn secondary small" href="/dashboard">Dashboard</Link>
      <span className="muted">{user.email}</span><LogoutButton/></div></div></header>
    <div className="container" style={{paddingTop: 40, paddingBottom: 60}}>
      <h1 style={{margin: '0 0 6px', letterSpacing: -1}}>Storvia support</h1>
      <p className="muted">Open a ticket and we reply right here. Pick your store so we can help faster.</p>
      <SupportTickets mode="user" stores={stores}/>
    </div>
  </div>;
}
