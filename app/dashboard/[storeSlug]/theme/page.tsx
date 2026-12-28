import {redirect} from 'next/navigation';
import {requireStore} from '@/lib/auth';
import {parseJSON,defaultTheme,defaultSections} from '@/lib/utils';
import {normalizeHeaderFooter} from '@/lib/header-footer';
import {sanitizeColorsFonts} from '@/lib/theme-editor';
import {prisma} from '@/lib/prisma';
import {publicProduct} from '@/lib/public-product';
import {attachBundleAvailability} from '@/lib/product-types-server';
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
  // dec28-next34: preview DTO must carry variants/kind/bundle truth or
  // preview cards/sections disagree with live (base price, false sold
  // out, hideSoldOut hiding buyable variant/virtual/bundle items).
  prisma.product.findMany({where:{storeId:ctx.store.id,status:'active'},
   orderBy:{createdAt:'desc'},take:48,
   select:{id:true,slug:true,title:true,price:true,compareAt:true,image:true,stock:true,
    featured:true,media:true,kind:true,description:true,shortDescription:true,tags:true,
    vendor:true,productType:true,status:true,visibility:true,publishAt:true,memberOnly:true,
    reviewsEnabled:true,preorderReleaseAt:true,preorderDepositPercent:true,weightKg:true,
    requiresShipping:true,options:true,createdAt:true,collection:{select:{slug:true,title:true}},
    variants:{where:{active:true},orderBy:{position:'asc'},take:200,
     select:{id:true,title:true,price:true,compareAt:true,stock:true,image:true,optionValues:true,
      weightKg:true,trackStock:true,backorder:true,requiresShipping:true,active:true,isDefault:true,position:true}}}}),
  prisma.collection.findMany({where:{storeId:ctx.store.id},orderBy:{createdAt:'asc'},
   include:{_count:{select:{products:{where:{status:'active'}}}}}}),
  getEnabledThemePresets().catch(()=>[]),
 ]);
 await attachBundleAvailability(ctx.store.id,products as any[]);
 return <><ThemeUpdateBanner slug={storeSlug}/><ThemesHome canManage={ctx.role==='owner'||ctx.role==='admin'} slug={storeSlug} storeName={ctx.store.name}
  storeDescription={ctx.store.description||ctx.store.category}
  initialTheme={theme} initialSections={sections}
  initialHeader={header} initialFooter={footer} presets={presets} initialLibrary={library as any}
  products={products.map(p=>publicProduct(p))}
  collections={collections.map(c=>({id:c.id,title:c.title,slug:c.slug,
   description:c.description,image:c.image,count:c._count.products}))}/></>;
}
