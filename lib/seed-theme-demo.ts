import {prisma} from './prisma';
import {slugify} from './utils';
import {demoProductsForTheme} from './theme-demo-products';

/** Auto-add the theme's own demo products when a theme is applied/selected.
 * Only when the store has NO products — never pollutes a real catalogue.
 * Returns how many were added. Never throws (theme save must not fail). */
export async function seedThemeDemoProducts(storeId:string,preset?:string|null):Promise<number>{
 try{
  const count=await prisma.product.count({where:{storeId}});
  if(count>0)return 0;
  const products=demoProductsForTheme(preset);
  let col=await prisma.collection.findFirst({where:{storeId},orderBy:{createdAt:'asc'}});
  if(!col)col=await prisma.collection.create({data:{storeId,title:'Featured',slug:'featured',
   description:'Demo collection — edit or delete anytime.',image:products[0]?.image||''}});
  let added=0;
  for(const prod of products){
   const created=await prisma.product.create({data:{storeId,collectionId:col.id,
    slug:slugify(prod.title),sku:slugify(prod.title).toUpperCase(),...prod}}).catch(()=>null);
   if(created){added++;
    await prisma.variant.create({data:{productId:created.id,title:'Default',price:prod.price,stock:prod.stock,sku:created.sku}}).catch(()=>null);}
  }
  return added;
 }catch{return 0;}
}
