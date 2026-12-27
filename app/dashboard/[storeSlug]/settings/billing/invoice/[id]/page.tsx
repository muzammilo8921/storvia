import {notFound} from 'next/navigation';
import {requireStore} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {PlanInvoice} from '@/components/plan-invoice';
export const dynamic='force-dynamic';
export const metadata={title:'Invoice'};
// Seller's own plan invoice only (store-scoped lookup, no enumeration).
export default async function Page({params}:{params:Promise<{storeSlug:string;id:string}>}){
 const {storeSlug,id}=await params;
 const ctx=await requireStore(storeSlug);if(!ctx)notFound();
 const invoice=await (prisma as any).invoice.findFirst({
  where:{id,storeId:ctx!.store.id},include:{payment:true}}).catch(()=>'error' as const);
 if(invoice==='error')return <div className="card" role="alert" style={{padding:20,maxWidth:560}}>
  <h1 style={{marginTop:0}}>Invoice</h1>
  <p>Invoice abhi load nahi ho rahi — ye delete nahi hui. Dobara try karein.</p>
  <p style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:0}}>
   <a className="btn" style={{minHeight:48,display:'inline-flex',alignItems:'center'}} href="">Retry</a>
   <a className="btn secondary" style={{minHeight:48,display:'inline-flex',alignItems:'center'}}
    href={`/dashboard/${storeSlug}/settings/billing`}>Billing</a></p></div>;
 if(!invoice)notFound();
 return <PlanInvoice invoice={invoice} store={ctx!.store} payment={invoice.payment}
  backHref={`/dashboard/${storeSlug}/settings/billing`} backLabel="Billing"/>;
}
