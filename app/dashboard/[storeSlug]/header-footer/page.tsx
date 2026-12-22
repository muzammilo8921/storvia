import {requireStore} from '@/lib/auth';import {parseJSON,defaultTheme} from '@/lib/utils';
import {normalizeHeaderFooter} from '@/lib/header-footer';
import {HeaderFooterEditor} from '@/components/header-footer-editor';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const theme={...defaultTheme,...parseJSON<any>(ctx.store.theme,{})};
 const {header,footer}=normalizeHeaderFooter(theme);
 return <div><h1>Header &amp; Footer</h1>
  <p className="muted">Logo, navigation menu, announcement bar and footer columns — saved to your store theme and shown on every storefront page.</p>
  <HeaderFooterEditor slug={storeSlug} storeName={ctx.store.name} theme={theme} initialHeader={header} initialFooter={footer}/>
 </div>;
}
