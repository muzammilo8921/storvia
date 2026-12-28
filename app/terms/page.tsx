import '../auth-glass.css';
import Link from 'next/link';
import {Logo} from '@/components/ui';
import {buildMetadata} from '@/lib/seo';

export const dynamic='force-static';
export const metadata=buildMetadata({title:'Terms',description:'Storvia terms, effective 26 December 2026: one store per account, free first month with everything included, then Growth Rs 1,499/month or Pro Rs 3,499/month in Settings → Billing.',path:'/terms'});

const SECTIONS:[string,string][]=[
 ['Your store','Each account can own one store. Being invited as staff to help with another store does not change that. You are responsible for your products, prices, orders, delivery and taxes. Keep your store information correct.'],
 ['Free month & plans','Every store starts with a free first month with everything included — one free month per email. Deleting your account and signing up again does not restart it: the free month resumes from its original start date and the end date does not move. After that a paid plan is required to keep selling (7-day grace period): Growth Rs 1,499/month or Pro Rs 3,499/month — identical features on both, Growth costs less. Buy or renew in Settings → Billing, the only billing route. Plan payment from Pakistan is not confirmed yet. There is no free-forever plan.'],
 ['Payments','You choose how customers pay you: cash on delivery and/or bank transfer, and/or online payment through your own connected provider (Safepay or PayFast for Pakistan sellers, or Stripe where your business country is supported — Stripe is not available to Pakistan-registered businesses). Online payments go through your provider account, under that provider’s terms and fees. You are responsible for collecting and refunding customer payments.'],
 ['Account safety','Keep your password private. Login codes are sent only to your email — never share them with anyone. Storvia will never ask for your password or code by email, WhatsApp, call or support ticket. Check the address bar spelling before signing in: lookalike sites copy our name to steal codes. Support can only change your account after you log in or reply from your account email.'],
 ['Fair use','Do not sell illegal products, spam customers, or try to access another store’s data. Stores that break these rules may be paused or removed, and the account may be suspended. If your account is suspended, contact support to restore access — a suspended account cannot sign up again with the same email.'],
 ['Your data','Your store data stays yours. If the free month or a plan ends without payment, your store is paused after the 7-day grace period — your data is kept for 90 days after the pause so you can return, then may be deleted.'],
];

export default function Page(){
 return <div className="auth-glass inner-shell">
  <header className="inner-header"><div className="inner-container inner-header-in"><Logo/>
   <div className="row">
    <Link className="btn secondary small" href="/login">Login</Link>
    <Link className="btn small" href="/signup">Start free month</Link>
   </div></div></header>
  <main className="inner-container inner-main">
   <section className="inner-panel">
    <h1 className="inner-title">Terms</h1>
    <p className="inner-sub">The rules for selling on Storvia. Effective <time dateTime="2026-12-26">26 December 2026</time>.</p>
    <div className="legal-layout">
     <nav className="legal-nav" aria-label="On this page">
     <a href="#your-store">Your store</a>
     <a href="#free-month-plans">Free month & plans</a>
     <a href="#payments">Payments</a>
     <a href="#account-safety">Account safety</a>
     <a href="#fair-use">Fair use</a>
     <a href="#your-data">Your data</a>
     </nav>
     <div className="legal-body">
      {SECTIONS.map(([title,body])=><section key={title} id={title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}>
       {/* Old #free-trial-plans links keep landing here. */}
       {title==='Free month & plans'&&<span id="free-trial-plans"/>}
       <h2>{title}</h2><p>{body}</p>
      </section>)}
     </div>
    </div>
   </section>
   <p className="inner-foot"><Link href="/terms" aria-current="page">Terms</Link>{' '}<Link href="/privacy">Privacy</Link>{' '}<Link href="/refund">Refund</Link>{' '}<Link href="/support">Support</Link>{' '}<Link href="/accessibility">Accessibility</Link></p>
  </main>
 </div>;
}
