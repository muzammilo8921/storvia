import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {Crud} from '@/components/crud';import {redirect} from 'next/navigation';import {isOwnerAdmin} from '@/lib/tenant';
import {giftCardStatus,giftCardSummary,maskGiftCode} from '@/lib/gift-cards';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);const sid=ctx.store.id;
 const items=await prisma.giftCard.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}});
 const ledger=await (prisma as any).giftCardLedger.findMany({where:{storeId:sid},orderBy:[{createdAt:'desc'},{id:'desc'}],take:30,include:{giftCard:{select:{code:true}}}}).catch(()=>[]);
 const ledgerTotal=await (prisma as any).giftCardLedger.count({where:{storeId:sid}}).catch(()=>ledger.length);
 const s=giftCardSummary(items);
 const plain=items.map(c=>({...JSON.parse(JSON.stringify(c)),
  masked:maskGiftCode(c.code),
  recipient:(c as any).recipientEmail||'—',
  status:giftCardStatus(c),
  redeemed:Math.round(Math.max(0,c.initial-Math.max(0,c.balance))*100)/100,
  expiresAt:c.expiresAt?c.expiresAt.toISOString().slice(0,10):'',
  expires:c.expiresAt?c.expiresAt.toISOString().slice(0,10):'Never'}));
 const stats:[string,string][]=[['Outstanding balance',String(s.outstanding)],['Active cards',`${s.active} / ${s.total}`],['Total issued',String(s.issued)],['Total redeemed',String(s.redeemed)]];
 return <div><h1>Gift cards</h1>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(160px,100%),1fr))',gap:12,margin:'18px 0'}}>
  {stats.map(([label,value])=><div key={label} className="card" style={{padding:16}}><div className="muted" style={{fontSize:13}}>{label}</div><div style={{fontSize:24,fontWeight:700}}>{value}</div></div>)}
 </div>
 <Crud slug={storeSlug} resource="giftcards" items={plain}
  columns={[{key:'masked',label:'Code'},{key:'balance',label:'Balance'},{key:'initial',label:'Initial'},{key:'redeemed',label:'Redeemed'},{key:'recipient',label:'Recipient'},{key:'status',label:'Status'},{key:'expires',label:'Expires'}]}
  fields={[{key:'code',label:'Code (blank = auto)'},{key:'balance',label:'Amount / new balance',type:'number'},{key:'recipientName',label:'Recipient name'},{key:'recipientEmail',label:'Recipient email'},{key:'message',label:'Message'},{key:'expiresAt',label:'Expiry date (blank = never)',type:'date'},{key:'active',label:'Active',type:'checkbox'}]}
  addLabel="Add gift card"/>
 {ledger.length>0&&<div className="card" style={{marginTop:20,overflowX:'visible'}}><h3 style={{marginTop:0}}>Balance history</h3>{ledgerTotal>ledger.length&&<p className="muted" role="status">Showing latest {ledger.length} of {ledgerTotal} changes.</p>}
  <table><thead><tr><th>When</th><th>Card</th><th>Change</th><th>Balance after</th><th>Reason</th></tr></thead>
  <tbody>{ledger.map((e:any)=><tr key={e.id}><td>{new Date(e.createdAt).toLocaleString()}</td><td>{maskGiftCode(e.giftCard?.code||'')}</td><td>{e.delta>0?'+':''}{e.delta}</td><td>{e.balanceAfter}</td><td style={{overflowWrap:'anywhere'}}>{String(e.reason||'').replace(/_/g,' ')}{e.note?` · ${e.note}`:''}</td></tr>)}</tbody></table></div>}
 </div>
}
