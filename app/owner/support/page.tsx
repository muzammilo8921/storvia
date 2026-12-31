import {SupportTickets} from '@/components/support-tickets';
export const dynamic = 'force-dynamic';
export const metadata={title:'Support tickets'}; // dec30-next99 own tab title (was layout default)
export default function Page() {
  return <div>
    <h1>Support tickets</h1>
    <SupportTickets mode="owner"/>
  </div>;
}
