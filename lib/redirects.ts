import {prisma} from './prisma';
import {liveWhere} from './content';
import {csvCell} from './sanitize';
import {isPublicHttpUrl} from './url-guard';
/** URL redirects (FEATURE-PARITY §12): exact store-relative paths only
 * (no regex/wildcards in v1), 301/302, loop + chain-collapse + reserved /
 * live-route guards. fromPath/toPath are store-relative ("/pages/about"),
 * toPath may also be an absolute https URL (migration / external). */

export const REDIRECT_CODES=[301,302] as const;
const RESERVED_PREFIXES=['/api','/dashboard','/owner','/login','/signup','/owner-login','/onboarding','/cart','/checkout','/account','/sitemap.xml','/robots.txt'];
export const RESERVED_SLUGS_CONTENT=new Set(['shop','blog','pages','policies','cart','checkout','account','track','search','product','api','wishlist','recover','confirmation','unsubscribe','sitemap.xml','robots.txt']);

/** Normalise a store-relative path: leading /, no trailing slash (except
 * root), no query/hash, decoded, lowercased, collapsed slashes.
 * Accepts full /s/<slug>/... or absolute same-store URLs by stripping. */
export function normalizePath(raw:unknown,storeSlug?:string):string{
  let v=String(raw||'').trim();
  if(!v)return '';
  try{if(/^https?:\/\//i.test(v))v=new URL(v).pathname}catch{return ''}
  v=v.split('#')[0].split('?')[0];
  try{v=decodeURIComponent(v)}catch{/* keep raw */}
  if(!v.startsWith('/'))v='/'+v;
  v=v.replace(/\/{2,}/g,'/').toLowerCase();
  if(storeSlug&&v.startsWith(`/s/${storeSlug.toLowerCase()}/`))v=v.slice(storeSlug.length+3)||'/';
  else if(storeSlug&&v===`/s/${storeSlug.toLowerCase()}`)v='/';
  if(v.length>1)v=v.replace(/\/+$/,'');
  return v.slice(0,500);
}
export function normalizeToPath(raw:unknown,storeSlug?:string):string{
  const v=String(raw||'').trim();
  if(/^https:\/\//i.test(v)){
    try{const u=new URL(v);return u.toString().slice(0,500)}catch{return ''}
  }
  return normalizePath(v,storeSlug);
}
export const isExternalTo=(to:string)=>/^https:\/\//i.test(to);
/** Serve-time target check (legacy rows included): internal targets must
 *  stay inside the store prefix — dot segments (`/../other-store`,
 *  `/%2e%2e//evil`) URL-normalise out of `/s/<slug>` in middleware, and
 *  encoded separators (%2f/%5c) are separator smuggling. External targets
 *  must be public https (no loopback/userinfo/mapped-v6). */
export function isSafeRedirectTarget(to:string):boolean{
 if(!to||/[\u0000-\u0020\u007f]/.test(to))return false;
 if(isExternalTo(to))return isPublicHttpUrl(to,{httpsOnly:true});
 if(to.includes('\\')||/%5c|%2f/i.test(to))return false;
 if(!to.startsWith('/')||to.startsWith('//'))return false;
 return !to.split('/').some(seg=>{let d=seg;try{d=decodeURIComponent(seg)}catch{}return d==='.'||d==='..';});
}

/** Pure validation (no DB): shape, reserved, self-loop. Loop-across-rows and
 * live-route checks need the store's rows — see validateRedirectForStore. */
const hasBackslash=(raw:unknown,normalized:string)=>
  /\\|%5c/i.test(String(raw||''))||normalized.includes('\\');
export function validateRedirectShape(fromRaw:unknown,toRaw:unknown,statusCode:unknown,storeSlug?:string):
  {ok:true;fromPath:string;toPath:string;statusCode:number}|{ok:false;error:string}{
  const fromPath=normalizePath(fromRaw,storeSlug);
  const toPath=normalizeToPath(toRaw,storeSlug);
  if(hasBackslash(fromRaw,fromPath)||hasBackslash(toRaw,toPath))
    return{ok:false,error:'Addresses cannot contain backslashes (\\). Use forward slashes (/).'};
  const code=Number(statusCode)||301;
  if(!fromPath||fromPath==='/')return{ok:false,error:'Old address is required (e.g. /old-page).'};
  if(!toPath)return{ok:false,error:'New address is required (e.g. /shop or https://…).'};
  if(!REDIRECT_CODES.includes(code as any))return{ok:false,error:'Status must be 301 (permanent) or 302 (temporary).'};
  if(RESERVED_PREFIXES.some(p=>fromPath===p||fromPath.startsWith(p+'/')))
    return{ok:false,error:`"${fromPath}" is a reserved address and cannot redirect.`};
  if(fromPath===toPath)return{ok:false,error:'Old and new addresses are the same.'};
  if(/[<>"'\s]/.test(fromPath)||(!isExternalTo(toPath)&&/[<>"'\s]/.test(toPath)))
    return{ok:false,error:'Addresses cannot contain spaces or quotes.'};
  // Control chars are stripped by URL parsing ('/\t/evil.com' -> '//evil.com')
  // and a protocol-relative target is an open redirect on the store's domain.
  if(/[\u0000-\u001f\u007f]/.test(String(fromRaw||''))||/[\u0000-\u001f\u007f]/.test(String(toRaw||''))
     ||toPath.startsWith('//'))
    return{ok:false,error:'Addresses cannot contain control characters or start with //.'};
  // External target: loopback strands the shopper on their own machine
  // (and can probe local services from the store domain); userinfo
  // (https://trusted@evil) disguises the real host. Same set as the
  // delivery/payment URL gates.
  if(isExternalTo(toPath)&&!isPublicHttpUrl(toPath,{httpsOnly:true}))
    return{ok:false,error:'New address cannot point at localhost or contain a username.'};
  // Dot segments escape the /s/<slug> prefix when middleware joins the
  // target (`/s/<slug>/../other` -> another store); encoded separators
  // in either address are the same smuggle. normalizePath already
  // decoded %2e%2e to `..`, so check the normalised segments.
  const dotSeg=(p:string)=>p.split('/').some(s=>s==='.'||s==='..');
  if(dotSeg(fromPath)||(!isExternalTo(toPath)&&dotSeg(toPath))
     ||/%2f/i.test(String(fromRaw||''))||(!isExternalTo(toPath)&&/%2f/i.test(String(toRaw||''))))
    return{ok:false,error:'Addresses cannot contain . or .. segments or encoded slashes.'};
  return{ok:true,fromPath,toPath,statusCode:code};
}

/** Would adding from->to create a loop in the existing map? Walks ≤10 hops. */
export function createsLoop(rows:{fromPath:string;toPath:string}[],fromPath:string,toPath:string,exceptId?:string,ids?:string[]):boolean{
  if(isExternalTo(toPath))return false;
  const map=new Map<string,string>();
  rows.forEach((r,i)=>{if(!exceptId||ids?.[i]!==exceptId)map.set(r.fromPath,r.toPath)});
  map.set(fromPath,toPath);
  let cur=fromPath;
  for(let hop=0;hop<10;hop++){
    const next=map.get(cur);
    if(!next||isExternalTo(next))return false;
    if(next===fromPath)return true;
    cur=next;
  }
  return true; // chain too long counts as a loop for safety
}

/** Fixed storefront routes a redirect may not shadow. dec30-next106:
 *  enumeration had drifted from app/s/[storeSlug] — /gift-card,
 *  /collections, /subscriptions, /confirm-subscription, /preview and
 *  /blog/rss.xml were missing, so those live platform pages could be
 *  301'd to an external target under store trust. Keep in sync with
 *  the storefront route tree. */
const FIXED_LIVE=new Set(['/','/shop','/blog','/blog/rss.xml','/collections','/policies','/search','/track','/cart','/checkout','/account','/wishlist','/recover','/unsubscribe','/confirmation','/confirm-subscription','/gift-card','/preview','/subscriptions']);
/** Reserved from-paths (legacy rows included): serve-time twin of the
 *  save-time RESERVED_PREFIXES check in validateRedirectShape. */
export const redirectFromReserved=(path:string)=>
  RESERVED_PREFIXES.some(p=>path===p||path.startsWith(p+'/'));
/** Is this path a live storefront URL right now? (published+due content,
 * active product by id/slug, collection shop URL, fixed routes, policies) */
export async function isLivePath(storeId:string,path:string):Promise<boolean>{
  if(FIXED_LIVE.has(path))return true;
  const seg=path.split('/').filter(Boolean);
  // No catch-to-false: a failed lookup read as "not live" and the save
  // shadowed a live page/product with a redirect. Throw — the route
  // 500s honestly and nothing is written (rows query already throws).
  if(seg[0]==='pages'&&seg[1])return !!(await prisma.page.findFirst({where:{storeId,slug:seg[1],...liveWhere()},select:{id:true}}));
  if(seg[0]==='blog'&&seg[1])return !!(await prisma.blogPost.findFirst({where:{storeId,slug:seg[1],...liveWhere()},select:{id:true}}));
  if(seg[0]==='product'&&seg[1])return !!(await prisma.product.findFirst({where:{storeId,status:'active',OR:[{id:seg[1]},{slug:seg[1]}]},select:{id:true}}));
  // dec30-next106: collection pages were never checked (the docstring
  // promised them), and /discount/<code> is a fixed live route shape.
  if(seg[0]==='collections'&&seg[1])return !!(await prisma.collection.findFirst({where:{storeId,slug:seg[1]},select:{id:true}}));
  if(seg[0]==='discount'&&seg[1])return true;
  if(seg[0]==='policies'&&seg[1])return true; // policy routes always resolve (defaults)
  return false;
}

export async function validateRedirectForStore(storeId:string,fromRaw:unknown,toRaw:unknown,statusCode:unknown,storeSlug?:string,exceptId?:string){
  const shape=validateRedirectShape(fromRaw,toRaw,statusCode,storeSlug);
  if(!shape.ok)return shape;
  const rows=await prisma.urlRedirect.findMany({where:{storeId},select:{id:true,fromPath:true,toPath:true}});
  if(createsLoop(rows,shape.fromPath,shape.toPath,exceptId,rows.map(r=>r.id)))
    return{ok:false as const,error:'That redirect would loop back on itself.'};
  if(await isLivePath(storeId,shape.fromPath))
    return{ok:false as const,error:`"${shape.fromPath}" is a live page in your store — unpublish or rename it first.`};
  return shape;
}

/** Auto-redirect on slug change + chain collapse, inside the caller's tx.
 * Any redirect that pointed at the old path now points at the new one, and
 * a stale redirect FROM the new path is removed (it is live again). */
export async function autoRedirect(tx:any,storeId:string,fromPath:string,toPath:string){
  if(!fromPath||!toPath||fromPath===toPath)return;
  await tx.urlRedirect.updateMany({where:{storeId,toPath:fromPath},data:{toPath}});
  await tx.urlRedirect.deleteMany({where:{storeId,fromPath:toPath}});
  await tx.urlRedirect.upsert({
    where:{storeId_fromPath:{storeId,fromPath}},
    update:{toPath,statusCode:301},
    create:{storeId,fromPath,toPath,statusCode:301},
  });
}
export const contentPath=(resource:string,slug:string)=>
  resource==='pages'?`/pages/${slug}`:resource==='posts'?`/blog/${slug}`:
  resource==='collections'?`/collections/${slug}`:`/${slug}`;

// ---- CSV (Shopify-compatible columns; 2-column files accepted) ----
// Shared csvCell: quoting + spreadsheet-formula neutralisation (the local
// copy only quoted, so a legacy/imported path starting =/+/-/@ ran as a
// formula when the export was opened).
export function redirectsToCsv(rows:{fromPath:string;toPath:string;statusCode:number}[]):string{
  return ['Redirect from,Redirect to,Status',
    ...rows.map(r=>[r.fromPath,r.toPath,String(r.statusCode)].map(csvCell).join(','))].join('\n')+'\n';
}
export function parseRedirectCsv(text:string):{rows:{from:string;to:string;statusCode:number}[];errors:string[]}{
  const rows:{from:string;to:string;statusCode:number}[]=[];const errors:string[]=[];
  const lines=String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());
  lines.forEach((line,i)=>{
    const cells:string[]=[];let cur='';let quoted=false;
    for(let j=0;j<line.length;j++){
      const ch=line[j];
      if(quoted){if(ch==='"'&&line[j+1]==='"'){cur+='"';j++}else if(ch==='"')quoted=false;else cur+=ch}
      else if(ch==='"')quoted=true;
      else if(ch===','){cells.push(cur.trim());cur=''}
      else cur+=ch;
    }
    cells.push(cur.trim());
    if(i===0&&/redirect from|^from$/i.test(cells[0]||''))return; // header
    if(cells.length<2||!cells[0]||!cells[1]){errors.push(`Row ${i+1}: needs old and new address.`);return}
    const code=cells[2]?Number(cells[2]):301;
    if(!REDIRECT_CODES.includes(code as any)){errors.push(`Row ${i+1}: status must be 301 or 302.`);return}
    rows.push({from:cells[0],to:cells[1],statusCode:code});
  });
  return{rows:rows.slice(0,5000),errors};
}
