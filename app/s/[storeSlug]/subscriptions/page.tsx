import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';
import {SubscriptionManage} from '@/components/subscription-manage';
export const dynamic = 'force-dynamic';
export const metadata = {title: 'Meri subscription', robots: {index: false, follow: false}};
export default async function Page({params, searchParams}: {
  params: Promise<{storeSlug: string}>; searchParams: Promise<{token?: string}>;
}) {
  const {storeSlug} = await params;
  const sp = await searchParams;
  const firstParam=(v:any)=>Array.isArray(v)?String(v[0]||''):String(v||''); // dec29-next77: ?q=a&q=b array "a,b" talash/filter ban jata tha, pehla wala hi sach
  const store = await getStore(storeSlug).catch(() => null);
  if (!store) notFound();
  return <div><h1 style={{textAlign: 'center'}}>Meri subscription</h1>
    <SubscriptionManage slug={storeSlug} token={firstParam(sp.token).slice(0, 200)}/></div>;
}
