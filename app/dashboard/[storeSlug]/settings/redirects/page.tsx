import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {isOwnerAdmin} from '@/lib/tenant';
import {RedirectsManager} from '@/components/redirects-manager';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const ctx=await requireStore(storeSlug);if(!ctx)return null;
 const [redirects,notFound]=await Promise.all([
  prisma.urlRedirect.findMany({where:{storeId:ctx.store.id},orderBy:{fromPath:'asc'},take:1000}),
  prisma.notFoundHit.findMany({where:{storeId:ctx.store.id},orderBy:{lastHitAt:'desc'},take:200}).catch(()=>[]),
 ]);
 return <div><h1>Redirects</h1>
 <p className="muted">Forward old addresses to new ones so Google results and shared links keep working.</p>
 <RedirectsManager slug={storeSlug} canEdit={isOwnerAdmin(ctx.role)}
  initial={JSON.parse(JSON.stringify(redirects))} notFound={JSON.parse(JSON.stringify(notFound))}/>
 </div>;
}
