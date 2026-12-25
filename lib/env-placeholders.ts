const EXACT=new Set(['change-me-32-plus-random-characters','you@example.com','you@gmail.com','storvia <you@gmail.com>','postgresql://user:password@host/db?sslmode=require']);
export function isPlaceholderEnvValue(_key:string,value?:string|null):boolean{
 const v=String(value||'').trim().replace(/^["']|["']$/g,'').toLowerCase();
 if(!v)return false;
 if(EXACT.has(v))return true;
 if(/^(change[-_ ]?me|replace[-_ ]?me|placeholder|your[-_ ].*|x{3,}|todo)\b/.test(v))return true;
 if(/@example\.(com|org|net)$/.test(v))return true;
 if(v.includes('user:password@host'))return true;
 return false;
}
