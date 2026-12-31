import { requireStore } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { isOwnerAdmin } from '@/lib/tenant';
import { EmailTemplatesEditor } from '@/components/email-templates';
export const dynamic = 'force-dynamic';
export const metadata={title:'Email templates'}; // dec30-next99 own tab title (was layout default)
export default async function Page({ params }: { params: Promise<{ storeSlug: string }> }) {
  const { storeSlug } = await params;
  const ctx = await requireStore(storeSlug); if (!ctx || !isOwnerAdmin(ctx.role)) redirect(`/dashboard/${storeSlug}`);
  return <div><h1>Email templates</h1>
    <p className="muted">Emails {ctx.store.name} sends customers. {'{{variables}}'} fill in per order.</p>
    <EmailTemplatesEditor slug={storeSlug} /></div>;
}
