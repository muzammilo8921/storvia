import '../auth-glass.css';
import Link from 'next/link';
import {Logo} from '@/components/ui';
import {buildMetadata} from '@/lib/seo';

export const dynamic='force-static';
export const metadata=buildMetadata({title:'Terms',description:'Storvia terms: one store per account, free first month with everything included, then Growth Rs 1,499/month or Pro Rs 3,499/month in Settings → Billing.',path:'/terms'});

const SECTIONS:[string,string][]=[
 ['Your store','Each account can own one store. Being invited as staff to help with another store does not change that. You are responsible for your products, prices, orders, delivery and taxes. Keep your store information correct.'],
 ['Free trial & plans','Every store starts with a free first month with everything included — one free month per email. Deleting your account and signing up again does not restart it: the trial resumes from its original start date and the end date does not move. After that a paid plan is required to keep selling (7-day grace): Growth Rs 1,499/month or Pro Rs 3,499/month, everything included on both. Buy or renew your plan in your store dashboard under Settings → Billing — the only billing route. There is no free-forever plan.'],
 ['Payments','You choose how customers pay you: cash on delivery and/or bank transfer, and/or online payment through your own connected provider (Safepay or PayFast for Pakistan sellers, or Stripe where your business country is supported — Stripe is not available to Pakistan-registered businesses). Online payments go through your provider account, under that provider’s terms and fees. You are responsible for collecting and refunding customer payments.'],
 ['Account safety','Keep your password private. Login codes are sent only to your email — never share them with anyone.'],
 ['Fair use','Do not sell illegal products, spam customers, or try to access another store’s data. Stores that break these rules may be paused or removed, and the account may be suspended. If your account is suspended, contact support to restore access — a suspended account cannot sign up again with the same email.'],
 ['Your data','Your store data stays yours. If a trial or plan ends without payment, your store is paused after the 7-day grace — your data is kept for 90 days after the pause so you can return, then may be deleted.'],
];

export default function Page(){
 return <div className="auth-wrap auth-glass"><div className="card auth-card" style={{maxWidth:640,textAlign:'left'}}>
  <Logo/><h1>Terms</h1>
  <p className="muted" style={{margin:'4px 0 0'}}>Effective 26 December 2026</p>
  {SECTIONS.map(([title,body])=><section key={title} style={{marginTop:18}}>
   <h2 style={{fontSize:17,margin:'0 0 4px'}}>{title}</h2>
   <p className="muted" style={{margin:0}}>{body}</p>
  </section>)}
  <p className="muted" style={{textAlign:'center',marginTop:24}}><Link href="/refund" style={{color:'#4d7c0f',fontWeight:700}}>Refunds</Link>{' · '}<Link href="/privacy" style={{color:'#4d7c0f',fontWeight:700}}>Privacy</Link>{' · '}<Link href="/support" style={{color:'#4d7c0f',fontWeight:700}}>Support</Link>{' · '}<Link href="/signup" style={{color:'#4d7c0f',fontWeight:700}}>Start free month</Link></p>
 </div></div>;
}
