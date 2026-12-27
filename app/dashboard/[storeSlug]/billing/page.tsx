import {redirect} from 'next/navigation';
// Billing lives in Settings (one home, shell kept). The guessed/old
// /dashboard/<store>/billing path used to 404 after login (recheck
// FAIL "billing route") — land on the real page instead.
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 redirect(`/dashboard/${storeSlug}/settings/billing`);
}
