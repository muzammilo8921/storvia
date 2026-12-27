import {redirect} from 'next/navigation';
// Features lives in Settings. Guessed /dashboard/<store>/features
// used to 404 after login — land on the real page instead.
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 redirect(`/dashboard/${storeSlug}/settings/features`);
}
