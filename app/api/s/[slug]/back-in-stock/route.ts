import {NextResponse} from 'next/server';import {z} from 'zod';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {clientIp} from '@/lib/rate-limit';
import {sharedRateLimited} from '@/lib/auth-guard';
import {subscribeStockAlert,unsubscribeStockAlert} from '@/lib/back-in-stock';
import {verifyConsentToken} from '@/lib/marketing-core';
import {readTextCapped} from '@/lib/capped-body';
import {jsonRoute} from '@/lib/api-error';
import {isStorefrontClosed,STOREFRONT_CLOSED_SELECT} from '@/lib/tenant'; // dec31-next112
import {prisma} from '@/lib/prisma';
import {sessionMemberEmail} from '@/lib/member-access';
import {authSecret} from '@/lib/session-security';
import {canonicalEmailIdentity,sameEmailIdentity} from '@/lib/email-identity';
export const dynamic='force-dynamic';
// POST /api/s/:slug/back-in-stock {email, productId, variantId?, action?, token?}
// Notify-me for a sold-out product/variant. Unsubscribe is NEVER bare-email:
// anyone who knew/guessed an address could cancel that person's alert.
// Proof accepted, any one of:
//  1. the scoped signed token returned by the subscribe call that CREATED
//     (or reset) the alert — an already-pending alert returns no token, so
//     typing a victim's email cannot mint removal proof for their alert;
//  2. a signed store unsubscribe (consent) token for the same store+email,
//     as carried by store marketing mail (lesser scope than full opt-out);
//  3. a signed-in member session whose own email matches.
// The scoped token binds store+product+variant+email and cannot be used
// as a newsletter unsubscribe token (different purpose/signature domain).
const TOKEN_TTL=365*86400_000;
const secret=()=>{try{return authSecret()}catch{return null}}; // placeholder-aware
function makeStockToken(storeId:string,productId:string,variantId:string,email:string):string|null{
 const s=secret();if(!s)return null; // fail closed: no token, other proofs still work
 const now=Date.now();
 const payload=Buffer.from(JSON.stringify({p:'back-in-stock-unsubscribe',s:storeId,
  pr:productId,v:variantId||'',e:email,i:now,x:now+TOKEN_TTL})).toString('base64url');
 const sig=createHmac('sha256',s).update(`back-in-stock:${payload}`).digest('base64url');
 return `${payload}.${sig}`;
}
function verifyStockToken(token:string,storeId:string,productId:string,variantId:string,email:string):boolean{
 const s=secret();if(!s)return false;
 const parts=String(token||'').split('.');if(parts.length!==2)return false;
 const [payload,sig]=parts;if(!payload||!sig)return false;
 const expect=createHmac('sha256',s).update(`back-in-stock:${payload}`).digest('base64url');
 const a=Buffer.from(sig),b=Buffer.from(expect);
 if(a.length!==b.length||!timingSafeEqual(a,b))return false;
 try{
  const d=JSON.parse(Buffer.from(payload,'base64url').toString());
  const now=Date.now();
  return d.p==='back-in-stock-unsubscribe'&&d.s===storeId&&d.pr===productId
   &&(d.v||'')===(variantId||'')&&d.e===email
   &&Number.isFinite(d.i)&&d.i>0&&d.i<=now+5*60_000
   &&Number.isFinite(d.x)&&d.x>=now&&d.x-d.i<=TOKEN_TTL+5*60_000;
 }catch{return false}
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 const raw=await readTextCapped(req,8192);
 let parsed:unknown=null;try{parsed=raw===null?null:JSON.parse(raw)}catch{parsed=null}
 const p=z.object({email:z.string().email().max(200),productId:z.string().min(1).max(100),
  variantId:z.string().max(100).optional().default(''),
  token:z.string().max(2000).optional().default(''),
  action:z.enum(['subscribe','unsubscribe']).optional().default('subscribe')})
  .safeParse(parsed);
 if(!p.success)return NextResponse.json({error:'Please enter a valid email.'},{status:400});
 const email=p.data.email.toLowerCase().trim();
 const ip=clientIp(req.headers);
 const store=await prisma.store.findUnique({where:{slug},select:{id:true,...STOREFRONT_CLOSED_SELECT}});
 if(p.data.action==='unsubscribe'){
  // Rate by IP/store only — never the email bucket: an attacker burning
  // the victim's email bucket must not block a token holder's opt-out.
  // Honest 429, never a fake {ok:true} for an unrecorded removal.
  if(await sharedRateLimited(null,'backinstock-unsub-ip:'+slug,ip,60,3600_000)
   ||await sharedRateLimited(null,'backinstock-unsub-store',slug,500,3600_000))
   return NextResponse.json({error:'Too many requests. Try again later.'},{status:429});
  if(!store)return NextResponse.json({error:'Store not found'},{status:404});
  const consent=p.data.token?verifyConsentToken(p.data.token,'unsubscribe'):null;
  let proof=!!p.data.token&&(
   verifyStockToken(p.data.token,store.id,p.data.productId,p.data.variantId,email)
   ||(!!consent&&consent.storeId===store.id&&sameEmailIdentity(consent.email,email)));
  if(!proof){
   const memberEmail=await sessionMemberEmail(store.id);
   proof=!!memberEmail&&sameEmailIdentity(memberEmail,email);
  }
  if(!proof)return NextResponse.json(
   {error:'Use the unsubscribe link in one of our emails, or sign in, to remove this alert.'},
   {status:403});
  const r=await unsubscribeStockAlert(slug,p.data.productId,email,p.data.variantId);
  if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
  return NextResponse.json({ok:true,removed:r.removed});
 }
 // dec31-next112: closed/paused store takes no new alerts (unsubscribe
 // above stays ungated — opt-outs always process). Before the caps so a
 // closed store cannot burn a victim's email bucket.
 if(!store||isStorefrontClosed(store))return NextResponse.json({error:'Store not found'},{status:404});
 // Durable layered caps (email/IP/store) with an HONEST 429 — the old
 // in-memory limit returned {ok:true} while recording nothing (fake
 // success for both subscribe and unsubscribe).
 if(await sharedRateLimited(null,'backinstock-email:'+slug,canonicalEmailIdentity(email),10,3600_000)
  ||await sharedRateLimited(null,'backinstock-ip:'+slug,ip,60,3600_000)
  ||await sharedRateLimited(null,'backinstock-store',slug,500,3600_000))
  return NextResponse.json({error:'Too many requests. Try again later.'},{status:429});
 // Member-only alerts bind to the signed-in member's OWN email.
 const memberEmail=store?await sessionMemberEmail(store.id):null;
 const memberAuthorized=!!memberEmail&&sameEmailIdentity(memberEmail,email);
 const r=await subscribeStockAlert(slug,p.data.productId,email,p.data.variantId,memberAuthorized);
 if(!r.ok)return NextResponse.json({error:r.error},{status:r.status});
 // Removal token only when this call created/reset the alert (see header):
 // already-pending returns none, so it cannot be harvested for a victim.
 const token=!r.already&&store
  ?makeStockToken(store.id,p.data.productId,p.data.variantId,email):null;
 return NextResponse.json({ok:true,already:r.already,...(token?{token}:{})});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
