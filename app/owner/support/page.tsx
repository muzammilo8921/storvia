import {SupportTickets} from '@/components/support-tickets';
export const dynamic = 'force-dynamic';
export default function Page() {
  return <div>
    <h1>Support tickets</h1>
    <SupportTickets mode="owner"/>
  </div>;
}
