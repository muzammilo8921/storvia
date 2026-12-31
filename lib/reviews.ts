import {prisma} from './prisma';
import {canonicalEmailIdentity,emailCandidateWhere,sameEmailIdentity} from './email-identity';
import {findCandidate} from './candidate-scan'; // dec29-next70 paged candidate scan
export type ReviewLike={rating:number};
export function reviewSummary(reviews:ReviewLike[]){
 const count=reviews.length;
 const average=count?reviews.reduce((a,r)=>a+Math.min(5,Math.max(1,r.rating||0)),0)/count:0;
 const distribution=[5,4,3,2,1].map(stars=>{const n=reviews.filter(r=>Math.round(r.rating)===stars).length;
  return {stars,count:n,percent:count?Math.round(n/count*100):0}});
 return {count,average:Math.round(average*10)/10,distribution,
  recommendPercent:count?Math.round(reviews.filter(r=>r.rating>=4).length/count*100):0};
}
/** Qualifying order id for "Verified buyer", or null. dec29-next70:
 *  the old rule counted any order not cancelled/refunded — draft,
 *  awaiting_payment, failed, returned and plain pending/confirmed/
 *  shipped COD all qualified, so a signed-in shopper could place a COD
 *  order, instantly publish an auto-approved "verified" review and
 *  collect review loyalty points, then cancel/refuse delivery and keep
 *  both (repeat per product on one order). Verified now means the
 *  purchase actually landed: paid OR delivered (loyalty-earn parity),
 *  terminal states excluded either way, qty>=1. Candidate-scoped paged
 *  scan: the old code loaded EVERY order item for the product on each
 *  review POST; a truncated scan fails closed (not verified). The
 *  order id rides along so review points can be ledger-tied to it and
 *  clawed back if that order is later cancelled/refunded. */
export async function verifiedBuyerOrderId(storeId:string,productId:string,email:string):Promise<string|null>{
 if(!email.trim()||!canonicalEmailIdentity(email))return null;
 const scan=await findCandidate((skip,take)=>prisma.orderItem.findMany({
  where:{productId,quantity:{gte:1},order:{storeId,
   status:{notIn:['cancelled','refunded','returned','draft','failed']},
   paymentStatus:{notIn:['cancelled','refunded','failed','expired']},
   OR:[{paymentStatus:'paid'},{status:'delivered'}],
   AND:[{OR:emailCandidateWhere(email)}]}} as any,
  select:{id:true,orderId:true,order:{select:{email:true}}},
  orderBy:{id:'asc'},skip,take}),
  (r:any)=>sameEmailIdentity(r.order?.email,email));
 return scan.row?.orderId||null;
}
export async function isVerifiedBuyer(storeId:string,productId:string,email:string){
 return !!(await verifiedBuyerOrderId(storeId,productId,email));
}
/** Public shape: never leak authorEmail to the storefront. */
export function publicReview(r:any){
 // Badge comes only from the server-set flag (signed-in buyer session at
 // submit time). A typed authorEmail matching a buyer proves nothing, so
 // it must never produce the badge — even after seller approval.
 return {id:r.id,productId:r.productId,authorName:r.authorName,rating:r.rating,title:r.title,body:r.body,
  createdAt:r.createdAt,helpfulCount:r.helpfulCount||0,
  reply:r.reply||'',replyAt:r.replyAt||null,
  verified:r.verifiedBuyer===true};
}

/** Spam heuristics: link/phone-stuffed reviews never auto-publish, even from
 *  a verified buyer — they wait in the seller's moderation queue. */
export function looksLikeSpam(title:string,body:string):boolean{
 const text=`${title} ${body}`;
 if(/https?:\/\/|www\./i.test(text))return true;
 if(/(?:\+?\d[\s-]?){10,}/.test(text.replace(/[^\d+\s-]/g,'')))return true;
 if(/(.)\1{9,}/.test(text))return true; // aaaaaaaaaa…
 return false;
}
