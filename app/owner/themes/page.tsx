import {prisma} from '@/lib/prisma';
import {parseJSON} from '@/lib/utils';
import {getOwnerThemes} from '@/lib/owner-themes';
import {OwnerThemes} from '@/components/owner-themes';
export const dynamic='force-dynamic';
export default async function Page(){
  const [catalog,stores]=await Promise.all([
    getOwnerThemes(),
    prisma.store.findMany({select:{id:true,name:true,slug:true,plan:true,status:true,theme:true,owner:{select:{email:true}}},orderBy:{createdAt:'desc'},take:500}),
  ]);
  return <div>
    <h1>Themes</h1>
    <p className="muted">Manage the platform theme catalog: edit built-in themes, create custom themes, enable/disable,
    set the default for new stores, and apply a theme to any store (the store keeps its own hero text and announcement).
    Disabling hides a theme from pickers without changing stores already using it.</p>
    <OwnerThemes initialThemes={catalog.themes} totalStores={catalog.totalStores} customised={catalog.customised}
      stores={stores.map(s=>({id:s.id,name:s.name,slug:s.slug,plan:s.plan,status:s.status,ownerEmail:s.owner.email,preset:parseJSON<any>(s.theme,{})?.preset||'custom'}))}/>
  </div>;
}
