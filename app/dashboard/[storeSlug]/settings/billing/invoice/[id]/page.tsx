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
  where:{id,storeId:ctx!.store.id},include:{payment:true}}).catch(()=>null);
 if(!invoice)notFound();
 return <PlanInvoice invoice={invoice} store={ctx!.store} payment={invoice.payment}/>;
}
