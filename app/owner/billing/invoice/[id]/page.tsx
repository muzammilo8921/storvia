import {notFound} from 'next/navigation';
import {prisma} from '@/lib/prisma';
import {PlanInvoice} from '@/components/plan-invoice';
export const dynamic='force-dynamic';
export const metadata={title:'Invoice'};
// Owner layout already gates /owner to the platform owner.
export default async function Page({params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 const invoice=await (prisma as any).invoice.findUnique({
  where:{id},include:{payment:true,store:{select:{name:true,slug:true}}}}).catch(()=>null);
 if(!invoice)notFound();
 return <div><h1>Invoice</h1><PlanInvoice invoice={invoice} store={invoice.store} payment={invoice.payment}/></div>;
}
