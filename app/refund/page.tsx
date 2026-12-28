import '../auth-glass.css';
import Link from 'next/link';
import {Logo} from '@/components/ui';
import {buildMetadata} from '@/lib/seo';

export const dynamic='force-static';
export const metadata=buildMetadata({title:'Refunds & cancellation',description:'Effective 26 December 2026. How refunds and cancellation work on Storvia: customer refunds are handled by each store; plan billing questions go through support.',path:'/refund'});

const SECTIONS:[string,string][]=[
 ['Customer orders','Each store on Storvia sells its own products and collects its own payments (cash on delivery, bank transfer, or its own connected payment provider). Refunds, returns and exchanges for an order are handled by that store under its own policy — contact the store you ordered from, using the contact details on its storefront or your order confirmation.'],
 ['Store plans','Every store starts with a free first month — no card needed, and no free-forever plan. After that, Growth is Rs 1,499/month and Pro is Rs 3,499/month (identical features on both — Growth costs less), paid in Settings → Billing. Plan payment from Pakistan is not confirmed yet. A paid plan renews monthly until you cancel it in Settings → Billing; cancelling takes effect at the end of the paid period and your store stays live until then. If a plan ends without payment, your store is paused after the 7-day grace period and your data is kept for 90 days so you can return.'],
 ['Plan billing questions','If you believe a plan payment was taken in error — for example a duplicate charge — contact support with your store link and payment date, and we will check it. Do not share card details or login codes in your message.'],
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
    <h1 className="inner-title">Refunds & cancellation</h1>
    <p className="inner-sub">Customer refunds, plan billing and cancellation. Effective <time dateTime="2026-12-26">26 December 2026</time>.</p>
    <div className="legal-layout">
     <nav className="legal-nav" aria-label="On this page">
     <a href="#customer-orders">Customer orders</a>
     <a href="#store-plans">Store plans</a>
     <a href="#plan-billing-questions">Plan billing questions</a>
     </nav>
     <div className="legal-body">
      {SECTIONS.map(([title,body])=><section key={title} id={title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')}>
       <h2>{title}</h2><p>{body}</p>
      </section>)}
     </div>
    </div>
   </section>
   <p className="inner-foot"><Link href="/terms">Terms</Link>{' '}<Link href="/privacy">Privacy</Link>{' '}<Link href="/refund" aria-current="page">Refund</Link>{' '}<Link href="/support">Support</Link>{' '}<Link href="/accessibility">Accessibility</Link></p>
  </main>
 </div>;
}
