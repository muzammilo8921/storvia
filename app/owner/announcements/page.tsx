import {listAnnouncements} from '@/lib/announcements';
import {AnnouncementManager} from '@/components/announcements';
export const dynamic='force-dynamic';
export const metadata={title:'Announcements'}; // dec30-next99 own tab title (was layout default)
export default async function Page(){
 const items=await listAnnouncements();
 return <div><h1>Announcements</h1><p className="muted">Shown on seller dashboards.</p>
 <AnnouncementManager items={items}/></div>
}
