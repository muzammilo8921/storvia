/** Storefront customer account session (complete100/087).
 * Customers have no password column: sign-in is email OTP (lib/auth issueOtp/
 * verifyOtp, purpose scoped per store), then this signed httpOnly cookie.
 * Separate audience from the merchant session so a customer token can never
 * be replayed as a Storvia user session and vice versa. */
import {SignJWT,jwtVerify} from 'jose';
import {cookies} from 'next/headers';
import {randomUUID} from 'node:crypto';
import {prisma} from './prisma';
import {sessionSecret} from './session-security';

export const CUSTOMER_COOKIE_LEGACY='storvia_customer';
/** Production uses the __Host- prefix (Secure + Path=/ + no Domain), the
 *  same cookie-tossing / session-fixation defence the merchant session
 *  got in lib/auth-edge.ts: a sibling subdomain (e.g. a seller store
 *  subdomain) must not be able to plant its own customer session in a
 *  shopper's browser and harvest the address/orders they then enter.
 *  Dev (plain http) keeps the legacy name; the legacy name is still READ
 *  as a fallback so existing customer sessions survive the deploy, and
 *  login/logout clear it. Remove the fallback after 30 days. */
export const CUSTOMER_COOKIE=
 process.env.NODE_ENV==='production'?`__Host-${CUSTOMER_COOKIE_LEGACY}`:CUSTOMER_COOKIE_LEGACY;
const MAX_AGE=60*60*24*30; // 30 days
export const customerOtpPurpose=(storeId:string)=>`customer:${storeId}`;

function cookieOptions(maxAge:number=MAX_AGE){
 return {httpOnly:true,
  // __Host- is rejected by browsers without Secure; enforce it whenever
  // the prefixed name is in use (production already sets it).
  secure:CUSTOMER_COOKIE.startsWith('__Host-')?true:process.env.NODE_ENV==='production',
  sameSite:'lax' as const,path:'/',maxAge,priority:'high' as const};
}
export async function setCustomerSession(customer:{id:string;storeId:string;email:string;tokenVersion?:number}){
 const token=await new SignJWT({storeId:customer.storeId,email:customer.email.toLowerCase(),tv:customer.tokenVersion??0})
  .setProtectedHeader({alg:'HS256',typ:'JWT'}).setSubject(customer.id).setJti(randomUUID())
  .setIssuer('storvia').setAudience('storvia-customer').setIssuedAt()
  .setExpirationTime(`${MAX_AGE}s`).sign(sessionSecret());
 const c=await cookies();
 c.set(CUSTOMER_COOKIE,token,cookieOptions());
 // Drop any pre-__Host- legacy cookie so it can never shadow the new one.
 if(CUSTOMER_COOKIE!==CUSTOMER_COOKIE_LEGACY)c.set(CUSTOMER_COOKIE_LEGACY,'',cookieOptions(0));
}
export async function clearCustomerSession(){
 const c=await cookies();
 c.set(CUSTOMER_COOKIE,'',cookieOptions(0));
 if(CUSTOMER_COOKIE!==CUSTOMER_COOKIE_LEGACY)c.set(CUSTOMER_COOKIE_LEGACY,'',cookieOptions(0));
}
/** Logout revocation, merchant pattern (lib/auth revokeCurrentSession):
 *  bump tokenVersion for EVERY distinct token presented under either
 *  cookie name — a legacy-name token for another store/customer shadowed
 *  by a __Host- cookie must not stay replayable after "logout", and the
 *  bump is conditional on that token's tv still being current so
 *  replaying an already-revoked token cannot kill a newer session.
 *  Throws on DB failure: callers must NOT claim logout succeeded then
 *  (cookie kept for retry). Invalid/absent tokens are idempotent. */
export async function revokeCustomerSessions():Promise<boolean>{
 const jar=await cookies();
 const names=CUSTOMER_COOKIE!==CUSTOMER_COOKIE_LEGACY
  ?[CUSTOMER_COOKIE,CUSTOMER_COOKIE_LEGACY]:[CUSTOMER_COOKIE];
 const seen=new Set<string>();let revoked=false;
 for(const name of names){
  const token=jar.get(name)?.value;
  if(!token||token.length>4096||seen.has(token))continue;
  seen.add(token);
  let payload:any;
  try{payload=(await jwtVerify(token,sessionSecret(),
   {algorithms:['HS256'],issuer:'storvia',audience:'storvia-customer',
    clockTolerance:30,maxTokenAge:`${MAX_AGE}s`})).payload}catch{continue}
  if(typeof payload.sub!=='string'||typeof payload.storeId!=='string'
   ||!Number.isInteger(payload.tv))continue;
  await prisma.customer.updateMany({
   where:{id:payload.sub,storeId:payload.storeId,tokenVersion:payload.tv} as any,
   data:{tokenVersion:{increment:1}} as any});
  revoked=true;
 }
 return revoked;
}
/** Verified customer for THIS store only; a cookie minted at another store
 * (or for a deleted customer) resolves to null. */
export async function getCustomerSession(storeId:string){
 try{
  const jar=await cookies();
  const token=jar.get(CUSTOMER_COOKIE)?.value||
   (CUSTOMER_COOKIE!==CUSTOMER_COOKIE_LEGACY?jar.get(CUSTOMER_COOKIE_LEGACY)?.value:undefined);
  if(!token||token.length>4096)return null;
  const {payload}=await jwtVerify(token,sessionSecret(),{algorithms:['HS256'],issuer:'storvia',audience:'storvia-customer',clockTolerance:30,maxTokenAge:`${MAX_AGE}s`});
  if(payload.storeId!==storeId||typeof payload.sub!=='string'||!Number.isInteger(payload.tv))return null;
  const customer=await prisma.customer.findFirst({where:{id:payload.sub,storeId}});
  // Revoked (tokenVersion bump: logout/block/seller revoke) or blocked = dead session.
  if(!customer||(customer as any).status!=='active'||(customer as any).tokenVersion!==payload.tv||customer.email.toLowerCase()!==String(payload.email).toLowerCase())return null;
  return customer;
 }catch{return null}
}
export function publicCustomer(c:any){
 return {id:c.id,name:c.name,email:c.email,phone:c.phone,address:c.address,city:c.city,points:c.points,status:c.status||'unknown',createdAt:c.createdAt};
}
