import {NextResponse} from 'next/server';
import {assertStoreWritable} from '@/lib/tenant';
import AdmZip from 'adm-zip';
import {requireStore,logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {parseJSON,defaultTheme} from '@/lib/utils';
import {sanitizeHtml} from '@/lib/sanitize';
import {jsonRoute} from '@/lib/api-error';
import {sameOriginOk} from '@/lib/auth-guard';
import {createInflateRaw} from 'node:zlib';
import {readStreamCapped} from '@/lib/capped-body';
import {isPublicHttpUrl,isSafeInternalPath} from '@/lib/url-guard';

// --- Zip-bomb guards -------------------------------------------------------
// Header-declared sizes are attacker-controlled, so every cap below is
// enforced twice: once from the central directory BEFORE anything is
// decompressed, and again on the ACTUAL bytes while streaming an entry out
// (aborting mid-stream, never buffering past the cap).
const MAX_ZIP_BYTES=25*1024*1024;        // compressed upload, streamed+counted
const MAX_ENTRIES=2000;                  // central-directory entry count
const MAX_CD_BYTES=8*1024*1024;          // central directory itself
const MAX_ENTRY_DECLARED=10*1024*1024;   // declared uncompressed, per entry
const MAX_TOTAL_DECLARED=50*1024*1024;   // declared uncompressed, all entries
const MAX_RATIO=100;                     // declared uncompressed:compressed
const MAX_READ_BYTES=2*1024*1024;        // actual bytes read per JSON entry
const MAX_TOTAL_ACTUAL=8*1024*1024;      // actual bytes read, all JSON entries
const MAX_NAME_LENGTH=1024;

// Pre-parse guard: read the End Of Central Directory record (and the ZIP64
// record when the classic fields are saturated) and reject on entry count /
// directory size BEFORE AdmZip parses thousands of attacker-made headers.
function preflightZip(buf:Buffer):{entries:number}|{error:string}{
 if(buf.length<22)return{error:'That file is not a valid .zip.'};
 const scanFrom=Math.max(0,buf.length-(22+0xffff));
 let eocd=-1;
 for(let i=buf.length-22;i>=scanFrom;i--){
  if(buf.readUInt32LE(i)!==0x06054b50)continue;
  // Comment length must land exactly on EOF, else this signature is payload.
  if(i+22+buf.readUInt16LE(i+20)===buf.length){eocd=i;break}
 }
 if(eocd<0)return{error:'That file is not a valid .zip.'};
 if(buf.readUInt16LE(eocd+4)!==0||buf.readUInt16LE(eocd+6)!==0)
  return{error:'Multi-disk theme zips are not supported.'};
 let entries=buf.readUInt16LE(eocd+10);
 let cdSize=buf.readUInt32LE(eocd+12);
 let cdOffset=buf.readUInt32LE(eocd+16);
 let cdEndLimit=eocd;
 if(entries===0xffff||cdSize===0xffffffff||cdOffset===0xffffffff){
  // ZIP64: locator sits immediately before the classic EOCD.
  const loc=eocd-20;
  if(loc<0||buf.readUInt32LE(loc)!==0x07064b50)
   return{error:'That file is not a valid .zip.'};
  const recOff=Number(buf.readBigUInt64LE(loc+8));
  if(!Number.isSafeInteger(recOff)||recOff<0||recOff+56>loc
   ||buf.readUInt32LE(recOff)!==0x06064b50)
   return{error:'That file is not a valid .zip.'};
  const bigEntries=buf.readBigUInt64LE(recOff+32);
  if(bigEntries>BigInt(MAX_ENTRIES))
   return{error:`Theme zip has too many files (max ${MAX_ENTRIES}).`};
  entries=Number(bigEntries);
  cdSize=Number(buf.readBigUInt64LE(recOff+40));
  cdOffset=Number(buf.readBigUInt64LE(recOff+48));
  cdEndLimit=recOff;
  if(!Number.isSafeInteger(cdSize)||!Number.isSafeInteger(cdOffset))
   return{error:'That file is not a valid .zip.'};
 }else if(buf.readUInt16LE(eocd+8)!==entries){
  return{error:'That file is not a valid .zip.'};
 }
 if(entries>MAX_ENTRIES)
  return{error:`Theme zip has too many files (max ${MAX_ENTRIES}).`};
 if(cdSize>MAX_CD_BYTES||cdOffset<0||cdOffset+cdSize>cdEndLimit
  ||cdSize<entries*46) // each central header is at least 46 bytes
  return{error:'That file is not a valid .zip.'};
 return{entries};
}

// Duplicate detection key: fold the spellings that would collide on a real
// filesystem / in the editor (case, backslashes, ./ and // segments, NFC,
// trailing dots/spaces) so a second copy cannot hide behind respelling.
function entryKey(name:string):string{
 return name.replace(/\\/g,'/').normalize('NFC').split('/')
  .filter(seg=>seg!==''&&seg!=='.')
  .map(seg=>seg.replace(/[. ]+$/,'').toLowerCase()).join('/');
}

const CRC_TABLE=(()=>{const t=new Uint32Array(256);
 for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}
 return t})();
