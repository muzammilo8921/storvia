import {notFound} from 'next/navigation';
import {prisma} from '@/lib/prisma';
import {PlanInvoice} from '@/components/plan-invoice';
export const dynamic='force-dynamic';
export const metadata={title:'Invoice'};
// Owner layout already gates /owner to the platform owner.
export default async function Page({params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 const invoice=await (prisma as any).invoice.findUnique({
  where:{id},include:{payment:true,store:{select:{name:true,slug:true}}}}).catch(()=>'error' as const);
 if(invoice==='error')return <div className="card" role="alert" style={{padding:20,maxWidth:560}}>
  <h1 style={{marginTop:0}}>Invoice</h1>
  <p>Invoice could not be loaded — it is not deleted. Retry.</p>
  <p style={{marginBottom:0}}><a className="btn" style={{minHeight:48,display:'inline-flex',alignItems:'center'}} href="">Retry</a></p></div>;
 if(!invoice)notFound();
 /* PlanInvoice carries its own h1 — this page added a second
     "Invoice" heading above it (next101). */
 return <div><PlanInvoice invoice={invoice} store={invoice.store} payment={invoice.payment}/></div>;
}
