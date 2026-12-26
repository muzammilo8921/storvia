import {redirect} from 'next/navigation';
import {requireStore} from '@/lib/auth';
import {parseJSON,defaultTheme,defaultSections} from '@/lib/utils';
import {normalizeHeaderFooter} from '@/lib/header-footer';
import {sanitizeColorsFonts} from '@/lib/theme-editor';
import {prisma} from '@/lib/prisma';
import {ThemesHome} from '@/components/themes-home';
import {ThemeUpdateBanner} from '@/components/theme-update-banner';
import {getEnabledThemePresets} from '@/lib/owner-themes';
import {listThemes,serializeTheme} from '@/lib/theme-drafts';
import '../../../theme-editor-glass.css';
export const dynamic='force-dynamic';
export const metadata={title:'Themes'};
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;
 const ctx=await requireStore(storeSlug);
 if(!ctx)redirect('/dashboard');
 const theme=sanitizeColorsFonts({...defaultTheme,...parseJSON<any>(ctx.store.theme,{})});
 const sections=parseJSON<any[]>(ctx.store.sections,defaultSections);
 const {header,footer}=normalizeHeaderFooter(theme);
 const library=await listThemes(ctx.store).then(({live,drafts,snapshots,saved})=>({
  live:live?serializeTheme(live,true):null,
  drafts:drafts.map((d:any)=>serializeTheme(d,true)),
  snapshots:snapshots.map((x:any)=>({id:x.id,name:x.name,label:x.label,
   createdAt:new Date(x.createdAt).toISOString()})),
  savedSections:saved.map((x:any)=>({id:x.id,name:x.name,
   section:JSON.parse(x.section||'{}'),
   createdAt:new Date(x.createdAt).toISOString()})),
 })).catch(()=>null); // drafts table not pushed yet: editor loads from live cache
 const [products,collections,presets]=await Promise.all([
  prisma.product.findMany({where:{storeId:ctx.store.id,status:'active'},
   orderBy:{createdAt:'desc'},take:48,include:{collection:{select:{slug:true}}}}),
  prisma.collection.findMany({where:{storeId:ctx.store.id},orderBy:{createdAt:'asc'},
   include:{_count:{select:{products:{where:{status:'active'}}}}}}),
  getEnabledThemePresets().catch(()=>[]),
 ]);
 return <><ThemeUpdateBanner slug={storeSlug}/><ThemesHome canManage={ctx.role==='owner'||ctx.role==='admin'} slug={storeSlug} storeName={ctx.store.name}
  storeDescription={ctx.store.description||ctx.store.category}
  initialTheme={theme} initialSections={sections}
  initialHeader={header} initialFooter={footer} presets={presets} initialLibrary={library as any}
  products={products.map(p=>({id:p.id,title:p.title,price:p.price,compareAt:p.compareAt,
   image:p.image,stock:p.stock,featured:p.featured,
   collectionSlug:p.collection?.slug||'',createdAt:p.createdAt.toISOString()}))}
  collections={collections.map(c=>({id:c.id,title:c.title,slug:c.slug,
   description:c.description,image:c.image,count:c._count.products}))}/></>;
}
