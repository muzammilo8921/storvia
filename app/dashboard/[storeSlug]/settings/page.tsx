import {requireStore} from '@/lib/auth';import {parseStoreSettings} from '@/lib/store-settings';import {StoreSettingsForm} from '@/components/store-settings-form';
import {MetaPixelConnect} from '@/components/meta-pixel-connect';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 return <div><h1>Settings</h1><p className="muted">Store profile, shipping, taxes, payments, availability, SEO and pixels.</p>
 <StoreSettingsForm slug={storeSlug} name={ctx.store.name} category={ctx.store.category} description={ctx.store.description}
  plan={(ctx.store as any).plan||'free'} status={(ctx.store as any).status||'active'}
  initial={{...parseStoreSettings(ctx.store.settings),metaCapiToken:undefined}}/>
 <p style={{marginTop:20}}><a className="btn secondary" href={`/dashboard/${storeSlug}/settings/checkout`}>Checkout settings →</a></p><MetaPixelConnect slug={storeSlug}/></div>
}
