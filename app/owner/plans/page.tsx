import {prisma} from '@/lib/prisma';
import {ensureDefaultPlans} from '@/lib/plans';
import {OwnerPlansView} from '@/components/owner-plans-view';
export const dynamic='force-dynamic';
export const metadata={title:'Plans'}; // next101 own tab title (was layout default)

export default async function Page(){
 await ensureDefaultPlans();
 const [plans,counts]=await Promise.all([prisma.plan.findMany({orderBy:{price:'asc'}}),
  prisma.store.groupBy({by:['plan'] as any,_count:true} as any).catch(()=>[] as any[])]);
 const countFor=(name:string)=>(counts as any[]).find(c=>c.plan===name)?._count||0;
 // Stores whose plan name matches no Plan row are invisible in the cards/MRR.
 const orphans=(counts as any[]).filter(c=>!plans.some(p=>p.name===c.plan))
  .map(c=>({plan:c.plan||'',stores:c._count||0}));
 return <OwnerPlansView orphans={orphans}
  plans={plans.map(p=>({id:p.id,name:p.name,price:p.price,features:p.features,
   active:p.active,stores:countFor(p.name)}))}/>;
}
