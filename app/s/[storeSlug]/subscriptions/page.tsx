import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';
import {SubscriptionManage} from '@/components/subscription-manage';
export const dynamic = 'force-dynamic';
export const metadata = {title: 'Manage subscription', robots: {index: false, follow: false}};
export default async function Page({params, searchParams}: {
  params: Promise<{storeSlug: string}>; searchParams: Promise<{token?: string}>;
}) {
  const {storeSlug} = await params;
  const sp = await searchParams;
  const store = await getStore(storeSlug).catch(() => null);
  if (!store) notFound();
  return <div><h1 style={{textAlign: 'center'}}>Your subscription</h1>
    <SubscriptionManage slug={storeSlug} token={String(sp.token || '').slice(0, 200)}/></div>;
}
