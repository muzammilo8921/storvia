import CustomSelect from '../../../components/custom-select';
import Link from 'next/link';
import {prisma} from '@/lib/prisma';
import {OwnerAction,OwnerForm} from '@/components/owner';
export const dynamic='force-dynamic';
const PAGE_SIZE=25;
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const sp=await searchParams;
 const q=String(sp.q||'').trim().slice(0,120);
 const status=['subscribed','pending','unsubscribed'].includes(String(sp.status))?String(sp.status):'';
 const page=Math.max(1,parseInt(String(sp.page||'1'))||1);
 const where:any={storeId:null};
 if(q)where.email={contains:q};
 if(status)where.status=status;
 const weekAgo=new Date(Date.now()-7*864e5);
 const [total,filtered,subscribed,unsubscribed,newThisWeek]=await Promise.all([
  prisma.subscriber.count({where:{storeId:null}}),
  prisma.subscriber.count({where}),
  prisma.subscriber.count({where:{storeId:null,status:'subscribed'}}),
  prisma.subscriber.count({where:{storeId:null,status:'unsubscribed'}}),
  prisma.subscriber.count({where:{storeId:null,status:'subscribed',createdAt:{gte:weekAgo}}}),
 ]);
 const pages=Math.max(1,Math.ceil(filtered/PAGE_SIZE));
 // Clamp stale ?page= links to the last real page instead of an empty table.
 const currentPage=Math.min(page,pages);
 const subs=await prisma.subscriber.findMany({where,orderBy:{createdAt:'desc'},
  skip:(currentPage-1)*PAGE_SIZE,take:PAGE_SIZE});
 const qs=(p:number)=>{const u=new URLSearchParams();if(q)u.set('q',q);if(status)u.set('status',status);u.set('page',String(p));return `/owner/subscribers?${u}`};
 const stats:[string,number][]=[['Subscribed',subscribed],['Unsubscribed',unsubscribed],['New (7 days)',newThisWeek],['Total on list',total]];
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
  <p className="muted">{subscribed} people are subscribed on the Storvia landing page
   {unsubscribed>0?` (${unsubscribed} unsubscribed and will not receive mail)`:''}.
   Campaigns send via your SMTP mail — for drafts, tests and scheduling use{' '}
   <Link href="/owner/campaigns">Newsletter campaigns</Link>.</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:14,marginTop:18}}>
   {stats.map(([label,n],i)=><div key={label} className="card os-stat" style={{padding:16,animationDelay:`${i*70}ms`}}><div style={{fontSize:26,fontWeight:800}}>{n}</div><div className="muted">{label}</div></div>)}
  </div>
  <div style={{marginTop:18}}>
   <p className="muted" style={{marginBottom:8}}>Quick send goes to the {subscribed} subscribed
    {subscribed===1?' person':' people'} only — unsubscribed addresses are skipped.</p>
   <OwnerForm action="newsletter.send" button="Send campaign" fields={[
    {name:'subject',label:'Subject',placeholder:'Storvia news'},
    {name:'body',label:'Message',type:'textarea'},
   ]}/>
  </div>
  <form method="get" className="card" style={{marginTop:18,display:'flex',gap:10,flexWrap:'wrap',alignItems:'end'}}>
   <div style={{flex:'1 1 220px'}}><label htmlFor="os-q">Search email</label>
    <input className="input" id="os-q" name="q" type="search" defaultValue={q} placeholder="e.g. ahmed@example.com"/></div>
   <div><label htmlFor="os-status">Status</label>
    <CustomSelect className="input" id="os-status" name="status" defaultValue={status}>
     <option value="">All statuses</option><option value="subscribed">Subscribed</option><option value="pending">Pending confirm</option><option value="unsubscribed">Unsubscribed</option>
    </CustomSelect></div>
   <button className="btn" type="submit">Filter</button>
   {(q||status)&&<Link className="btn secondary" href="/owner/subscribers">Clear</Link>}
  </form>
  <div className="card os-table" style={{overflowX:'auto',marginTop:18}}><table>
   <caption className="muted" style={{textAlign:'left',paddingBottom:8}}>
    {filtered===total?`${total} subscriber${total===1?'':'s'}`:`${filtered} of ${total} subscribers match your filters`}
   </caption>
   <thead><tr><th scope="col">Email</th><th scope="col">Status</th><th scope="col">Joined</th><th scope="col">Actions</th></tr></thead>
   <tbody>{subs.length===0
    ?<tr><td colSpan={4} className="muted">{total===0?'No subscribers yet — the landing-page newsletter form adds people here.':<>No subscribers match. <Link href="/owner/subscribers">Clear filters</Link></>}</td></tr>
    :subs.map(s=><tr key={s.id} className="os-row">
      <td><a href={`mailto:${s.email}`}>{s.email}</a></td>
      <td><span className="pill"><span className="os-dot" aria-hidden="true" style={{background:s.status==='subscribed'?'#22c55e':'#f43f5e'}}/>{s.status}</span></td>
      <td>{s.createdAt.toLocaleDateString()}</td>
      <td><OwnerAction action="subscriber.delete" id={s.id} label="Remove" danger
        confirmText={`Remove ${s.email} from the platform newsletter list? This cannot be undone.`}/></td></tr>)}
   </tbody></table></div>
  {pages>1&&<nav className="row" aria-label="Subscribers pages" style={{marginTop:16,gap:10,alignItems:'center'}}>
   {currentPage>1&&<Link className="btn secondary small" href={qs(currentPage-1)} rel="prev">← Previous</Link>}
   <span className="muted" aria-current="page">Page {currentPage} of {pages} · showing {(currentPage-1)*PAGE_SIZE+1}–{Math.min(currentPage*PAGE_SIZE,filtered)} of {filtered}</span>
   {currentPage<pages&&<Link className="btn secondary small" href={qs(currentPage+1)} rel="next">Next →</Link>}
  </nav>}
 </div>
}
