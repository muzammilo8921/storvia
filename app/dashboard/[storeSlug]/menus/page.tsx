import {requireStore} from '@/lib/auth';import {parseJSON} from '@/lib/utils';
import {redirect} from 'next/navigation';import {isOwnerAdmin} from '@/lib/tenant';
import {normalizeMenus} from '@/lib/menus';
import {menuTargetLists,normalizeMenuTargets} from '@/lib/menu-targets';
import {MenusEditor} from '@/components/menus-editor';
export const dynamic='force-dynamic';
export const metadata={title:'Menus & Navigation'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);
 // dec31-next111: menus editor is owner/admin only (API 403s staff).
 if(!ctx||!isOwnerAdmin(ctx.role))redirect(`/dashboard/${storeSlug}`);
 const theme=parseJSON<any>(ctx.store.theme,{});
 const targets=await menuTargetLists(ctx.store.id);
 const menus=normalizeMenus(theme);
 normalizeMenuTargets(menus as any,targets); // legacy slug targets -> IDs
 return <div><h1>Menus &amp; Navigation</h1>
  <p className="muted">Header, footer and mobile menus.</p>
  <MenusEditor slug={storeSlug} initial={menus as any} targets={targets}/>
 </div>;
}
