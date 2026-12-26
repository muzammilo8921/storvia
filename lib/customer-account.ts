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

export const CUSTOMER_COOKIE='storvia_customer';
const MAX_AGE=60*60*24*30; // 30 days
export const customerOtpPurpose=(storeId:string)=>`customer:${storeId}`;

function cookieOptions(maxAge:number=MAX_AGE){
 return {httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax' as const,path:'/',maxAge,priority:'high' as const};
}
export async function setCustomerSession(customer:{id:string;storeId:string;email:string;tokenVersion?:number}){
 const token=await new SignJWT({storeId:customer.storeId,email:customer.email.toLowerCase(),tv:customer.tokenVersion??0})
  .setProtectedHeader({alg:'HS256',typ:'JWT'}).setSubject(customer.id).setJti(randomUUID())
  .setIssuer('storvia').setAudience('storvia-customer').setIssuedAt()
  .setExpirationTime(`${MAX_AGE}s`).sign(sessionSecret());
 (await cookies()).set(CUSTOMER_COOKIE,token,cookieOptions());
}
export async function clearCustomerSession(){
 (await cookies()).set(CUSTOMER_COOKIE,'',cookieOptions(0));
}
/** Verified customer for THIS store only; a cookie minted at another store
 * (or for a deleted customer) resolves to null. */
export async function getCustomerSession(storeId:string){
 try{
  const token=(await cookies()).get(CUSTOMER_COOKIE)?.value;
  if(!token||token.length>4096)return null;
  const {payload}=await jwtVerify(token,sessionSecret(),{algorithms:['HS256'],issuer:'storvia',audience:'storvia-customer',clockTolerance:30,maxTokenAge:`${MAX_AGE}s`});
  if(payload.storeId!==storeId||typeof payload.sub!=='string'||!Number.isInteger(payload.tv))return null;
  const customer=await prisma.customer.findFirst({where:{id:payload.sub,storeId}});
  // Revoked (tokenVersion bump: logout/block/seller revoke) or blocked = dead session.
  if(!customer||(customer as any).status==='blocked'||(customer as any).tokenVersion!==payload.tv||customer.email.toLowerCase()!==String(payload.email).toLowerCase())return null;
  return customer;
 }catch{return null}
}
export function publicCustomer(c:any){
 return {id:c.id,name:c.name,email:c.email,phone:c.phone,address:c.address,city:c.city,points:c.points,status:c.status||'unknown',createdAt:c.createdAt};
}
