import {matchPanelSearch} from './text-fold';
/** "My stores" list (Agent 26): every store the signed-in user owns or is
 * staff on (invited/active), enriched for the /dashboard picker. Never
 * returns raw theme/sections/settings/apps blobs — only display fields. */
export type MyStore={
 id:string;name:string;slug:string;category:string;description:string;
 status:string;plan:string;role:'owner'|'staff';staffRole:string|null;
 themePreset:string;accent:string;currency:string;
 products:number;orders:number;pendingOrders:number;customers:number;revenue:number;
 createdAt:string;updatedAt:string;dashboardUrl:string;storefrontUrl:string;
};
export type MyStoresSummary={total:number;owned:number;staff:number;active:number;products:number;orders:number;pendingOrders:number;revenue:number};

export function summarizeMyStores(stores:MyStore[]):MyStoresSummary{
 return{total:stores.length,owned:stores.filter(s=>s.role==='owner').length,
  staff:stores.filter(s=>s.role==='staff').length,active:stores.filter(s=>s.status==='active').length,
  products:stores.reduce((a,s)=>a+s.products,0),orders:stores.reduce((a,s)=>a+s.orders,0),
  pendingOrders:stores.reduce((a,s)=>a+s.pendingOrders,0),revenue:stores.reduce((a,s)=>a+s.revenue,0)};
}

export type MyStoreQuery={q?:string;role?:string;status?:string;plan?:string;sort?:string};
/** Pure filter/sort shared by the page (client) and /api/my-stores. */
export function filterMyStores(stores:MyStore[],query:MyStoreQuery={}):MyStore[]{
 let out=stores.filter(s=>
  matchPanelSearch([s.name,s.slug,s.category,s.plan,s.themePreset].join(' '),query.q||'')&&
  (!query.role||query.role==='all'||s.role===query.role)&&
  (!query.status||query.status==='all'||s.status===query.status)&&
  (!query.plan||query.plan==='all'||s.plan===String(query.plan).toLowerCase()));
 const by:Record<string,(a:MyStore,b:MyStore)=>number>={
  recent:(a,b)=>b.updatedAt.localeCompare(a.updatedAt),oldest:(a,b)=>a.createdAt.localeCompare(b.createdAt),
  name:(a,b)=>a.name.localeCompare(b.name),revenue:(a,b)=>b.revenue-a.revenue,
  orders:(a,b)=>b.orders-a.orders,products:(a,b)=>b.products-a.products,
  pending:(a,b)=>b.pendingOrders-a.pendingOrders};
 const sortKey=String(query.sort||'recent');
 return out.sort(Object.prototype.hasOwnProperty.call(by,sortKey)?by[sortKey]:by.recent);
}
