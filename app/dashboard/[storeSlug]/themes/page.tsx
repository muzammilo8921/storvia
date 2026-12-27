import {redirect} from 'next/navigation';
// Themes page route is singular (/theme); the plural guess used to
// 404 after login — land on the real page instead.
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 redirect(`/dashboard/${storeSlug}/theme`);
}
