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
import {mailtoHref} from '@/lib/contact-links'; // dec30-next109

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

function StatusStrip({guest,email}:{guest?:boolean;email?:string}){
  return <div className="inner-status">
    <span>{guest?'No login needed · ticket anytime':'Ticket anytime'} · replies by email</span>
    <span>No set support hours or response time yet.</span>
    {email
      ?<span>Email: {mailtoHref(email)?<a className="inner-link support-mail" href={mailtoHref(email)!}>{email}</a>:email}</span>
      :<span>No direct support email yet — please use a ticket.</span>}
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
  const supportEmail=(await getPlatformSettings()).supportEmail;

  if(!user)return <div className="auth-glass inner-shell">
    <header className="inner-header"><div className="inner-container inner-header-in"><Logo/>
      <div className="row">
        <Link className="btn secondary small" href="/login?next=%2Fsupport">Login</Link>
        <Link className="btn small" href="/signup">Start free month</Link>
      </div></div></header>
    <main className="inner-container inner-main">
      <section className="inner-panel">
        <p className="inner-eyebrow">Help center</p>
        <h1 className="inner-title">How can we help?</h1>
        <p className="inner-sub">Search answers, or open a ticket.</p>
        <HelpSearch/>
        <StatusStrip guest email={supportEmail}/>
      </section>

      {/* Human position: the ticket form right under search — someone
          who came to contact support should not scroll past six topic
          cards first. Topics stay below for self-help. */}
      <p className="suspended-note">Suspended or can’t log in? {supportEmail
        ? <>Email {mailtoHref(supportEmail,'Storvia account suspended')?<a className="inner-link" href={mailtoHref(supportEmail,'Storvia account suspended')!}>{supportEmail}</a>:supportEmail} from your account email.</>
        : <>See the <Link className="inner-link" href="/faq#faq-my-account-is-suspended-what-do-i-do-">suspended-account answer</Link>.</>}</p>

      <div className="help-cols">
        <section className="inner-panel" id="ticket" style={{scrollMarginTop:80}}>
          <h2>Open a ticket</h2>
          <p className="muted" style={{margin:'8px 0 0'}}>Account changes need login, or a reply from your account email.</p>
          <GuestSupportForm/>
        </section>
      </div>

      <Categories/>

      <p className="inner-foot">
        <Link href="/faq">FAQ</Link>{' '}<Link href="/docs">Developer docs</Link>{' '}
        <Link href="/terms">Terms</Link>{' '}<Link href="/privacy">Privacy</Link>{' '}
        <Link href="/refund">Refund</Link>{' '}<Link href="/accessibility">Accessibility</Link>
      </p>
    </main>
  </div>;

  const stores=await prisma.store.findMany({
    where:{OR:[{ownerId:user.id},{staff:{some:{email:(user as any).emailVerifiedAt?user.email:'\u0000unverified',status:'active'}}}]}, // next116: unverified claimed email lists no staff stores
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
        <StatusStrip email={supportEmail}/>
      </section>
      <section id="ticket" style={{marginTop:24,scrollMarginTop:96}} aria-label="Your tickets">
        <SupportTickets mode="user" stores={stores}/>
      </section>
      <Categories/>
    </main>
  </div>;
}
