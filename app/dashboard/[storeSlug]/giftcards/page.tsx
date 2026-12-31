import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';import {Crud} from '@/components/crud';import {redirect} from 'next/navigation';import {isOwnerAdmin} from '@/lib/tenant';
import {giftCardStatus} from '@/lib/gift-cards';
import {giftAmountLabel,giftCodeLabel,giftKpiLabels,giftLedgerCardLabel,giftLedgerCurrency,giftReasonLabel,signedGiftAmountLabel} from '@/components/giftcard-labels';
import {panelCalendarDate,panelDateTime} from '@/components/panel-date';
import {parseJSON,defaultSettings} from '@/lib/utils';
import {normalizeTimezone} from '@/lib/analytics-insights';
export const dynamic='force-dynamic';
export const metadata={title:'Gift cards'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);const sid=ctx.store.id;const tz=normalizeTimezone(parseJSON<any>(ctx.store.settings,{}).timezone);const currency=parseJSON((ctx.store as any).settings,defaultSettings).currency||'Rs';
 const items=await prisma.giftCard.findMany({where:{storeId:sid},orderBy:{createdAt:'desc'}});
 const ledger=await (prisma as any).giftCardLedger.findMany({where:{storeId:sid},orderBy:[{createdAt:'desc'},{id:'desc'}],take:30,include:{giftCard:{select:{code:true,currency:true}}}}).catch(()=>[]);
 const ledgerTotal=await (prisma as any).giftCardLedger.count({where:{storeId:sid}}).catch(()=>ledger.length);
 // next136: amounts carry their card currency; KPIs group by currency
 // instead of summing $ and Rs into one bare number. Raw balance/initial
 // stay on the row for the edit form; labels are display-only.
 const plain=items.map(c=>{const status=giftCardStatus(c);
  const redeemed=Math.round(Math.max(0,c.initial-Math.max(0,c.balance))*100)/100;
  return {...JSON.parse(JSON.stringify(c)),
  masked:giftCodeLabel(c.code),
  recipient:(c as any).recipientEmail||'—',
  status,redeemed,
  balanceLabel:giftAmountLabel(c.balance,(c as any).currency,currency),
  initialLabel:giftAmountLabel(c.initial,(c as any).currency,currency),
  redeemedLabel:giftAmountLabel(redeemed,(c as any).currency,currency),
  expiresAt:c.expiresAt?c.expiresAt.toISOString().slice(0,10):'',
  expires:c.expiresAt?panelCalendarDate(c.expiresAt,'Never'):'Never'}});
 const s=giftKpiLabels(plain,currency);
 const stats:[string,string][]=[['Outstanding balance',s.outstanding],['Active cards',`${s.active} / ${s.total}`],['Total issued',s.issued],['Total redeemed',s.redeemed]];
 return <div><h1>Gift cards</h1>
 <div className="kpis">
  {stats.map(([label,value])=><div key={label} className="kpi"><span className="muted">{label}</span><b>{value}</b></div>)}
 </div>
 <Crud slug={storeSlug} resource="giftcards" items={plain}
  columns={[{key:'masked',label:'Code'},{key:'balanceLabel',label:'Balance'},{key:'initialLabel',label:'Initial'},{key:'redeemedLabel',label:'Redeemed'},{key:'recipient',label:'Recipient'},{key:'status',label:'Status'},{key:'expires',label:'Expires'}]}
  fields={[{key:'code',label:'Code (blank = auto)'},{key:'balance',label:'Amount / new balance',type:'number'},{key:'recipientName',label:'Recipient name'},{key:'recipientEmail',label:'Recipient email'},{key:'message',label:'Message'},{key:'expiresAt',label:'Expiry date (blank = never)',type:'date'},{key:'active',label:'Active',type:'checkbox'}]}
  addLabel="Add gift card"/>
 {ledger.length>0&&<div className="card" style={{marginTop:20,overflowX:'visible'}}><h3 style={{marginTop:0}}>Balance history</h3>{ledgerTotal>ledger.length&&<p className="muted" role="status">Showing latest {ledger.length} of {ledgerTotal} changes.</p>}
  <table><thead><tr><th>When</th><th>Card</th><th>Change</th><th>Balance after</th><th>Reason</th></tr></thead>
  <tbody>{ledger.map((e:any)=><tr key={e.id}><td data-label="When">{panelDateTime(e.createdAt,tz)}</td><td data-label="Card" className="gc-wrap136">{giftLedgerCardLabel(e.giftCard)}</td><td data-label="Change">{signedGiftAmountLabel(e.delta,giftLedgerCurrency(e.giftCard),currency)}</td><td data-label="Balance after">{giftAmountLabel(e.balanceAfter,giftLedgerCurrency(e.giftCard),currency)}</td><td className="gc-wrap136">{giftReasonLabel(e.reason)}{e.note?` · ${e.note}`:''}</td></tr>)}</tbody></table></div>}
 </div>
}
