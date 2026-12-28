import '../auth-glass.css';
import Link from 'next/link';
import {Logo} from '@/components/ui';
import {buildMetadata} from '@/lib/seo';

export const dynamic='force-static';
export const metadata=buildMetadata({
 title:'Privacy',
 description:'Effective 26 December 2026. How Storvia handles your data: account and store data, customer orders processed for sellers, payments, cookies, sharing, retention and your rights.',
 path:'/privacy',
});

// Platform privacy page (sellers + visitors). Each seller's own storefront
// privacy policy for their shoppers lives at /s/<store>/policies/privacy-policy.
const SECTIONS:[string,string][]=[
 ['What we collect','Your account email and name, your store details (name, products, prices, settings), and the orders, customers and subscribers your store receives. Login codes are emailed to you and stored only as hashes; passwords are hashed, never stored in plain text.'],
 ['How we use it','To run your store and dashboard, send login codes and store emails, take plan payments, prevent abuse (for example one free month per email — deleting and recreating an account does not restart it — and one store per account), and answer support tickets. We never sell your personal information.'],
 ['Your customers','When someone orders from your store, we process their name, contact and delivery details only to run your store for you. You are responsible for how you use your customers’ data; your storefront shows your own privacy policy, which you can edit in your dashboard.'],
 ['Payments','Plan payment from Pakistan is not confirmed yet. When plan payment is available (Growth Rs 1,499/month or Pro Rs 3,499/month after your free first month, in Settings → Billing), it and your customers’ online payments go through the connected payment provider. Payment details are entered on the provider’s page — Storvia does not store card numbers.'],
 ['Cookies & local storage','We use a login cookie to keep you signed in, a language cookie (English/Urdu), and browser storage for things like your cart and theme drafts. Store owners may add their own Meta/TikTok/Google pixels to their storefront; those providers’ policies then apply on that store.'],
 ['Who we share with','Only the services needed to run Storvia: hosting and database providers, email delivery, and the payment provider you or we connect. Delivery details are shared with the courier delivering an order. We share data with authorities only when legally required.'],
 ['Keeping & deleting data','Your store data stays yours. If a trial or plan ends without payment, your store is paused after a 7-day grace period — data is kept for 90 days after the pause so you can return, then may be deleted. Ask support to export or delete your account data; some records (for example payment records) may be kept where the law requires.'],
 ['Your rights','Contact us through Support to see, correct, export or delete the personal data we hold about you. For data a seller holds about you as their customer, contact that store — or ask us and we will point you to them.'],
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
    <h1 className="inner-title">Privacy</h1>
    <p className="inner-sub">How Storvia handles data for sellers and visitors. Effective <time dateTime="2026-12-26">26 December 2026</time>.</p>
    <div className="legal-layout">
     <nav className="legal-nav" aria-label="On this page">
     <a href="#what-we-collect">What we collect</a>
     <a href="#how-we-use-it">How we use it</a>
     <a href="#your-customers">Your customers</a>
     <a href="#payments">Payments</a>
     <a href="#cookies-local-storage">Cookies & local storage</a>
     <a href="#who-we-share-with">Who we share with</a>
     <a href="#keeping-deleting-data">Keeping & deleting data</a>
     <a href="#your-rights">Your rights</a>
     </nav>
     <div className="legal-body">
      {SECTIONS.map(([title,body])=><section key={title} id={title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}>
       <h2>{title}</h2><p>{body}</p>
      </section>)}
     </div>
    </div>
   </section>
   <p className="inner-foot"><Link href="/terms">Terms</Link>{' '}<Link href="/privacy" aria-current="page">Privacy</Link>{' '}<Link href="/refund">Refund</Link>{' '}<Link href="/support">Support</Link>{' '}<Link href="/accessibility">Accessibility</Link></p>
  </main>
 </div>;
}
