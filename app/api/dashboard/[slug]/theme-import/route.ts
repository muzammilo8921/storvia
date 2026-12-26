import {NextResponse} from 'next/server';
import {assertStoreWritable} from '@/lib/tenant';
import AdmZip from 'adm-zip';
import {requireStore,logActivity,rateLimit} from '@/lib/auth';
import {parseJSON,defaultTheme} from '@/lib/utils';
import {sanitizeHtml} from '@/lib/sanitize';
import {jsonRoute} from '@/lib/api-error';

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
 if(!obj||typeof obj!=='object')return'';
 for(const [k,v] of Object.entries(obj)){
  if(typeof v==='string'&&/^#[0-9a-fA-F]{3,8}$/.test(v)&&keys.some(x=>k.toLowerCase().includes(x)))return v;
  if(v&&typeof v==='object'){const r=findColor(v,keys);if(r)return r}
 }
 return'';
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);const __pw=assertStoreWritable((ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!ctx||!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 if(!rateLimit('theme-import:'+ctx.store.id,10,3600_000))
  return NextResponse.json({error:'Too many theme imports. Try again in a while.'},{status:429});
 const form=await req.formData().catch(()=>null);
 const file=form?.get('file');
 if(!(file instanceof File)||file.size===0)
  return NextResponse.json({error:'Upload a Shopify theme .zip file.'},{status:400});
 if(!/\.zip$/i.test(file.name))return NextResponse.json({error:'Upload a .zip file.'},{status:400});
 if(file.size>25*1024*1024)return NextResponse.json({error:'Theme zip is too large (max 25 MB).'},{status:400});
 let zip:AdmZip;
 try{zip=new AdmZip(Buffer.from(await file.arrayBuffer()))}
 catch{return NextResponse.json({error:'That file is not a valid .zip.'},{status:400})}
 const all=zip.getEntries();
 // Zip-bomb / traversal caps — checked from headers BEFORE decompressing.
 if(all.length>2000)return NextResponse.json({error:'Theme zip has too many files (max 2000).'},{status:400});
 let totalUncompressed=0;
 const seenNames=new Set<string>();
 for(const e of all){
  const normName=e.entryName.replace(/\\/g,'/').toLowerCase();
  if(seenNames.has(normName))return NextResponse.json({error:'Theme zip contains duplicate file names.'},{status:400});
  seenNames.add(normName);
  const name=e.entryName.replace(/\\/g,'/');
  if(name.startsWith('/')||/^[a-zA-Z]:/.test(name)||name.split('/').includes('..'))
   return NextResponse.json({error:'Theme zip contains an unsafe file path.'},{status:400});
  const extAttr=Number((e.header as any)?.attr||0);
  if(((extAttr>>>16)&0o170000)===0o120000)
   return NextResponse.json({error:'Theme zip contains a symbolic link.'},{status:400});
  const size=Number((e.header as any)?.size||0);
  const compressed=Number((e.header as any)?.compressedSize||0);
  if(size>10*1024*1024)return NextResponse.json({error:'A file inside the zip is too large (max 10 MB each).'},{status:400});
  if(compressed>0&&size/compressed>100)return NextResponse.json({error:'Theme zip compression ratio is unsafe.'},{status:400});
  totalUncompressed+=size;
  if(totalUncompressed>50*1024*1024)return NextResponse.json({error:'Theme zip unpacks too large (max 50 MB).'},{status:400});
 }
 const entries=all.filter(e=>!e.isDirectory);
 const readEntry=(suffix:string,maxDepth=99)=>{
  const e=entries.find(x=>{const n=x.entryName.replace(/\\/g,'/');
   return n.endsWith(suffix)&&n.split('/').length<=maxDepth});
  if(!e)return{raw:null as string|null,tooLarge:false};
  if(Number((e.header as any)?.size||0)>2*1024*1024)return{raw:null,tooLarge:true};
  let buf:Buffer;try{buf=e.getData()}catch{return{raw:null,tooLarge:true}}
  // Header sizes can lie (stored entries): enforce the ACTUAL size.
  if(buf.length>2*1024*1024)return{raw:null,tooLarge:true};
  return{raw:buf.toString('utf8'),tooLarge:false};
 };
 // Storvia theme zip: a theme.json (exported from the editor / made by any
 // AI) is returned to the editor, which validates it and saves it as a
 // DRAFT for preview — unlike the Shopify converter below, nothing is
 // written to the live store here.
 // Only a root-level (or single-folder) theme.json is a Storvia theme;
 // a theme.json buried in templates/sections must not hijack a Shopify zip.
 const storviaEntry=readEntry('theme.json',2).raw?readEntry('theme.json',2):readEntry('storvia-theme.json',2);
 if(storviaEntry.tooLarge)
  return NextResponse.json({error:'theme.json inside the zip is too large (max 2 MB) — nothing imported.'},{status:400});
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
 const settingsE=readEntry('config/settings_data.json');
 const indexE=readEntry('templates/index.json');
 const schemaE=readEntry('config/settings_schema.json');
 for(const [e,name] of [[settingsE,'config/settings_data.json'],[indexE,'templates/index.json'],
  [schemaE,'config/settings_schema.json']] as const)
  if(e.tooLarge)return NextResponse.json(
   {error:`${name} inside the zip is too large to convert (max 2 MB) — nothing imported.`},{status:400});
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
 const themeName=(Array.isArray(schemaData)?schemaData.find((x:any)=>x?.theme_name)?.theme_name:'')||file.name.replace(/\.zip$/i,'');
 // Collect sections from templates/index.json (order + sections map), fall back to settings_data current.sections
 const rawSections:any[]=[];
 const collect=(src:any)=>{
  if(!src||typeof src!=='object')return;
  const secs=src.sections;if(!secs||typeof secs!=='object')return;
  const order=Array.isArray(src.order)?src.order:Object.keys(secs);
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
  const blockOrder=Array.isArray(sec.block_order)?sec.block_order:Object.keys(blockMap);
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
  if(typeof btnLink==='string'&&/^(https:\/\/|\/)/.test(btnLink.trim()))st.buttonLink=btnLink.trim().slice(0,500);
  const videoUrl=sec.settings?.video_url||sec.settings?.videoUrl;
  if(typeof videoUrl==='string'&&/youtube|youtu\.be|vimeo/i.test(videoUrl))st.videoUrl=videoUrl.slice(0,500);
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
   collectionSlug:String(sec.settings?.collection||'').slice(0,100),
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
