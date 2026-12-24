import { requireStore } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { isOwnerAdmin } from '@/lib/tenant';
import { EmailTemplatesEditor } from '@/components/email-templates';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const ctx = await requireStore(storeSlug); if (!ctx || !isOwnerAdmin(ctx.role)) redirect(`/dashboard/${storeSlug}`);
  return <div><h1>Email templates</h1>
    <p className="muted">Customise the emails {ctx.store.name} sends customers — order confirmation is sent automatically at checkout. Use {'{{variables}}'} like {'{{customer_name}}'} and {'{{order_number}}'}; they are filled in for each real order.</p>
    <EmailTemplatesEditor slug={storeSlug} /></div>;
}
