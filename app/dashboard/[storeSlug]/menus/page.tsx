import {requireStore} from '@/lib/auth';import {parseJSON} from '@/lib/utils';
import {normalizeMenus} from '@/lib/menus';
import {menuTargetLists,normalizeMenuTargets} from '@/lib/menu-targets';
import {MenusEditor} from '@/components/menus-editor';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const theme=parseJSON<any>(ctx.store.theme,{});
 const targets=await menuTargetLists(ctx.store.id);
 const menus=normalizeMenus(theme);
 normalizeMenuTargets(menus as any,targets); // legacy slug targets -> IDs
 return <div><h1>Menus &amp; Navigation</h1>
  <p className="muted">Header, footer and mobile menus — up to 3 levels deep. Link to collections, products, pages, blog posts, policies or any URL.</p>
  <MenusEditor slug={storeSlug} initial={menus as any} targets={targets}/>
 </div>;
}
