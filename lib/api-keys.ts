// Developer API keys: per-store, scoped, hashed at rest, shown once.
// Auth: Authorization: Bearer svk_…  (or X-Storvia-Api-Key: svk_…)
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {prisma} from './prisma';
import {checkRateLimit,clientIp} from './rate-limit';
import {logEvent} from './observability'; // next143
import {maskedActorIdentity} from './whatsapp-otp-shared'; // dec31-next118: reserved phone-only actor masked (display only; stored createdBy stays the revoke identity key)

export const API_SCOPES=['read:products','read:orders','read:customers','write:orders','write:products'] as const;
export type ApiScope=typeof API_SCOPES[number];
export const hashApiKey=(k:string)=>createHash('sha256').update(String(k).trim()).digest('hex');
export function generateApiKey(){const key='svk_'+randomBytes(32).toString('base64url');return{key,prefix:key.slice(0,12),keyHash:hashApiKey(key)}}
export function parseScopes(v:unknown):ApiScope[]{
 let a:any=v; if(typeof v==='string'){try{a=JSON.parse(v)}catch{a=[]}}
 return Array.isArray(a)?a.filter((s:any)=>API_SCOPES.includes(s)):[];
}
export const validScopes=(v:unknown)=>Array.isArray(v)&&v.length>0&&v.every((s:any)=>API_SCOPES.includes(s));

export type ApiKeyCtx={key:any;store:any;scopes:ApiScope[]};
/** Resolve a bearer key to its store. Key is bound to one store; a slug in
 *  the URL must match that store or the call is rejected (no cross-tenant). */
export async function authenticateApiKey(req:Request,slug?:string):Promise<{ctx:ApiKeyCtx}|{error:string;status:number}>{
 const auth=req.headers.get('authorization')||'';
 const raw=(auth.toLowerCase().startsWith('bearer ')?auth.slice(7):req.headers.get('x-storvia-api-key')||'').trim();
 // Failed-auth flood cap per IP (valid keys from the same IP still work:
 // only failures are recorded). Keys are 32 random bytes, so this is a
 // DB-lookup flood guard, not the secrecy boundary.
 const fail=(error:string,status:number)=>{
  const r=checkRateLimit(`apiv1-auth-fail:${clientIp(req.headers)}`,30,60_000);
  return r.allowed?{error,status}:{error:'Too many failed API key attempts. Try again in a minute.',status:429};};
 if(!raw.startsWith('svk_')||raw.length<30||raw.length>200)return fail('Missing or invalid API key. Send Authorization: Bearer svk_…',401);
 let key:any;
 try{key=await (prisma as any).apiKey.findUnique({where:{keyHash:hashApiKey(raw)},
  include:{store:{include:{owner:{select:{status:true}}}}}})}
 catch(e:any){logEvent('error','api_keys.lookup_failed',{err:e?.code||'',message:e instanceof Error?e.message:String(e)});
  // DB failure is not "invalid key": it told integrations to rotate a
  // good key and burned the per-IP failed-auth flood bucket.
  return{error:'API key check failed. Try again in a moment.',status:503}}
 if(!key)return fail('Invalid API key.',401);
 // Constant-time belt-and-braces on top of the indexed hash lookup.
 const a=Buffer.from(key.keyHash),b=Buffer.from(hashApiKey(raw));
 if(a.length!==b.length||!timingSafeEqual(a,b))return fail('Invalid API key.',401);
 // Uniform failures: revoked/expired/nonexistent keys are
 // indistinguishable, and a slug that is not this key's store — whether
 // it exists or not — is a plain 404. Nothing here enumerates valid keys
 // or store slugs. (All failures count toward the per-IP flood cap.)
 if(key.revokedAt)return fail('Invalid API key.',401);
 if(key.expiresAt&&key.expiresAt<new Date())return fail('Invalid API key.',401);
 if(slug&&key.store.slug!==slug)return fail('Not found.',404);
 if(key.store.owner?.status!=='active')
  return{error:'This store is temporarily unavailable.',status:403};
 // A suspended STORE does not block auth: v1 reads (GET) stay available,
 // and every v1 write route gates on requireWritableStore (lib/tenant),
 // which returns the clear STORE_SUSPENDED error. Do not re-add a blanket
 // block here — it would also kill reads/exports.
 // Throttled last-used stamp (at most ~1 write/minute/key; never a write
 // against a suspended store, even on a read).
 if(key.store.status==='active'&&(!key.lastUsedAt||Date.now()-new Date(key.lastUsedAt).getTime()>60_000))
  (prisma as any).apiKey.update({where:{id:key.id},data:{lastUsedAt:new Date()}}).catch(()=>{});
 return{ctx:{key,store:key.store,scopes:parseScopes(key.scopes)}};
}
export const hasScope=(ctx:ApiKeyCtx,s:ApiScope)=>ctx.scopes.includes(s);
export function apiKeyDto(k:any){return{id:k.id,name:k.name,prefix:k.prefix,scopes:parseScopes(k.scopes),
 createdBy:maskedActorIdentity(k.createdBy),lastUsedAt:k.lastUsedAt,expiresAt:k.expiresAt,revokedAt:k.revokedAt,createdAt:k.createdAt}}

/* ---- API v1 response DTOs (allowlist, never raw Prisma rows) ----
   Raw rows leaked spendable/internal fields to any scoped key:
   Order.giftCardCode (spendable), checkoutKey, paymentRef, internal
   timeline/note/tags; Customer.note/wishlist/tokenVersion. Only the
   fields an integration needs leave the server. */
const pick=(o:any,keys:string[])=>Object.fromEntries(keys.map(k=>[k,o?.[k]??null]));
export function apiProductDto(p:any){
 return{...pick(p,['id','title','slug','description','descriptionHtml','shortDescription',
  'tags','vendor','productType','seoTitle','seoDescription','visibility','publishAt',
  'price','compareAt','image','stock','sku','status','featured','finalSale',
  'reviewsEnabled','weightKg','requiresShipping','collectionId','options','media',
  'kind','createdAt','updatedAt']),
  variants:Array.isArray(p?.variants)?p.variants.map((v:any)=>pick(v,
   ['id','title','price','compareAt','stock','sku','image','optionValues',
    'trackStock','backorder','requiresShipping','active','isDefault','position'])):[]};}
export function apiOrderDto(o:any){
 return{...pick(o,['id','number','status','paymentMethod','paymentStatus','currency',
  'marketCountry','channel','email','name','phone','address','city','province',
  'postalCode','subtotal','discount','promoDiscount','shippingDiscount',
  'giftCardAmount','loyaltyPointsRedeemed','loyaltyDiscount','loyaltyPointsEarned',
  'shipping','tax','total','shippingMethod','shippingZone','shippingRate',
  'deliveryEstimate','pickupLocation','taxRate','taxLabel','taxInclusive',
  'codFee','tip','giftWrap','giftWrapFee','giftMessage','deliveredAt',
  'createdAt','updatedAt']),
  items:Array.isArray(o?.items)?o.items.map((i:any)=>pick(i,
   ['id','productId','title','variant','price','quantity'])):[]};}
export function apiCustomerDto(c:any){
 return pick(c,['id','name','email','phone','address','city','tags','points',
  'status','createdAt','updatedAt']);}
export const apiResourceDto=(resource:string,row:any)=>
 resource==='products'?apiProductDto(row)
 :resource==='orders'?apiOrderDto(row):apiCustomerDto(row);
