import CustomSelect from '../../../components/custom-select';
import Link from 'next/link';
import {prisma} from '@/lib/prisma';
import {OwnerAction,OwnerForm} from '@/components/owner';
import {newsletterSummary,subscriberActions,subscriberEmailLabel,subscriberStatusLabels} from '@/components/newsletter-labels'; // dec31-next145
import {mailtoHref} from '@/lib/contact-links'; // dec30-next109
export const dynamic='force-dynamic';
export const metadata={title:'Platform newsletter'}; // dec30-next99 own tab title (was layout default)
import {PanelPagination} from '@/components/panel-pagination';import {parsePerPage} from '@/components/panel-pagination-util';
import {panelDate} from '@/components/panel-date';
import {panelSearchWordVariants} from '@/lib/text-fold'; // dec31-next119
const PAGE_SIZE=25;
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const sp=await searchParams;
 const q=String(sp.q||'').trim().slice(0,120);
 const status=['subscribed','pending','unsubscribed'].includes(String(sp.status))?String(sp.status):'';
 const page=Math.max(1,parseInt(String(sp.page||'1'))||1);const perPage=parsePerPage(sp.per,PAGE_SIZE);
 // dec31-next145 adaa: counts/pills/actions from the same truth
 // classifier as seller Newsletter (owner rule: pending does not
 // suppress). Raw status counts called corrupt/invalid/duplicate and
 // alias-suppressed rows "subscribed people" the blast never mails,
 // panelLabel pillled ' SUBSCRIBED '/'active' as real, pending got
 // the unsubscribed red dot, and Remove was offered on retained
 // unsubscribed/corrupt rows the API always 409s. Display-only.
 const all=await prisma.subscriber.findMany({where:{storeId:null},
  select:{id:true,email:true,status:true,createdAt:true}});
 const sum=newsletterSummary(all);
 const labels=subscriberStatusLabels(all),actions=subscriberActions(all);
 const labelById=new Map(all.map((r,i)=>[r.id,labels[i]]));
 // dec31-next148 adaa: status filter was raw status, so "Subscribed"
 // listed Needs-fix/Duplicate rows under a truthful pill. Filter by
 // the same label the pill shows (needs-fix/duplicate match none).
 const where:any={storeId:null};
 if(q)where.AND=panelSearchWordVariants(q).map(vs=>({OR:vs.map(v=>
  ({email:{contains:v,mode:'insensitive'}}))}));
 if(status){const want={subscribed:'Subscribed',pending:'Pending confirm',unsubscribed:'Unsubscribed'}[status];
  where.id={in:all.filter(r=>labelById.get(r.id)===want).map(r=>r.id)};}
 const filtered=await prisma.subscriber.count({where});
 const actionById=new Map(all.map((r,i)=>[r.id,actions[i]]));
 const total=all.length;
 const subscribed=sum.confirmed,unsubscribed=sum.unsubscribed,newThisWeek=sum.newConfirmed;
 const pages=Math.max(1,Math.ceil(filtered/perPage));
 // Clamp stale ?page= links to the last real page instead of an empty table.
 const currentPage=Math.min(page,pages);
 const subs=await prisma.subscriber.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],
  skip:(currentPage-1)*perPage,take:perPage});
 const qs=(p:number)=>{const u=new URLSearchParams();if(q)u.set('q',q);if(status)u.set('status',status);u.set('page',String(p));return `/owner/subscribers?${u}`};
 const stats:[string,number][]=[['Subscribed',subscribed],['Unsubscribed',unsubscribed],['New (7 days)',newThisWeek],...(sum.needsFix?[['Needs fix',sum.needsFix] as [string,number]]:[]),['Total on list',total]];
 return <div>
  <style>{`
.os-stat{background:linear-gradient(160deg,rgba(255,255,255,.92),rgba(255,255,255,.62));backdrop-filter:blur(16px) saturate(1.25);-webkit-backdrop-filter:blur(16px) saturate(1.25);border:1px solid rgba(255,255,255,.95);box-shadow:0 14px 34px rgba(90,110,160,.12),inset 0 1px 0 #fff;transition:transform .35s cubic-bezier(.22,1,.36,1),box-shadow .35s;animation:osUp .6s cubic-bezier(.22,1,.36,1) both}
.os-stat:hover{transform:translateY(-4px);box-shadow:0 22px 44px rgba(90,110,160,.18),inset 0 1px 0 #fff}
.os-table{background:linear-gradient(165deg,rgba(255,255,255,.9),rgba(255,255,255,.66));backdrop-filter:blur(16px) saturate(1.2);-webkit-backdrop-filter:blur(16px) saturate(1.2);border:1px solid rgba(255,255,255,.95);box-shadow:0 18px 44px rgba(90,110,160,.12),inset 0 1px 0 #fff;animation:osUp .6s .15s cubic-bezier(.22,1,.36,1) both}
.os-row{transition:background .25s}
.os-row:hover{background:rgba(255,255,255,.75)}
.os-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}
@keyframes osUp{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.os-stat,.os-table{animation:none;transition:none}}
`}</style>
  <h1>Platform newsletter</h1>
  <p className="muted">{subscribed} {subscribed===1?'person is':'people are'} subscribed on the Storvia landing page
   {unsubscribed>0?` (${unsubscribed} unsubscribed and will not receive mail)`:''}
   {sum.needsFix>0?` · ${sum.needsFix} row${sum.needsFix===1?'':'s'} need fix and will not receive mail`:''}.
   Campaigns send via your SMTP mail — for drafts, tests and scheduling use{' '}
   <Link href="/owner/campaigns">Newsletter campaigns</Link>.</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(140px,100%),1fr))',gap:14,marginTop:18}}>
   {stats.map(([label,n],i)=><div key={label} className="card os-stat" style={{padding:16,animationDelay:`${i*70}ms`}}><div style={{fontSize:26,fontWeight:800}}>{n}</div><div className="muted">{label}</div></div>)}
  </div>
  <div style={{marginTop:18}}>
   <p className="muted" style={{marginBottom:8}}>Quick send goes to the {subscribed} subscribed
    {subscribed===1?' person':' people'} only — unsubscribed and needs-fix addresses are skipped.</p>
   <OwnerForm needsPassword action="newsletter.send" button="Send campaign" fields={[
    {name:'subject',label:'Subject',placeholder:'Storvia news'},
    {name:'body',label:'Message',type:'textarea'},
   ]}/>
  </div>
  <form method="get" className="card sv-filter-row" style={{marginTop:18}}><input type="hidden" name="per" value={perPage}/>
   <input className="input" id="os-q" name="q" type="search" defaultValue={q} placeholder="Search…" aria-label="Search email"/>
   <CustomSelect aria-label="Status" className="input" id="os-status" name="status" defaultValue={status}>
     <option value="">All statuses</option><option value="subscribed">Subscribed</option><option value="pending">Pending confirm</option><option value="unsubscribed">Unsubscribed</option>
    </CustomSelect>
   <button className="btn" type="submit">Filter</button>
   {(q||status)&&<Link className="btn secondary" href="/owner/subscribers">Clear</Link>}
  </form>
  <div className="card os-table" style={{overflowX:'visible',marginTop:18}}><table>
   <caption className="muted" style={{textAlign:'left',paddingBottom:8}}>
    {filtered===total?`${total} subscriber${total===1?'':'s'}`:`${filtered} of ${total} subscribers match your filters`}
   </caption>
   <thead><tr><th scope="col">Email</th><th scope="col">Status</th><th scope="col">Joined</th><th scope="col">Actions</th></tr></thead>
   <tbody>{subs.length===0
    ?<tr><td colSpan={4} className="muted">{total===0?'No subscribers yet — the landing-page newsletter form adds people here.':<>No subscribers match. <Link href="/owner/subscribers">Clear filters</Link></>}</td></tr>
    :subs.map(s=>{const label=labelById.get(s.id)||'Needs fix';
      const dot=label==='Subscribed'?'#22c55e':label==='Pending confirm'?'#f59e0b':label==='Unsubscribed'?'#f43f5e':'#94a3b8';
      const act=actionById.get(s.id);
      return <tr key={s.id} className="os-row">
      <td>{mailtoHref(s.email)?<a href={mailtoHref(s.email)!}>{subscriberEmailLabel(s)}</a>:subscriberEmailLabel(s)}</td>
      <td><span className="pill"><span className="os-dot" aria-hidden="true" style={{background:dot}}/>{label}</span></td>
      <td data-label="Joined">{panelDate(s.createdAt,'Asia/Karachi')}</td>
      <td>{act?.canDelete
        ?<OwnerAction action="subscriber.delete" id={s.id} label="Remove" danger
          confirmText={`Remove ${s.email} from the platform newsletter list? This cannot be undone.`}/>
        :<span className="muted">Retained</span>}</td></tr>})}
   </tbody></table></div>
  <PanelPagination page={currentPage} perPage={perPage} total={filtered} label="Subscribers pages"
   hrefTemplate={`${qs(1).replace('page=1','page={page}')}&per={per}`}/>
 </div>
}
