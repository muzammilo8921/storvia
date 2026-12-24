import {SettingsNav} from '@/components/settings-nav';
export default async function Layout({children,params}:{children:React.ReactNode;params:Promise<{storeSlug:string}>}){
  const {storeSlug}=await params;
  return <div className="set-shell"><SettingsNav slug={storeSlug}/><div className="set-main">{children}</div></div>;
}
