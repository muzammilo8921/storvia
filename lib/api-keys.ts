// Developer API keys: per-store, scoped, hashed at rest, shown once.
// Auth: Authorization: Bearer svk_…  (or X-Storvia-Api-Key: svk_…)
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {prisma} from './prisma';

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
 if(!raw.startsWith('svk_')||raw.length<30||raw.length>200)return{error:'Missing or invalid API key. Send Authorization: Bearer svk_…',status:401};
 const key=await (prisma as any).apiKey.findUnique({where:{keyHash:hashApiKey(raw)},include:{store:true}}).catch(()=>null);
 if(!key)return{error:'Invalid API key.',status:401};
 // Constant-time belt-and-braces on top of the indexed hash lookup.
 const a=Buffer.from(key.keyHash),b=Buffer.from(hashApiKey(raw));
 if(a.length!==b.length||!timingSafeEqual(a,b))return{error:'Invalid API key.',status:401};
 if(key.revokedAt)return{error:'This API key was revoked.',status:401};
 if(key.expiresAt&&key.expiresAt<new Date())return{error:'This API key has expired.',status:401};
 if(slug&&key.store.slug!==slug)return{error:'This API key belongs to a different store.',status:403};
 if(key.store.status==='suspended')return{error:'This store is temporarily unavailable.',status:403};
 // Throttled last-used stamp (at most ~1 write/minute/key).
 if(!key.lastUsedAt||Date.now()-new Date(key.lastUsedAt).getTime()>60_000)
  (prisma as any).apiKey.update({where:{id:key.id},data:{lastUsedAt:new Date()}}).catch(()=>{});
 return{ctx:{key,store:key.store,scopes:parseScopes(key.scopes)}};
}
export const hasScope=(ctx:ApiKeyCtx,s:ApiScope)=>ctx.scopes.includes(s);
export function apiKeyDto(k:any){return{id:k.id,name:k.name,prefix:k.prefix,scopes:parseScopes(k.scopes),
 createdBy:k.createdBy,lastUsedAt:k.lastUsedAt,expiresAt:k.expiresAt,revokedAt:k.revokedAt,createdAt:k.createdAt}}
