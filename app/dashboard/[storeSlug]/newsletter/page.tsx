import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {Crud,CampaignForm} from '@/components/crud';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const items=await prisma.subscriber.findMany({where:{storeId:ctx.store.id},orderBy:{createdAt:'desc'}});
 // Campaigns only send to status='subscribed' (see api/dashboard campaign route),
 // so headline counts must not include unsubscribed people.
 const subscribed=items.filter(i=>i.status==='subscribed').length;
 const unsubscribed=items.length-subscribed;
 const plain=items.map(i=>({...JSON.parse(JSON.stringify(i)),
  joined:new Date(i.createdAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}));
 return <div><h1>Newsletter</h1>
 <p className="muted">{subscribed} subscribed {subscribed===1?'person':'people'} will receive your campaigns. Unsubscribed people stay listed for history but are never emailed.</p>
 <div className="row" style={{gap:12,flexWrap:'wrap',margin:'16px 0'}} aria-label="Subscriber summary">
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Subscribed</p><h2>{subscribed}</h2></div>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Unsubscribed</p><h2>{unsubscribed}</h2></div>
  <div className="card" style={{flex:'1 1 160px'}}><p className="muted">Total listed</p><h2>{items.length}</h2></div>
 </div>
 <Crud slug={storeSlug} resource="subscribers" items={plain}
  columns={[{key:'email',label:'Email'},{key:'status',label:'Status'},{key:'joined',label:'Joined'}]}
  fields={[{key:'email',label:'Email',type:'email'}]} addLabel="Add subscriber"/>
 <CampaignForm slug={storeSlug}/></div>
}