function crc32Update(crc:number,buf:Buffer):number{
 let c=crc^0xffffffff;
 for(let i=0;i<buf.length;i++)c=CRC_TABLE[(c^buf[i])&0xff]^(c>>>8);
 return (c^0xffffffff)>>>0;
}

type ReadResult={raw:string|null,tooLarge:boolean,corrupt:boolean,bytes:number,ambiguous?:boolean,root?:string};
const readFail=(kind:'tooLarge'|'corrupt'):ReadResult=>
 ({raw:null,tooLarge:kind==='tooLarge',corrupt:kind==='corrupt',bytes:0});

// Stream one entry out under a hard ACTUAL-byte cap: output is counted chunk
// by chunk and the inflater is destroyed the moment the cap (or the declared
// size, if smaller) is exceeded, so a lying header can never make us buffer
// a bomb. CRC + exact length are verified against the central directory.
async function readEntryCapped(entry:any,cap:number):Promise<ReadResult>{
 const header=entry?.header||{};
 const declared=Number(header.size||0);
 const compressedSize=Number(header.compressedSize||0);
 const method=Number(header.method);
 if(Number(header.flags||0)&1)return readFail('corrupt'); // encrypted
 if(method!==0&&method!==8)return readFail('corrupt');    // stored/deflate only
 if(declared>cap)return readFail('tooLarge');
 // A <=cap entry cannot legitimately need much more compressed input than
 // the cap itself (deflate overhead is tiny); bound the input pre-inflate.
 if(compressedSize>cap+128*1024)return readFail('tooLarge');
 let compressed:Buffer;
 try{compressed=entry.getCompressedData()}catch{return readFail('corrupt')}
 if(!Buffer.isBuffer(compressed)||compressed.length!==compressedSize)
  return readFail('corrupt');
 if(method===0){ // stored: compressed length IS the actual size
  if(compressed.length>cap)return readFail('tooLarge');
  if(compressed.length!==declared)return readFail('corrupt');
  if(crc32Update(0,compressed)!==(Number(header.crc||0)>>>0))
   return readFail('corrupt');
  return{raw:compressed.toString('utf8'),tooLarge:false,corrupt:false,
   bytes:compressed.length};
 }
 return new Promise<ReadResult>(resolve=>{
  const inflater=createInflateRaw({chunkSize:16*1024}); // small output chunks: cap trips early
  const chunks:Buffer[]=[];let total=0,crc=0,done=false;
  const finish=(r:ReadResult)=>{if(done)return;done=true;
   try{inflater.destroy()}catch{} resolve(r)};
  inflater.on('data',(chunk:Buffer)=>{
   total+=chunk.length;
   if(total>cap)return finish(readFail('tooLarge'));   // actual-size cap
   if(total>declared)return finish(readFail('corrupt')); // header lied
   crc=crc32Update(crc,chunk);chunks.push(chunk);
  });
  inflater.on('error',()=>finish(readFail('corrupt')));
  inflater.on('end',()=>{
   if(total!==declared||crc!==(Number(header.crc||0)>>>0))
    return finish(readFail('corrupt'));
   finish({raw:Buffer.concat(chunks,total).toString('utf8'),
    tooLarge:false,corrupt:false,bytes:total});
  });
  // Feed in slices so a bomb is cut off after the first over-cap output
  // chunk instead of after the whole compressed payload is consumed.
  for(let off=0;off<compressed.length&&!done;off+=16*1024)
   inflater.write(compressed.subarray(off,off+16*1024));
  if(!done)inflater.end();
 });
}

