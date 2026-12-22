import {randomUUID} from 'crypto';
import {prisma} from './prisma';
import {hasApp} from './apps';
import {sendMail} from './mailer';

// Back in Stock app (agent 65): real per-product notify-me requests.
// The StockAlert model is in prisma/schema.prisma; this module talks to the
// table with raw SQL (creating it IF NOT EXISTS, Prisma-compatible columns:
// DateTime = integer epoch-ms) so the feature works even before the next
// `prisma generate` / `prisma db push`. When stock goes above 0 (inventory
// restock, or a manual dashboard notify) every pending requester is emailed
// once and marked notified. Re-subscribing after a notification resets the
// row to pending for the next sell-out.

const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] as string));

let tableReady:Promise<void>|null=null;
function ensureTable():Promise<void>{
 if(!tableReady)tableReady=(async()=>{
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "StockAlert" (
   "id" TEXT NOT NULL PRIMARY KEY,
   "storeId" TEXT NOT NULL,
   "productId" TEXT NOT NULL,
   "email" TEXT NOT NULL,
   "status" TEXT NOT NULL DEFAULT 'pending',
   "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
   "notifiedAt" DATETIME,
   CONSTRAINT "StockAlert_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
   CONSTRAINT "StockAlert_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE CASCADE ON UPDATE CASCADE)`);
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "StockAlert_productId_email_key" ON "StockAlert"("productId","email")`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "StockAlert_storeId_status_idx" ON "StockAlert"("storeId","status")`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "StockAlert_productId_status_idx" ON "StockAlert"("productId","status")`);
 })().catch(e=>{tableReady=null;throw e});
 return tableReady;
}

export type StockAlertRow={id:string;storeId:string;productId:string;email:string;status:string;createdAt:number;notifiedAt:number|null};
export type SubscribeResult={ok:true;already:boolean}|{ok:false;status:number;error:string};

export async function subscribeStockAlert(storeSlug:string,productId:string,emailRaw:string):Promise<SubscribeResult>{
 const email=emailRaw.toLowerCase().trim();
 const store=await prisma.store.findUnique({where:{slug:storeSlug}});
 if(!store||store.status!=='active')return{ok:false,status:404,error:'Store not found'};
 if(!hasApp(store,'backinstock'))return{ok:false,status:403,error:'Back in Stock app is not installed on this store.'};
 const product=await prisma.product.findFirst({where:{id:productId,storeId:store.id,status:'active'}});
 if(!product)return{ok:false,status:404,error:'Product not found'};
 if(product.stock>0)return{ok:false,status:409,error:'This product is already in stock.'};
 await ensureTable();
 const rows=await prisma.$queryRawUnsafe<StockAlertRow[]>(
  `SELECT * FROM "StockAlert" WHERE "productId"=? AND "email"=? LIMIT 1`,productId,email);
 if(rows[0]?.status==='pending')return{ok:true,already:true};
 if(rows[0])await prisma.$executeRawUnsafe(
  `UPDATE "StockAlert" SET "status"='pending',"notifiedAt"=NULL,"storeId"=? WHERE "id"=?`,store.id,rows[0].id);
 else await prisma.$executeRawUnsafe(
  `INSERT INTO "StockAlert" ("id","storeId","productId","email","status","createdAt") VALUES (?,?,?,?, 'pending', ?)`,
  randomUUID(),store.id,productId,email,Date.now());
 return{ok:true,already:false};
}

/** Email every pending requester for a product that is back in stock. Returns how many were emailed. */
export async function notifyBackInStock(productId:string):Promise<number>{
 const product=await prisma.product.findUnique({where:{id:productId},include:{store:true}});
 if(!product||product.stock<=0||product.status!=='active')return 0;
 if(!hasApp(product.store,'backinstock'))return 0;
 await ensureTable();
 const pending=await prisma.$queryRawUnsafe<StockAlertRow[]>(
  `SELECT * FROM "StockAlert" WHERE "productId"=? AND "status"='pending' LIMIT 500`,productId);
 if(pending.length===0)return 0;
 const base=(process.env.NEXT_PUBLIC_APP_URL||process.env.APP_URL||'').replace(/\/$/,'');
 const url=`${base}/s/${product.store.slug}/product/${product.id}`;
 let sent=0;
 for(const alert of pending){
  try{
   await sendMail(alert.email,`${product.title} is back in stock at ${product.store.name}`,
    `<div style="font-family:sans-serif"><h2>Good news!</h2><p><b>${esc(product.title)}</b> is back in stock at <b>${esc(product.store.name)}</b>.</p><p><a href="${esc(url)}">View the product</a> — stock is limited, order soon.</p></div>`,
    `${product.title} is back in stock at ${product.store.name}. View it: ${url}`);
   await prisma.$executeRawUnsafe(
    `UPDATE "StockAlert" SET "status"='notified',"notifiedAt"=? WHERE "id"=?`,Date.now(),alert.id);
   sent++;
  }catch{/* leave pending so a later restock/manual notify retries */}
 }
 return sent;
}

/** Fire-and-forget wrapper for restock paths: never break the stock update. */
export async function notifyBackInStockSafe(productId:string):Promise<void>{
 try{await notifyBackInStock(productId)}catch{}
}

export async function listStockAlerts(storeId:string){
 await ensureTable();
 const alerts=await prisma.$queryRawUnsafe<(StockAlertRow&{productTitle:string;productStock:number;productImage:string})[]>(
  `SELECT a.*, p."title" AS productTitle, p."stock" AS productStock, p."image" AS productImage
   FROM "StockAlert" a JOIN "Product" p ON p."id"=a."productId"
   WHERE a."storeId"=? ORDER BY a."createdAt" DESC LIMIT 500`,storeId);
 return{
  alerts:alerts.map(a=>({...a,product:{id:a.productId,title:a.productTitle,stock:a.productStock,image:a.productImage}})),
  pending:alerts.filter(a=>a.status==='pending').length,
  notified:alerts.filter(a=>a.status==='notified').length,
 };
}
