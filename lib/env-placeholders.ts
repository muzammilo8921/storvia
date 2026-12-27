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
/** Low-entropy secret shapes a length check alone waves through:
 *  "aaaa…a" (32 chars), "abcabcabc…", "abcd…z012…", "1111…2222".
 *  Conservative on purpose — a random hex/base64 secret of 16+ chars
 *  essentially never trips these: it has many distinct characters and
 *  no short period. Only for SECRET values (never emails/URLs). */
export function isWeakSecretValue(value?:string|null):boolean{
 const v=String(value||'').trim().replace(/^["']|["']$/g,'');
 if(v.length<16)return false; // length gates handle short values
 const distinct=new Set(v).size;
 if(distinct<=(v.length>=32?8:4))return true;
 // Short repeating unit covering the whole value (period 1-8).
 for(let p=1;p<=8;p++){
  if(v.length<p*3)continue;
  let periodic=true;
  for(let i=p;i<v.length;i++)if(v[i]!==v[i%p]){periodic=false;break}
  if(periodic)return true;
 }
 // Long sequential run (abcd…, 0123…, or reverse) as most of the value.
 const lower=v.toLowerCase();
 let run=1,best=1;
 for(let i=1;i<lower.length;i++){
  const d=lower.charCodeAt(i)-lower.charCodeAt(i-1);
  run=(d===1||d===-1)&&Math.abs(lower.charCodeAt(i-1)-(i>1?lower.charCodeAt(i-2):lower.charCodeAt(i-1)))<=1?run+1:1;
  if(run>best)best=run;
 }
 if(best>=16&&best>=v.length*0.75)return true;
 return false;
}
/** Placeholder OR weak: the bar every env secret must clear. */
export function isUnusableSecretValue(key:string,value?:string|null):boolean{
 return isPlaceholderEnvValue(key,value)||isWeakSecretValue(value);
}
