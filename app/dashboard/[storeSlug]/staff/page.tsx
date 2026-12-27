import {redirect} from 'next/navigation';
// Staff lives in Settings (one home, shell kept). Legacy path redirects.
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 redirect(`/dashboard/${storeSlug}/settings/staff`);
}
