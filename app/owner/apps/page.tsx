import {ownerAppsOverview} from '@/lib/owner-apps';
import {OwnerAppsPanel} from '@/components/owner-apps';
export const dynamic='force-dynamic';
export const metadata={title:'Apps management'}; // dec30-next99 own tab title (was layout default)
export default async function Page(){
 const d=await ownerAppsOverview();
 const top=[...d.catalog].sort((a,b)=>b.installs-a.installs)[0];
 return <div><h1>Apps management</h1>
 <p className="muted">Control the platform app catalog, see adoption across every store, and install or remove apps on any store.</p>
 <div className="grid grid3" style={{marginTop:18}}>
  <div className="card"><p className="muted">Enabled apps</p><div className="price">{d.enabledApps}<span className="muted" style={{fontSize:15}}> / {d.catalog.length}</span></div></div>
  <div className="card"><p className="muted">Total installs</p><div className="price">{d.totalInstalls}</div><p className="muted">across {d.totalStores} stores</p></div>
  <div className="card"><p className="muted">Most installed</p><div className="price" style={{fontSize:26}}>{top&&top.installs?top.name:'—'}</div>
   <p className="muted">{top?`${top.installs} installs · ${top.adoption}% adoption`:''}</p></div>
 </div>
 <OwnerAppsPanel catalog={d.catalog} stores={d.stores}/>
 </div>
}
