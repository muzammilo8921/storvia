import {prisma} from './prisma';
export type ReviewLike={rating:number};
export function reviewSummary(reviews:ReviewLike[]){
 const count=reviews.length;
 const average=count?reviews.reduce((a,r)=>a+Math.min(5,Math.max(1,r.rating||0)),0)/count:0;
 const distribution=[5,4,3,2,1].map(stars=>{const n=reviews.filter(r=>Math.round(r.rating)===stars).length;
  return {stars,count:n,percent:count?Math.round(n/count*100):0}});
 return {count,average:Math.round(average*10)/10,distribution,
  recommendPercent:count?Math.round(reviews.filter(r=>r.rating>=4).length/count*100):0};
}
/** Emails (lowercased) that actually ordered this product in this store and
 *  whose order was not cancelled/refunded — used for "Verified buyer". */
export async function verifiedBuyerEmails(storeId:string,productId:string):Promise<Set<string>>{
 const items=await prisma.orderItem.findMany({where:{productId,order:{storeId,status:{notIn:['cancelled','refunded']}}},
  select:{order:{select:{email:true}}}});
 return new Set(items.map(i=>i.order.email.trim().toLowerCase().replace(/\.+$/,'')).filter(Boolean)); // dotted legacy order email = same mailbox
}
export async function isVerifiedBuyer(storeId:string,productId:string,email:string){
 if(!email.trim())return false;
 return (await verifiedBuyerEmails(storeId,productId)).has(email.trim().toLowerCase().replace(/\.+$/,''));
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
