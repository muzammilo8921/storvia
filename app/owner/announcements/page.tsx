import {listAnnouncements} from '@/lib/announcements';
import {AnnouncementManager} from '@/components/announcements';
export const dynamic='force-dynamic';
export default async function Page(){
 const items=await listAnnouncements();
 return <div><h1>Announcements</h1><p className="muted">Live announcements show on every seller dashboard (store list and inside each store). Schedule, pin, target an audience, add a button, or email all users.</p>
 <AnnouncementManager items={items}/></div>
}
