import '../auth-glass.css';
import Link from 'next/link';
import {Logo} from '@/components/ui';
import {privatePageMetadata} from '@/lib/seo';

export const dynamic='force-static';
export const metadata=privatePageMetadata('Terms');

const SECTIONS:[string,string][]=[
 ['Your store','You are responsible for your products, prices, orders, delivery and taxes. Keep your store information correct.'],
 ['Free trial & plans','Every store starts with a 1-month free trial with everything included. After the trial a paid plan is required; plans are activated by the Storvia owner on request.'],
 ['Payments','You choose how customers pay you (for example cash on delivery or bank transfer) and you are responsible for collecting and refunding those payments.'],
 ['Account safety','Keep your password private. Login codes are sent only to your email — never share them with anyone.'],
 ['Fair use','Do not sell illegal products, spam customers, or try to access another store’s data. Stores that break these rules may be paused or removed.'],
 ['Your data','Your store data stays yours. If a trial ends without a plan, your store is paused — your data is not deleted right away.'],
];

export default function Page(){
 return <div className="auth-wrap auth-glass"><div className="card auth-card" style={{maxWidth:640,textAlign:'left'}}>
  <Logo/><h1>Terms</h1>
  {SECTIONS.map(([title,body])=><section key={title} style={{marginTop:18}}>
   <h2 style={{fontSize:17,margin:'0 0 4px'}}>{title}</h2>
   <p className="muted" style={{margin:0}}>{body}</p>
  </section>)}
  <p className="muted" style={{textAlign:'center',marginTop:24}}><Link href="/signup" style={{color:'#4d7c0f',fontWeight:700}}>Back to sign up</Link></p>
 </div></div>;
}
