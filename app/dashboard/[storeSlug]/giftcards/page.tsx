import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {Crud} from '@/components/crud';
import {giftCardStatus,giftCardSummary} from '@/lib/gift-cards';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;const sid=ctx.store.id;
 const items=await prisma.giftCard.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}});
 const s=giftCardSummary(items);
 const plain=items.map(c=>({...JSON.parse(JSON.stringify(c)),
  status:giftCardStatus(c),
  redeemed:Math.round(Math.max(0,c.initial-Math.max(0,c.balance))*100)/100,
  expiresAt:c.expiresAt?c.expiresAt.toISOString().slice(0,10):'',
  expires:c.expiresAt?c.expiresAt.toISOString().slice(0,10):'Never'}));
 const stats:[string,string][]=[['Outstanding balance',String(s.outstanding)],['Active cards',`${s.active} / ${s.total}`],['Total issued',String(s.issued)],['Total redeemed',String(s.redeemed)]];
 return <div><h1>Gift cards</h1><p className="muted">Create cards here (blank code = auto-generated, blank expiry = never expires; a card stays valid through its expiry date). Customers enter the code at checkout; partial redemption keeps the remaining balance.</p>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:12,margin:'18px 0'}}>
  {stats.map(([label,value])=><div key={label} className="card" style={{padding:16}}><div className="muted" style={{fontSize:13}}>{label}</div><div style={{fontSize:24,fontWeight:700}}>{value}</div></div>)}
 </div>
 <Crud slug={storeSlug} resource="giftcards" items={plain} columns={[{key:'code',label:'Code'},{key:'balance',label:'Balance'},{key:'initial',label:'Initial'},{key:'redeemed',label:'Redeemed'},{key:'status',label:'Status'},{key:'expires',label:'Expires'}]} fields={[{key:'code',label:'Code (blank = auto)'},{key:'balance',label:'Amount',type:'number'},{key:'expiresAt',label:'Expiry date (blank = never)',type:'date'},{key:'active',label:'Active',type:'checkbox'}]} addLabel="Add gift card"/>
 </div>
}
