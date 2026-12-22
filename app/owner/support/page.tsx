import {SupportTickets} from '@/components/support-tickets';
export const dynamic = 'force-dynamic';
export default function Page() {
  return <div>
    <h1>Support tickets</h1>
    <p className="muted">Every ticket your users open from <b>/support</b> lands here in the database. Reply, set status/priority, assign, and keep internal notes the customer never sees. Your reply moves a ticket to <b>pending</b>; a customer reply reopens it.</p>
    <SupportTickets mode="owner"/>
  </div>;
}
