import {notFound} from 'next/navigation';import {getStore} from '@/lib/store';import {prisma} from '@/lib/prisma';import {renderPageBody} from '@/lib/pages-editor';
export const dynamic='force-dynamic';
async function load(storeSlug:string,pageSlug:string){
 const store=await getStore(storeSlug);if(!store)return null;
 const page=await prisma.page.findFirst({where:{storeId:store.id,slug:pageSlug,published:true}});
 return page?{store,page}:null;
}
export async function generateMetadata({params}:{params:Promise<{storeSlug:string;pageSlug:string}>}){
 const {storeSlug,pageSlug}=await params;const found=await load(storeSlug,pageSlug);
 if(!found)return {title:'Page not found'};
 const description=found.page.body.replace(/[#>*`\-]|\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\s+/g,' ').trim().slice(0,160);
 return {title:`${found.page.title} · ${found.store.name}`,description};
}
export default async function Page({params}:{params:Promise<{storeSlug:string;pageSlug:string}>}){
 const {storeSlug,pageSlug}=await params;const found=await load(storeSlug,pageSlug);
 if(!found)notFound();
 const {page}=found;
 return <div style={{maxWidth:760,margin:'0 auto',lineHeight:1.8,overflowWrap:'anywhere'}}>
  <h1>{page.title}</h1>
  <div className="sv-prose" dangerouslySetInnerHTML={{__html:renderPageBody(page.body)}}/>
 </div>;
}
