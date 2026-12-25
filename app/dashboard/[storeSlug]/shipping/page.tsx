import {redirect} from 'next/navigation';
// Shipping lives in Settings (one editor only). This legacy path used to
// render a second copy of the zones editor without the owner/admin gate.
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 redirect(`/dashboard/${storeSlug}/settings/shipping`);
}
