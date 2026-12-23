import CustomSelect from '../../../components/custom-select';
import Link from 'next/link';
import {prisma} from '@/lib/prisma';
import {requireOwner} from '@/lib/auth';
import {OwnerUserActions} from '@/components/owner-user-actions';
import {parseOwnerUserFilters,ownerUserWhere} from '@/lib/owner-users';
export const dynamic='force-dynamic';
import {ownerEmail} from '@/lib/owner-role';
const PRIMARY_OWNER=ownerEmail(); // env-only, '' when unset
const PAGE_SIZE=25;
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const me=await requireOwner();
 const sp=await searchParams;
 const {q,role,status,verified}=parseOwnerUserFilters(k=>{const v=sp[k];return Array.isArray(v)?v[0]:v});
 const page=Math.max(1,parseInt(String(sp.page||'1'))||1);
 const where=ownerUserWhere({q,role,status,verified});
 const weekAgo=new Date(Date.now()-7*864e5);
 const [total,filtered,owners,suspended,unverified,newThisWeek]=await Promise.all([
  prisma.user.count(),prisma.user.count({where}),
  prisma.user.count({where:{role:'OWNER'} as any}),
  prisma.user.count({where:{status:'suspended'} as any}),
  prisma.user.count({where:{emailVerifiedAt:null}}),
  prisma.user.count({where:{createdAt:{gte:weekAgo}}}),
 ]);
 const pages=Math.max(1,Math.ceil(filtered/PAGE_SIZE));
 // Clamp out-of-range ?page= (stale link / shrunk filter) to the last real
 // page instead of showing a misleading empty "No users match" table.
 const currentPage=Math.min(page,pages);
 const users=await prisma.user.findMany({where,orderBy:{createdAt:'desc'},skip:(currentPage-1)*PAGE_SIZE,take:PAGE_SIZE,
  include:{stores:{select:{id:true,name:true,slug:true,plan:true,status:true},orderBy:{createdAt:'asc'}}}});
 const qs=(p:number)=>{const u=new URLSearchParams();if(q)u.set('q',q);if(role)u.set('role',role);if(status)u.set('status',status);if(verified)u.set('verified',verified);u.set('page',String(p));return `/owner/users?${u}`};
 const stats:[string,number][]=[['Total users',total],['Owners',owners],['Suspended',suspended],['Unverified',unverified],['New (7 days)',newThisWeek]];
 return <div>
  <style>{`
.ou-stat{background:linear-gradient(160deg,rgba(255,255,255,.92),rgba(255,255,255,.62));backdrop-filter:blur(16px) saturate(1.25);-webkit-backdrop-filter:blur(16px) saturate(1.25);border:1px solid rgba(255,255,255,.95);box-shadow:0 14px 34px rgba(90,110,160,.12),inset 0 1px 0 #fff;transition:transform .35s cubic-bezier(.22,1,.36,1),box-shadow .35s;animation:ouUp .6s cubic-bezier(.22,1,.36,1) both}
.ou-stat:hover{transform:translateY(-4px);box-shadow:0 22px 44px rgba(90,110,160,.18),inset 0 1px 0 #fff}
.ou-table{background:linear-gradient(165deg,rgba(255,255,255,.9),rgba(255,255,255,.66));backdrop-filter:blur(16px) saturate(1.2);-webkit-backdrop-filter:blur(16px) saturate(1.2);border:1px solid rgba(255,255,255,.95);box-shadow:0 18px 44px rgba(90,110,160,.12),inset 0 1px 0 #fff;animation:ouUp .6s .15s cubic-bezier(.22,1,.36,1) both}
.ou-row{transition:background .25s}
.ou-row:hover{background:rgba(255,255,255,.75)}
.ou-avatar{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;margin-right:10px;vertical-align:middle;font-weight:800;color:#334155;background:linear-gradient(145deg,#fff,rgba(219,234,254,.85));border:1px solid rgba(255,255,255,.95);box-shadow:0 6px 16px rgba(90,110,160,.16),inset 0 1px 0 #fff}
.ou-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}
@keyframes ouUp{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.ou-stat,.ou-table{animation:none;transition:none}}
`}</style>
  <h1>Users</h1><p className="muted">{filtered} of {total} accounts on Storvia{filtered!==total?' match your filters':''}.</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:14,marginTop:18}}>
   {stats.map(([label,n],i)=><div key={label} className="card ou-stat" style={{padding:16,animationDelay:`${i*70}ms`}}><div style={{fontSize:26,fontWeight:800}}>{n}</div><div className="muted">{label}</div></div>)}
  </div>
  <form method="get" className="card" style={{marginTop:18,display:'flex',gap:10,flexWrap:'wrap',alignItems:'end'}}>
   <div style={{flex:'1 1 220px'}}><label>Search name, email or store</label><input className="input" name="q" defaultValue={q} placeholder="e.g. ahmed@example.com"/></div>
   <div><label>Role</label><CustomSelect className="input" name="role" defaultValue={role}><option value="">All roles</option><option value="OWNER">Owner</option><option value="USER">User</option></CustomSelect></div>
   <div><label>Status</label><CustomSelect className="input" name="status" defaultValue={status}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></CustomSelect></div>
   <div><label>Email verified</label><CustomSelect className="input" name="verified" defaultValue={verified}><option value="">All</option><option value="yes">Verified</option><option value="no">Unverified</option></CustomSelect></div>
   <button className="btn" type="submit">Filter</button>
   {(q||role||status||verified)&&<Link className="btn secondary" href="/owner/users">Clear</Link>}
   <a className="btn secondary" download aria-label="Export filtered users as CSV"
    href={`/api/owner/users?${new URLSearchParams({...(q?{q}:{}),...(role?{role}:{}),...(status?{status}:{}),...(verified?{verified}:{}),format:'csv'})}`}>↓ Export CSV</a>
  </form>
  <div className="card ou-table" style={{overflowX:'auto',marginTop:18}}><table>
   <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Stores</th><th>Joined</th><th>Actions</th></tr></thead>
   <tbody>{users.length===0?<tr><td colSpan={6} className="muted">No users match. <Link href="/owner/users">Clear filters</Link></td></tr>
   :users.map(u=>{const isPrimary=!!PRIMARY_OWNER&&u.email.toLowerCase()===PRIMARY_OWNER;const isSelf=me?.id===u.id;return <tr key={u.id} className="ou-row">
    <td><span className="ou-avatar" aria-hidden="true">{(u.name||u.email).trim().charAt(0).toUpperCase()}</span><b>{u.name||'—'}</b>{isPrimary&&<span className="pill" style={{marginLeft:8}}>Primary owner</span>}{isSelf&&<span className="muted"> (you)</span>}
     <div className="muted">{u.email} · {u.emailVerifiedAt?'verified':'unverified'}</div></td>
    <td><span className="pill">{(u as any).role}</span></td>
    <td><span className="pill"><span className="ou-dot" style={{background:(u as any).status==='suspended'?'#f43f5e':'#22c55e'}}/>{(u as any).status}</span></td>
    <td>{u.stores.length===0?<span className="muted">No stores</span>:<div style={{display:'grid',gap:4}}>{u.stores.map(s=>
      <span key={s.id}><Link href={`/s/${s.slug}`}>{s.name}</Link> <span className="muted">/{s.slug} · {s.plan} · {s.status}</span></span>)}</div>}</td>
    <td>{u.createdAt.toLocaleDateString()}</td>
    <td>{isPrimary?<span className="muted">Protected</span>:
     <OwnerUserActions userId={u.id} email={u.email} status={(u as any).status} role={(u as any).role} isSelf={isSelf}/>}</td></tr>})}</tbody></table></div>
  {pages>1&&<nav className="row" aria-label="Users pages" style={{marginTop:16,gap:10,alignItems:'center'}}>
   {currentPage>1&&<Link className="btn secondary small" href={qs(currentPage-1)} rel="prev">← Previous</Link>}
   <span className="muted" aria-current="page">Page {currentPage} of {pages} · showing {(currentPage-1)*PAGE_SIZE+1}–{Math.min(currentPage*PAGE_SIZE,filtered)} of {filtered}</span>
   {currentPage<pages&&<Link className="btn secondary small" href={qs(currentPage+1)} rel="next">Next →</Link>}
  </nav>}
 </div>
}
