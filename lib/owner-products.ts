import {prisma} from './prisma';
import {panelSearchWordVariants} from './text-fold';

// Owner products overview: every product on every store, platform-wide.
export const PRODUCT_STATUSES=['active','draft','archived'] as const;
export const LOW_STOCK=5;

export type OwnerProductFilters={q:string;status:string;store:string;stock:string;sort:string};

export function parseOwnerProductFilters(get:(k:string)=>string|null|undefined):OwnerProductFilters{
 const status=get('status')||'';
 const stock=get('stock')||'';
 const sort=get('sort')||'newest';
 return {
  q:(get('q')||'').trim().slice(0,120),
  status:(PRODUCT_STATUSES as readonly string[]).includes(status)?status:'',
  store:(get('store')||'').slice(0,80),
  stock:['out','low','in','featured'].includes(stock)?stock:'',
  sort:['newest','oldest','price-high','price-low','stock-low','title'].includes(sort)?sort:'newest',
 };
}

export function ownerProductWhere(f:OwnerProductFilters){
 const where:any={};
 if(f.status)where.status=f.status;
 if(f.store)where.store={slug:f.store};
 if(f.stock==='out')where.stock={lte:0};
 if(f.stock==='low')where.stock={gt:0,lte:LOW_STOCK};
 if(f.stock==='in')where.stock={gt:LOW_STOCK};
 if(f.stock==='featured')where.featured=true;
 if(f.q)where.AND=panelSearchWordVariants(f.q).map(vs=>({OR:vs.flatMap(v=>[
  {title:{contains:v,mode:'insensitive'}},{sku:{contains:v,mode:'insensitive'}},
  {slug:{contains:v,mode:'insensitive'}},{description:{contains:v,mode:'insensitive'}},
  {store:{name:{contains:v,mode:'insensitive'}}},
  {store:{owner:{email:{contains:v,mode:'insensitive'}}}},
 ])})); // dec31-next119
 return where;
}

export function ownerProductOrderBy(sort:string):any{
 switch(sort){
  case 'oldest':return{createdAt:'asc'};
  case 'price-high':return{price:'desc'};
  case 'price-low':return{price:'asc'};
  case 'stock-low':return{stock:'asc'};
  case 'title':return{title:'asc'};
  default:return{createdAt:'desc'};
 }
}

/** Units sold + revenue per productId, excluding cancelled orders. */
export async function productSales(){
 const items=await prisma.orderItem.findMany({
  where:{productId:{not:null},order:{status:{not:'cancelled'}}},
  select:{productId:true,quantity:true,price:true},
 });
 const map=new Map<string,{units:number;revenue:number}>();
 for(const i of items){
  if(!i.productId)continue;
  const t=map.get(i.productId)||{units:0,revenue:0};
  t.units+=i.quantity;t.revenue+=i.price*i.quantity;map.set(i.productId,t);
 }
 return map;
}

export async function ownerProductStats(){
 const [total,byStatus,outOfStock,lowStock,featured,agg,storesWithProducts,all]=await Promise.all([
  prisma.product.count(),
  prisma.product.groupBy({by:['status'],_count:{_all:true}}),
  prisma.product.count({where:{status:'active',stock:{lte:0}}}),
  prisma.product.count({where:{status:'active',stock:{gt:0,lte:LOW_STOCK}}}),
  prisma.product.count({where:{featured:true}}),
  prisma.product.aggregate({_avg:{price:true},_sum:{stock:true}}),
  prisma.product.groupBy({by:['storeId']}),
  // Light columns only, for inventory value + per-store rollup.
  prisma.product.findMany({select:{price:true,stock:true,status:true,storeId:true,
   store:{select:{name:true,slug:true}}}}),
 ]);
 const inventoryValue=all.reduce((a,p)=>a+p.price*Math.max(0,p.stock),0);
 const storeMap=new Map<string,{name:string;slug:string;products:number;active:number;value:number}>();
 for(const p of all){
  const t=storeMap.get(p.storeId)||{name:p.store.name,slug:p.store.slug,products:0,active:0,value:0};
  t.products++;if(p.status==='active')t.active++;t.value+=p.price*Math.max(0,p.stock);
  storeMap.set(p.storeId,t);
 }
 const statusCount=(s:string)=>byStatus.find(r=>r.status===s)?._count._all||0;
 return {
  total,active:statusCount('active'),draft:statusCount('draft'),archived:statusCount('archived'),
  outOfStock,lowStock,featured,
  avgPrice:agg._avg.price||0,totalStock:agg._sum.stock||0,
  storesWithProducts:storesWithProducts.length,inventoryValue,
  topStores:[...storeMap.values()].sort((a,b)=>b.products-a.products).slice(0,6),
 };
}
