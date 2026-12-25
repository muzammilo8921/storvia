import {SettingsNav} from '@/components/settings-nav';
import {requireStore} from '@/lib/auth';import {redirect} from 'next/navigation';
export default async function Layout({children,params}:{children:React.ReactNode;params:Promise<{storeSlug:string}>}){
  const {storeSlug}=await params;
  const ctx=await requireStore(storeSlug);
  if(!ctx)redirect('/login');
  const isAdmin=ctx.role==='owner'||ctx.role==='admin';
  return <div className="set-shell">{isAdmin&&<SettingsNav slug={storeSlug}/>}<div className="set-main">{children}</div></div>;
}
