import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {isOwnerAdmin} from '@/lib/tenant';
import {RedirectsManager} from '@/components/redirects-manager';
export const dynamic='force-dynamic';
export const metadata={title:'Redirects'}; // dec30-next99 own tab title (was layout default)
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const [redirects,redirectTotal,notFound,notFoundTotal]=await Promise.all([
  prisma.urlRedirect.findMany({where:{storeId:ctx.store.id},orderBy:[{fromPath:'asc'},{id:'asc'}],take:1000}),
  prisma.urlRedirect.count({where:{storeId:ctx.store.id}}).catch(()=>0),
  prisma.notFoundHit.findMany({where:{storeId:ctx.store.id},orderBy:[{lastHitAt:'desc'},{id:'desc'}],take:200}).catch(()=>[]),
  prisma.notFoundHit.count({where:{storeId:ctx.store.id}}).catch(()=>0),
 ]);
 return <div><h1>Redirects</h1>
 <p className="muted">Forward old addresses to new ones so Google results and shared links keep working.</p>
 <RedirectsManager slug={storeSlug} canEdit={isOwnerAdmin(ctx.role)}
  initial={JSON.parse(JSON.stringify(redirects))} notFound={JSON.parse(JSON.stringify(notFound))}
  redirectTotal={redirectTotal} notFoundTotal={notFoundTotal}/>
 </div>;
}
