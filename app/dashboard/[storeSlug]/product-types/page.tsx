import {redirect} from 'next/navigation';
import {requireStore} from '@/lib/auth';
import {isOwnerAdmin} from '@/lib/tenant';
import {ProductTypesManager} from '@/components/product-types-manager';
export const dynamic = 'force-dynamic';
export const metadata = {title: 'Digital, bundles & subscriptions'};
export default async function Page({params}: {params: Promise<{storeSlug: string}>}) {
  const {storeSlug} = await params;
  const ctx = await requireStore(storeSlug);
  if (!ctx || !isOwnerAdmin(ctx.role)) redirect(`/dashboard/${storeSlug}`);
  return <div><h1>Digital, bundles &amp; subscriptions</h1>
    <ProductTypesManager slug={storeSlug}/></div>;
}
