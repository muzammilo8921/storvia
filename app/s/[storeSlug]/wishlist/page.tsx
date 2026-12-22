import {notFound} from 'next/navigation';
import {getStore} from '@/lib/store';import {hasApp} from '@/lib/apps';import {prisma} from '@/lib/prisma';
import {WishlistViewFull} from '@/components/wishlist';
export const dynamic='force-dynamic';
export const metadata={title:'Wishlist',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{storeSlug:string}>}){
 const {storeSlug}=await params;const store=await getStore(storeSlug);
 if(!store||!hasApp(store as any,'wishlist'))notFound();
 // Live catalog so saved items show current price/stock and deleted or
 // unpublished products are pruned instead of moving to cart at a stale price.
 const catalog=await prisma.product.findMany({where:{storeId:store.id,status:'active'},
  select:{id:true,title:true,price:true,image:true,stock:true}});
 return <div><h1>♥ Wishlist</h1><WishlistViewFull slug={storeSlug} currency={store.themeObj.currency||'Rs'} catalog={catalog}/></div>
}
