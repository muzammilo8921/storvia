import '../auth-glass.css';
import './support.css';
import Link from 'next/link';
import {prisma} from '@/lib/prisma';
import {getUser} from '@/lib/auth';
import {Logo} from '@/components/ui';
import {LogoutButton} from '@/components/forms';
import {SupportTickets} from '@/components/support-tickets';
import {GuestSupportForm} from '@/components/guest-support-form';
import {HelpSearch} from './help-search';
import {buildMetadata} from '@/lib/seo';
import {getPlatformSettings} from '@/lib/owner-settings';

export const metadata=buildMetadata({
  title:'Support',
  description:'Storvia help center: search answers, browse topics, or open a ticket — no login needed.',
  path:'/support',
});
export const dynamic='force-dynamic';

/* Help-center categories deep-link to the matching FAQ answer / guide. */
const CATEGORIES:[string,string,string][]=[
 ['Getting started','Create your store.','/faq#faq-how-do-i-create-my-store-on-storvia-'],
 ['Plans & billing','Free month, plans and paying.','/faq#faq-is-storvia-free-'],
 ['Store & themes','Themes and domains.','/faq#faq-can-i-change-how-my-store-looks-'],
 ['Orders & customers','Payments and discounts.','/faq#faq-how-do-my-customers-pay-me-'],
 ['Account & support','Login and codes.','/faq#faq-how-is-my-account-secured-'],
 ['Guides','Developer docs.','/docs'],
];

function StatusStrip({guest}:{guest?:boolean}){
  return <div className="inner-status">
    <span><span className="inner-dot" aria-hidden="true"/><b>Status:</b> Support open</span>
    {guest&&<span><b>Ticket:</b> no login needed</span>}
  </div>;
}

function Categories(){
  return <nav className="help-cats" aria-label="Help topics">
    {CATEGORIES.map(([title,sub,href])=>
      <Link key={title} className="help-cat" href={href}>
        <span style={{margin:0}}><b>{title}</b><span>{sub}</span></span><i aria-hidden="true">→</i>
      </Link>)}
  </nav>;
}

export default async function Page(){
  const user=await getUser();
  // Owner-configured public support email ('' until set in owner settings;
  // never default to a personal address). Suspended users cannot log in,
  // so tickets alone would leave "contact support" with no route.
  const supportEmail=user?'':(await getPlatformSettings()).supportEmail;

  if(!user)return <div className="auth-glass inner-shell">
    <header className="inner-header"><div className="inner-container inner-header-in"><Logo/>
      <div className="row">
        <Link className="btn secondary small" href="/login?next=%2Fsupport">Login</Link>
        <Link className="btn small" href="/signup">Sign up</Link>
      </div></div></header>
    <main className="inner-container inner-main">
      <section className="inner-panel">
        <p className="inner-eyebrow">Help center</p>
        <h1 className="inner-title">How can we help?</h1>
        <p className="inner-sub">Search answers, or open a ticket.</p>
        <HelpSearch/>
        <StatusStrip guest/>
      </section>

      <Categories/>

      <div className="help-cols">
        <section className="inner-panel" id="ticket" style={{scrollMarginTop:96}}>
          <h2>Open a ticket</h2>
          <p className="muted" style={{margin:'6px 0 0'}}>No login needed. Replies go to your email.</p>
          <GuestSupportForm/>
        </section>
        <div className="help-side">
          <section className="inner-panel">
            <h2>Already selling?</h2>
            <p className="muted">Log in for faster help.</p>
            <p><Link className="btn secondary small" href="/login?next=%2Fsupport">Login to open a ticket</Link></p>
          </section>
          <section className="inner-panel">
            <h2>Suspended or can’t log in?</h2>
            <p className="muted">A suspended account can’t log in or sign up again with the same email. {supportEmail
              ? <>Email <a className="inner-link" href={`mailto:${supportEmail}?subject=${encodeURIComponent('Storvia account suspended')}`}>{supportEmail}</a> from your account email and we’ll review it.</>
              : <>See the <Link className="inner-link" href="/faq#faq-my-account-is-suspended-what-do-i-do-">suspended-account answer</Link> in the FAQ.</>}</p>
          </section>
        </div>
      </div>

      <p className="inner-foot">
        <Link href="/faq">FAQ</Link>{' · '}<Link href="/docs">Guides</Link>{' · '}
        <Link href="/terms">Terms</Link>{' · '}<Link href="/privacy">Privacy</Link>{' · '}
        <Link href="/refund">Refund</Link>{' · '}<Link href="/accessibility">Accessibility</Link>
      </p>
    </main>
  </div>;

  const stores=await prisma.store.findMany({
    where:{OR:[{ownerId:user.id},{staff:{some:{email:user.email,status:'active'}}}]},
    select:{slug:true,name:true},orderBy:{name:'asc'},
  }).catch(()=>[]);

  return <div className="auth-glass inner-shell">
    <header className="inner-header"><div className="inner-container inner-header-in"><Logo/>
      <div className="row">
        <Link className="btn secondary small" href="/dashboard">Dashboard</Link>
        <span className="inner-email">{user.email}</span><LogoutButton/>
      </div></div></header>
    <main className="inner-container inner-main">
      <section className="inner-panel">
        <p className="inner-eyebrow">Help center</p>
        <h1 className="inner-title">Support</h1>
        <p className="inner-sub">Search answers, or open a ticket.</p>
        <HelpSearch/>
        <StatusStrip/>
      </section>
      <Categories/>
      <section style={{marginTop:22}} aria-label="Your tickets">
        <SupportTickets mode="user" stores={stores}/>
      </section>
    </main>
  </div>;
}
