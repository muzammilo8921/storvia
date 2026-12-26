import '../auth-glass.css';
import Link from 'next/link';
import {Logo} from '@/components/ui';
import {buildMetadata} from '@/lib/seo';

export const dynamic='force-static';
export const metadata=buildMetadata({
 title:'Privacy',
 description:'How Storvia handles your data: account and store data, customer orders processed for sellers, payments, cookies, sharing, retention and your rights.',
 path:'/privacy',
});

// Platform privacy page (sellers + visitors). Each seller's own storefront
// privacy policy for their shoppers lives at /s/<store>/policies/privacy-policy.
const SECTIONS:[string,string][]=[
 ['What we collect','Your account email and name, your store details (name, products, prices, settings), and the orders, customers and subscribers your store receives. Login codes are emailed to you and stored only as hashes; passwords are hashed, never stored in plain text.'],
 ['How we use it','To run your store and dashboard, send login codes and store emails, take plan payments, prevent abuse (for example one free month per email — deleting and recreating an account does not restart it — and one store per account), and answer support tickets. We never sell your personal information.'],
 ['Your customers','When someone orders from your store, we process their name, contact and delivery details only to run your store for you. You are responsible for how you use your customers’ data; your storefront shows your own privacy policy, which you can edit in your dashboard.'],
 ['Payments','Plan payments (Growth Rs 1,499/month or Pro Rs 3,499/month after your free first month, in Settings → Billing) and your customers’ online payments go through the connected payment provider. Card details are entered on the provider’s page — Storvia does not store card numbers.'],
 ['Cookies & local storage','We use a login cookie to keep you signed in, a language cookie (English/Urdu), and browser storage for things like your cart and theme drafts. Store owners may add their own Meta/TikTok/Google pixels to their storefront; those providers’ policies then apply on that store.'],
 ['Who we share with','Only the services needed to run Storvia: hosting and database providers, email delivery, and the payment provider you or we connect. Delivery details are shared with the courier delivering an order. We share data with authorities only when legally required.'],
 ['Keeping & deleting data','Your store data stays yours. If a trial or plan ends without payment, your store is paused after a 7-day grace — data is kept for 90 days after the pause so you can return, then may be deleted. Ask support to export or delete your account data; some records (for example payment records) may be kept where the law requires.'],
 ['Your rights','Contact us through Support to see, correct, export or delete the personal data we hold about you. For data a seller holds about you as their customer, contact that store — or ask us and we will point you to them.'],
];

export default function Page(){
 return <div className="auth-wrap auth-glass"><div className="card auth-card" style={{maxWidth:640,textAlign:'left'}}>
  <Logo/><h1>Privacy</h1>
  <p className="muted" style={{margin:'6px 0 0'}}>Effective 26 December 2026. How Storvia handles data for sellers and visitors.</p>
  {SECTIONS.map(([title,body])=><section key={title} style={{marginTop:18}}>
   <h2 style={{fontSize:17,margin:'0 0 4px'}}>{title}</h2>
   <p className="muted" style={{margin:0}}>{body}</p>
  </section>)}
  <p className="muted" style={{textAlign:'center',marginTop:24}}>
   <Link href="/terms" style={{color:'#4d7c0f',fontWeight:700}}>Terms</Link>{' · '}
   <Link href="/support" style={{color:'#4d7c0f',fontWeight:700}}>Support</Link>{' · '}
   <Link href="/signup" style={{color:'#4d7c0f',fontWeight:700}}>Start free month</Link></p>
 </div></div>;
}