// Shopify section type -> Storvia section type
const MAP:Record<string,string>={
 'image-banner':'hero','slideshow':'slideshow','video':'video','banner':'banner',
 'featured-collection':'featured-collection','featured-product':'featured-product','collection-list':'collections',
 'rich-text':'richtext','multicolumn':'multicolumn','newsletter':'newsletter',
 'testimonials':'testimonials','collapsible-content':'collapsible','faq':'faq',
 'countdown':'countdown','custom-liquid':'custom','custom-html':'custom','html':'custom',
 'image-with-text':'image-with-text','logo-list':'logo-list','main-product':'products','gallery':'gallery',
};
function stripLiquid(s:string){
 return sanitizeHtml(String(s||'')
  .replace(/\{\{[\s\S]*?\}\}/g,'').replace(/\{%[\s\S]*?%\}/g,'')
  .replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()).slice(0,2000);
}
function pickText(settings:any){
 if(!settings||typeof settings!=='object')return{title:'',text:'',image:''};
 let title='',text='',image='';
 for(const [k,v] of Object.entries(settings)){
  if(typeof v!=='string')continue;
  const key=k.toLowerCase();
  if(!title&&/(heading|title)/.test(key))title=stripLiquid(v);
  else if(!text&&/(text|description|subheading|caption|content)/.test(key))text=stripLiquid(v);
  if(!image&&/(image|banner)/.test(key)&&/^(https?:|\/\/)/.test(v))image=v.startsWith('//')?'https:'+v:v;
 }
 return{title:title.slice(0,200),text,image};
}
function findColor(obj:any,keys:string[]):string{
 // Iterative with depth + node budgets: settings JSON is attacker-shaped
 // (up to 2 MB of nesting) and must not stack-overflow the converter.
 const stack:{v:any,d:number}[]=[{v:obj,d:0}];let nodes=0;
 while(stack.length){
  const{v,d}=stack.pop()!;
  if(!v||typeof v!=='object'||d>12||++nodes>20000)continue;
  const entries=Object.entries(v);
  for(const [k,val] of entries)
   if(typeof val==='string'&&/^#[0-9a-fA-F]{3,8}$/.test(val)&&keys.some(x=>k.toLowerCase().includes(x)))return val;
  for(let i=entries.length-1;i>=0;i--)
   if(entries[i][1]&&typeof entries[i][1]==='object')stack.push({v:entries[i][1],d:d+1});
 }
 return'';
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx||!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const __pw=assertStoreWritable(ctx.store as any);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(await sharedRateLimited(null,'theme-import',ctx.store.id,10,3600_000))
  return NextResponse.json({error:'Too many theme imports. Try again in a while.'},{status:429});
 // Reject before formData() buffers the whole multipart body. A declared
 // content-length is only a fast path: chunked / length-less bodies bypass
 // it entirely, so the ACTUAL request stream is counted under the same cap
 // (zip cap + multipart overhead) and only the capped buffer is handed to
 // formData(). An over-cap stream is cancelled, never fully buffered.
 if(Number(req.headers.get('content-length')||0)>MAX_ZIP_BYTES+1024*1024)
  return NextResponse.json({error:'Theme zip is too large (max 25 MB).'},{status:413});
 const bodyBuf=await readStreamCapped(req.body,MAX_ZIP_BYTES+1024*1024).catch(()=>null);
 if(!bodyBuf||!bodyBuf.length)return NextResponse.json({error:'Theme zip is too large (max 25 MB).'},{status:413});
 const form=await new Request(req.url,{method:'POST',
  headers:{'content-type':req.headers.get('content-type')||''},
  body:bodyBuf as any}).formData().catch(()=>null);
 // Exactly one file part: first-wins among several 'file' parts is a
 // parser-differential ambiguity, never a guess.
 const fileParts=form?form.getAll('file'):[];
 const file=fileParts.length===1?fileParts[0]:null;
 if(!(file instanceof File)||file.size===0)
  return NextResponse.json({error:'Upload a Shopify theme .zip file.'},{status:400});
 // Basename with a real stem only: '.zip', 'x.zip ' and path-like names
 // are parser-differential bait, never a theme upload.
 if(!/^[^\\/\0]+\.zip$/i.test(file.name)
  ||!file.name.replace(/\.zip$/i,'').replace(/[. ]+$/,''))
  return NextResponse.json({error:'Upload a .zip file.'},{status:400});
 if(file.size>MAX_ZIP_BYTES)return NextResponse.json({error:'Theme zip is too large (max 25 MB).'},{status:400});
 // Stream the upload and count ACTUAL bytes (never trust the declared
 // size alone); abort as soon as the cap is crossed.
 const zipBuf=await readStreamCapped(file.stream(),MAX_ZIP_BYTES).catch(()=>null);
 if(!zipBuf||!zipBuf.length)return NextResponse.json({error:'Theme zip is too large (max 25 MB).'},{status:400});
 // Entry-count / central-directory caps BEFORE AdmZip parses any header.
 const preflight=preflightZip(zipBuf);
 if('error' in preflight)return NextResponse.json({error:preflight.error},{status:400});
 let zip:AdmZip;
 try{zip=new AdmZip(zipBuf)}
 catch{return NextResponse.json({error:'That file is not a valid .zip.'},{status:400})}
 const all=zip.getEntries();
 // Parser-differential guard: what AdmZip found must match the directory
 // record exactly — no hidden or dropped entries.
 if(all.length!==preflight.entries||all.length>MAX_ENTRIES)
  return NextResponse.json({error:'That file is not a valid .zip.'},{status:400});
 // Zip-bomb / traversal caps — checked from headers BEFORE decompressing.
 let totalUncompressed=0,totalCompressed=0;
 const seenNames=new Set<string>();
 for(const e of all){
  const rawName=String(e.entryName||'');
  if(!rawName||rawName.length>MAX_NAME_LENGTH||rawName.includes('\0'))
   return NextResponse.json({error:'Theme zip contains an unsafe file path.'},{status:400});
  const key=entryKey(rawName);
  if(!key)return NextResponse.json({error:'Theme zip contains an unsafe file path.'},{status:400});
  if(seenNames.has(key))return NextResponse.json({error:'Theme zip contains duplicate file names.'},{status:400});
  seenNames.add(key);
  const name=rawName.replace(/\\/g,'/');
  if(name.startsWith('/')||/^[a-zA-Z]:/.test(name)||name.split('/').includes('..'))
   return NextResponse.json({error:'Theme zip contains an unsafe file path.'},{status:400});
  const extAttr=Number((e.header as any)?.attr||0);
  if(((extAttr>>>16)&0o170000)===0o120000)
   return NextResponse.json({error:'Theme zip contains a symbolic link.'},{status:400});
  const size=Number((e.header as any)?.size||0);
  const compressed=Number((e.header as any)?.compressedSize||0);
  if(!Number.isFinite(size)||!Number.isFinite(compressed)||size<0||compressed<0)
   return NextResponse.json({error:'That file is not a valid .zip.'},{status:400});
  if(size>MAX_ENTRY_DECLARED)return NextResponse.json({error:'A file inside the zip is too large (max 10 MB each).'},{status:400});
  if(size>0&&compressed===0)return NextResponse.json({error:'That file is not a valid .zip.'},{status:400});
  if(compressed>0&&size/compressed>MAX_RATIO)return NextResponse.json({error:'Theme zip compression ratio is unsafe.'},{status:400});
  totalUncompressed+=size;totalCompressed+=compressed;
  if(totalUncompressed>MAX_TOTAL_DECLARED)return NextResponse.json({error:'Theme zip unpacks too large (max 50 MB).'},{status:400});
  // Compressed extents of a real zip fit inside the file; a larger sum
  // means overlapping entries re-reading the same bomb payload.
  if(totalCompressed>zipBuf.length)
   return NextResponse.json({error:'Theme zip contains overlapping file data.'},{status:400});
 }
 const entries=all.filter(e=>!e.isDirectory);
 // Actual decompressed bytes are budgeted across every entry we read, on
 // top of the per-entry streaming cap in readEntryCapped.
 let actualBudget=MAX_TOTAL_ACTUAL;
 const readEntry=async(suffix:string,maxDepth=99):Promise<ReadResult>=>{
  // Exact path-segment suffix match (case-insensitive, ./ and // folded):
  // 'storvia-theme.json' / 'xconfig/…' must not masquerade as the entry
  // being looked up. Ambiguity is an error, never first-in-directory wins:
  // two candidates at the shallowest depth (e.g. a/config/settings_data.json
  // and b/config/settings_data.json) mean the theme root is unclear.
  const want=suffix.split('/').map(x=>x.toLowerCase());
  const candidates=entries.flatMap(x=>{
   const segs=x.entryName.replace(/\\/g,'/').normalize('NFC').split('/').filter(seg=>seg!==''&&seg!=='.');
   if(segs.length<want.length||segs.length>maxDepth)return[];
   const tail=segs.slice(segs.length-want.length).map(seg=>seg.toLowerCase());
   if(tail.some((seg,i)=>seg!==want[i]))return[];
   return[{e:x,depth:segs.length,root:segs.slice(0,segs.length-want.length).join('/')}];
  });
  if(!candidates.length)return{raw:null,tooLarge:false,corrupt:false,bytes:0};
  const minDepth=Math.min(...candidates.map(c=>c.depth));
  const shallow=candidates.filter(c=>c.depth===minDepth);
  if(shallow.length>1)return{raw:null,tooLarge:false,corrupt:false,bytes:0,ambiguous:true};
  const cap=Math.min(MAX_READ_BYTES,actualBudget);
  if(cap<=0)return readFail('tooLarge');
  const r=await readEntryCapped(shallow[0].e,cap);
  actualBudget-=r.bytes;
  return{...r,root:shallow[0].root};
 };
 // Storvia theme zip: a theme.json (exported from the editor / made by any
 // AI) is returned to the editor, which validates it and saves it as a
 // DRAFT for preview — unlike the Shopify converter below, nothing is
 // written to the live store here.
 // Only a root-level (or single-folder) theme.json is a Storvia theme;
 // a theme.json buried in templates/sections must not hijack a Shopify zip.
 // Read once (the old code decompressed theme.json twice); a present but
 // oversized/corrupt theme.json is an error, never a silent fall-through.
 let storviaEntry=await readEntry('theme.json',2);
 if(storviaEntry.ambiguous)
  return NextResponse.json({error:'Theme zip contains more than one theme.json at the same level — nothing imported.'},{status:400});
 if(!storviaEntry.raw&&!storviaEntry.tooLarge&&!storviaEntry.corrupt)
  storviaEntry=await readEntry('storvia-theme.json',2);
 if(storviaEntry.ambiguous)
  return NextResponse.json({error:'Theme zip contains more than one storvia-theme.json at the same level — nothing imported.'},{status:400});
 if(storviaEntry.tooLarge)
  return NextResponse.json({error:'theme.json inside the zip is too large (max 2 MB) — nothing imported.'},{status:400});
 if(storviaEntry.corrupt)
  return NextResponse.json({error:'theme.json inside the zip is corrupt or uses an unsupported compression method — nothing imported.'},{status:400});
 const storviaRaw=storviaEntry.raw;
 if(storviaRaw){
  let parsed:any=null;
  try{parsed=JSON.parse(storviaRaw)}catch{
   return NextResponse.json({error:'theme.json inside the zip is not valid JSON.'},{status:400});}
  if(!parsed||typeof parsed!=='object'||!Array.isArray(parsed.sections))
   return NextResponse.json({error:'theme.json must be a Storvia theme: {"name":…,"theme":{…},"sections":[…]}. See /docs/themes.'},{status:400});
  await logActivity(ctx.user.email,'theme.import.storvia-draft',`${slug}: ${String(parsed.name||file.name).slice(0,80)}`,ctx.store.id);
  return NextResponse.json({ok:true,storviaTheme:parsed});
 }
 const settingsE=await readEntry('config/settings_data.json',3);
 const indexE=await readEntry('templates/index.json',3);
 const schemaE=await readEntry('config/settings_schema.json',3);
 for(const [e,name] of [[settingsE,'config/settings_data.json'],[indexE,'templates/index.json'],
  [schemaE,'config/settings_schema.json']] as const){
  if(e.ambiguous)return NextResponse.json(
   {error:`Theme zip contains more than one ${name} at the same level — nothing imported.`},{status:400});
  if(e.tooLarge)return NextResponse.json(
   {error:`${name} inside the zip is too large to convert (max 2 MB) — nothing imported.`},{status:400});
  if(e.corrupt)return NextResponse.json(
   {error:`${name} inside the zip is corrupt or uses an unsupported compression method — nothing imported.`},{status:400});
 }
 // Root consistency: settings/index/schema must come from the SAME theme
 // root folder — mixing a/config/… with b/templates/… is ambiguous even
 // when each file is individually unique at its shallowest depth.
 const roots=new Set([settingsE,indexE,schemaE].filter(e=>e.raw).map(e=>e.root||''));
 if(roots.size>1)
  return NextResponse.json({error:'Theme zip mixes files from more than one theme folder — nothing imported.'},{status:400});
 const settingsRaw=settingsE.raw,indexRaw=indexE.raw,schemaRaw=schemaE.raw;
 if(!settingsRaw&&!indexRaw)return NextResponse.json({error:'Not a Shopify theme: config/settings_data.json or templates/index.json not found in the zip.'},{status:400});
 let settingsData:any={},indexData:any={},schemaData:any=[];
 const parseNamed=(raw:string|null,name:string)=>{
  if(!raw)return{value:null};
  try{return{value:JSON.parse(raw)}}
  catch{return{error:`${name} inside the zip is not valid JSON — nothing imported.`}};
 };
 const ps=parseNamed(settingsRaw,'config/settings_data.json');
 if(ps.error)return NextResponse.json({error:ps.error},{status:400});settingsData=ps.value||{};
 const pi=parseNamed(indexRaw,'templates/index.json');
 if(pi.error)return NextResponse.json({error:pi.error},{status:400});indexData=pi.value||{};
 const pc=parseNamed(schemaRaw,'config/settings_schema.json');
 if(pc.error)return NextResponse.json({error:pc.error},{status:400});schemaData=pc.value||[];
 const schemaName=Array.isArray(schemaData)?schemaData.find((x:any)=>x?.theme_name)?.theme_name:'';
 const themeName=(typeof schemaName==='string'&&schemaName.trim()?schemaName.trim().slice(0,120):'')
  ||file.name.split(/[\\/]/).pop()!.replace(/\.zip$/i,'').slice(0,120)||'Imported theme';
 // Collect sections from templates/index.json (order + sections map), fall back to settings_data current.sections
 const rawSections:any[]=[];
 const collect=(src:any)=>{
  if(!src||typeof src!=='object')return;
  const secs=src.sections;if(!secs||typeof secs!=='object')return;
  const order=(Array.isArray(src.order)?src.order:Object.keys(secs)).slice(0,500);
  for(const id of order){const sec=secs[id];if(sec&&sec.type)rawSections.push({id,...sec})}
 };
 const currentObj=typeof settingsData?.current==='string'
  ?(settingsData?.presets?.[settingsData.current]||{}):(settingsData?.current||{});
 collect(indexData);
 if(rawSections.length===0)collect(currentObj);
 const mapped:string[]=[],unmapped:string[]=[],sections:any[]=[];
 const notes:string[]=[];
 if(rawSections.length>40)
  notes.push(`${rawSections.length-40} sections over the 40-section cap were dropped`);
 const otherTemplates=entries.map(e=>e.entryName.replace(/\\/g,'/'))
  .filter(n=>/templates\/(?!index\.json)[^/]+\.json$/.test(n))
  .map(n=>n.split('/').pop());
 if(otherTemplates.length)
  notes.push(`only the home page (templates/index.json) was converted; other templates were not: ${[...new Set(otherTemplates)].slice(0,8).join(', ')}`);
 const codeFiles=entries.map(e=>e.entryName.replace(/\\/g,'/'))
  .filter(n=>/(^|\/)(assets|sections|snippets|layout|locales)\//.test(n)).length;
 if(codeFiles)notes.push(`${codeFiles} Liquid/CSS/JS/locale file(s) were not converted — Liquid and theme JavaScript never run on Storvia`);
 const indexSecs=indexData?.sections&&typeof indexData.sections==='object'
  ?Object.keys(indexData.sections).length:0;
 if(indexSecs>rawSections.length)
  notes.push(`${indexSecs-rawSections.length} section(s) not in the home-page order were skipped`);
 let shopifyImageRefs=0,hiddenBlocks=0,liquidStripped=0,unboundCollections=0,productHandles=0;
 const chromeSkipped:string[]=[];
 let n=0;
 for(const sec of rawSections.slice(0,40)){
  const type=String(sec.type);
  // Header/footer/announcement are NOT converted (the draft keeps your
  // current Storvia header/footer) — never count them as mapped.
  if(['header','footer','announcement-bar'].includes(type)){chromeSkipped.push(type);continue}
  const target=MAP[type];
  if(!target){unmapped.push(type);continue}
  const {title,text,image}=pickText(sec.settings);
  const blockMap=sec.blocks&&typeof sec.blocks==='object'?sec.blocks:{};
  const blockOrder=(Array.isArray(sec.block_order)?sec.block_order:Object.keys(blockMap)).slice(0,500);
  const orderedBlocks=blockOrder.map((id:string)=>blockMap[id]).filter(Boolean);
  hiddenBlocks+=orderedBlocks.filter((b:any)=>b?.disabled===true).length;
  const allBlocks=orderedBlocks.filter((b:any)=>b?.disabled!==true);
  if(allBlocks.length>50)notes.push(`section "${type}": blocks capped at 50`);
  const blocks=allBlocks.slice(0,50);
  const settingsJson=JSON.stringify({s:sec.settings||{},b:blocks.map((b:any)=>b?.settings||{})});
  shopifyImageRefs+=settingsJson.split('shopify://').length-1;
  // Plain image filenames / picker values that are not URLs cannot be copied.
  for(const src of [sec.settings,...blocks.map((b:any)=>b?.settings)])
   for(const [k,v] of Object.entries(src||{}))
    if(typeof v==='string'&&v&&/(image|banner|logo)/i.test(k)
     &&!/^(https?:|\/\/|shopify:\/\/)/.test(v))shopifyImageRefs++;
  const blockText=blocks.map((b:any)=>pickText(b?.settings)).filter((b:any)=>b.title||b.text)
    .map((b:any)=>[b.title,b.text].filter(Boolean).join(' — ')).join('\n');
  const st:any={shopifyType:type};
  const btnLabel=sec.settings?.button_label||sec.settings?.button_text||sec.settings?.buttonLabel;
  const btnLink=sec.settings?.button_link||sec.settings?.button_url||sec.settings?.link;
  if(typeof btnLabel==='string'&&btnLabel.trim())st.buttonText=stripLiquid(btnLabel).slice(0,80);
  // Import door matches render guard: loopback/userinfo https was stored
  // and only silently dropped at render (seller saw a working button).
  if(typeof btnLink==='string'&&(isPublicHttpUrl(btnLink.trim(),{httpsOnly:true})||isSafeInternalPath(btnLink.trim())))st.buttonLink=btnLink.trim().slice(0,500);
  const videoUrl=sec.settings?.video_url||sec.settings?.videoUrl;
  if(typeof videoUrl==='string'){
   try{const u=new URL(videoUrl.trim());
    if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com)$/i.test(u.hostname))
     st.videoUrl=videoUrl.trim().slice(0,500);}catch{/* not a URL: dropped */}
  }
  if(typeof sec.settings?.product==='string'&&sec.settings.product){
   st.shopifyProductHandle=sec.settings.product.slice(0,100);productHandles++;}
  if(sec.settings?.collection)unboundCollections++;
  let html='';
  if(target==='custom'){
   const rawHtml=String(sec.settings?.custom_liquid||sec.settings?.html||'');
   if(/\{\{|\{%/.test(rawHtml))liquidStripped++;
   html=sanitizeHtml(rawHtml.replace(/\{\{[\s\S]*?\}\}/g,'').replace(/\{%[\s\S]*?%\}/g,''));
  }
  sections.push({
   id:'imp-'+(++n)+'-'+type.replace(/[^a-z0-9-]/gi,'').slice(0,30),
   type:target,
   title:title||type.replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase()),
   text:[text,blockText].filter(Boolean).join('\n').slice(0,5000),
   enabled:sec.disabled!==true,
   html,css:'',image:image||'',
   collectionSlug:typeof sec.settings?.collection==='string'?sec.settings.collection.slice(0,100):'',
   settings:st,
  });
  mapped.push(type);
 }
 // Colors/fonts from settings_data current
 const current=currentObj;
 const oldTheme={...defaultTheme,...parseJSON<any>(ctx.store.theme,{})};
 const theme={...oldTheme,preset:'custom'};
 let colorsApplied=false,fontApplied=false;
 const primary=findColor(current,['button','primary','header_background','background_1']);
 const accent=findColor(current,['accent','link','sale','badge']);
 const background=findColor(current,['background','body_bg']);
 const textC=findColor(current,['text','foreground']);
 if(primary){theme.primary=primary;colorsApplied=true}
 if(accent){theme.accent=accent;colorsApplied=true}
 if(background){theme.background=background;colorsApplied=true}
 if(textC){theme.text=textC;colorsApplied=true}
 const fontRaw=JSON.stringify(current).match(/"[^"]*font[^"]*"\s*:\s*"([^"]+)"/i)?.[1]||'';
 if(/serif|georgia|playfair|times/i.test(fontRaw)){theme.font='Georgia, serif';fontApplied=true}
 else if(/sans|inter|helvetica|arial/i.test(fontRaw)){theme.font='Inter, system-ui, sans-serif';fontApplied=true}
 if(!sections.length)
  return NextResponse.json({error:'No convertible sections found in this theme — nothing imported.'+
   (unmapped.length?` Not convertible: ${[...new Set(unmapped)].slice(0,10).join(', ')}.`:''),
   mapped,unmapped:[...new Set(unmapped)]},{status:400});
 const finalSections=sections;
 // Draft only: conversion NEVER overwrites the live theme. The editor loads
 // this as a draft for preview; seller publishes explicitly.
 await logActivity(ctx.user.email,'theme.import.draft',`${slug}: ${themeName} mapped=${mapped.length} unmapped=${unmapped.length}`,ctx.store.id);
 if(chromeSkipped.length)notes.push(`header/footer/announcement not converted (${[...new Set(chromeSkipped)].join(', ')}) — the draft keeps your current Storvia header, footer and announcement bar`);
 if(hiddenBlocks)notes.push(`${hiddenBlocks} hidden block(s) were skipped, matching Shopify`);
 if(liquidStripped)notes.push(`Liquid was stripped from ${liquidStripped} custom section(s) — only the remaining HTML was kept`);
 if(unboundCollections)notes.push(`${unboundCollections} section(s) bound by Shopify collection handle — they show products only if a Storvia collection with that exact slug exists`);
 if(productHandles)notes.push(`${productHandles} featured-product section(s) kept their Shopify product handle only — pick the product again in the editor`);
 if(shopifyImageRefs)notes.push(`${shopifyImageRefs} Shopify-hosted image reference(s) could not be copied — re-add those images in the editor`);
 notes.push('Only headings, text, URL images, collection handles and button labels/links were carried over; other section settings (layout, spacing, per-section colours) were not. Check the draft before publishing.');
 return NextResponse.json({ok:true,themeName,mapped,unmapped:[...new Set(unmapped)],colorsApplied,fontApplied,sectionCount:finalSections.length,
  report:{mapped:mapped.length,skipped:unmapped.length+chromeSkipped.length,sections:finalSections.length,colorsApplied,fontApplied,notes,
   liquid:'Liquid does not run — sections were converted, check the draft before publishing.'},
  storviaTheme:{name:themeName,theme,sections:finalSections}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const POST=jsonRoute(POSTHandler);
