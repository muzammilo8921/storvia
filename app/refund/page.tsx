import '../auth-glass.css';
import Link from 'next/link';
import {Logo} from '@/components/ui';
import {buildMetadata} from '@/lib/seo';

export const dynamic='force-static';
export const metadata=buildMetadata({title:'Refunds & cancellation',description:'How refunds and cancellation work on Storvia: customer refunds are handled by each store; plan billing questions go through support.',path:'/refund'});

const SECTIONS:[string,string][]=[
 ['Customer orders','Each store on Storvia sells its own products and collects its own payments (cash on delivery, bank transfer, or its own connected payment provider). Refunds, returns and exchanges for an order are handled by that store under its own policy — contact the store you ordered from, using the contact details on its storefront or your order confirmation.'],
 ['Store plans','Every store starts with a free first month. After that, Growth is Rs 1,499/month and Pro is Rs 3,499/month, paid in Settings → Billing. If you stop paying, your store is paused after the grace period and your data is kept for 90 days so you can return.'],
 ['Plan billing questions','If you believe a plan payment was taken in error — for example a duplicate charge — contact support with your store link and payment date, and it will be checked. Do not share card details or login codes in your message.'],
];

export default function Page(){
 return <div className="auth-wrap auth-glass"><div className="card auth-card" style={{maxWidth:640,textAlign:'left'}}>
  <Logo/><h1>Refunds &amp; cancellation</h1>
  <p className="muted" style={{margin:'4px 0 0'}}>Effective 26 December 2026</p>
  {SECTIONS.map(([title,body])=><section key={title} style={{marginTop:18}}>
   <h2 style={{fontSize:17,margin:'0 0 4px'}}>{title}</h2>
   <p className="muted" style={{margin:0}}>{body}</p>
  </section>)}
  <p className="muted" style={{textAlign:'center',marginTop:24}}><Link href="/terms" style={{color:'#4d7c0f',fontWeight:700}}>Terms</Link>{' · '}<Link href="/privacy" style={{color:'#4d7c0f',fontWeight:700}}>Privacy</Link>{' · '}<Link href="/support" style={{color:'#4d7c0f',fontWeight:700}}>Support</Link></p>
 </div></div>;
}
