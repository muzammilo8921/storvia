import Link from 'next/link';
import {redirect} from 'next/navigation';
import {prisma} from '@/lib/prisma';
import {getUser} from '@/lib/auth';
import {Logo} from '@/components/ui';
import {LogoutButton} from '@/components/forms';
import {SupportTickets} from '@/components/support-tickets';
import {privatePageMetadata} from '@/lib/seo';
export const metadata=privatePageMetadata('Support');
export const dynamic = 'force-dynamic';
export default async function Page() {
  const user = await getUser();
  if (!user) redirect('/login?next=%2Fsupport');
  const stores = await prisma.store.findMany({
    where: {OR: [{ownerId: user.id}, {staff: {some: {email: user.email, status: 'active'}}}]},
    select: {slug: true, name: true}, orderBy: {name: 'asc'},
  }).catch(() => []);
  return <div>
    <header className="header"><div className="container header-in"><Logo/>
      <div className="row"><Link className="btn secondary small" href="/dashboard">My stores</Link>
      <span className="muted">{user.email}</span><LogoutButton/></div></div></header>
    <div className="container" style={{paddingTop: 40, paddingBottom: 60}}>
      <h1 style={{margin: '0 0 6px', letterSpacing: -1}}>Storvia support</h1>
      <p className="muted">Open a ticket and the Storvia owner replies right here. Pick your store so we can help faster.</p>
      <SupportTickets mode="user" stores={stores}/>
    </div>
  </div>;
}
