import {NextResponse} from 'next/server';
import {assertStoreWritable} from '@/lib/tenant';
import AdmZip from 'adm-zip';
import {requireStore,logActivity,rateLimit} from '@/lib/auth';
import {parseJSON,defaultTheme} from '@/lib/utils';
import {sanitizeHtml} from '@/lib/sanitize';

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
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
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
 for(const e of all){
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
 const read=(suffix:string)=>{
  const e=entries.find(x=>x.entryName.replace(/\\/g,'/').endsWith(suffix));
  if(!e||Number((e.header as any)?.size||0)>2*1024*1024)return null; // only small JSON is read
  return e.getData().toString('utf8');
 };
 // Storvia theme zip: a theme.json (exported from the editor / made by any
 // AI) is returned to the editor, which validates it and saves it as a
 // DRAFT for preview — unlike the Shopify converter below, nothing is
 // written to the live store here.
 const storviaRaw=read('theme.json')||read('storvia-theme.json');
 if(storviaRaw){
  let parsed:any=null;
  try{parsed=JSON.parse(storviaRaw)}catch{
   return NextResponse.json({error:'theme.json inside the zip is not valid JSON.'},{status:400});}
  if(!parsed||typeof parsed!=='object'||!Array.isArray(parsed.sections))
   return NextResponse.json({error:'theme.json must be a Storvia theme: {"name":…,"theme":{…},"sections":[…]}. See /docs/themes.'},{status:400});
  await logActivity(ctx.user.email,'theme.import.storvia-draft',`${slug}: ${String(parsed.name||file.name).slice(0,80)}`);
  return NextResponse.json({ok:true,storviaTheme:parsed});
 }
 const settingsRaw=read('config/settings_data.json');
 const indexRaw=read('templates/index.json');
 const schemaRaw=read('config/settings_schema.json');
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
 collect(indexData);
 if(rawSections.length===0)collect(settingsData?.current);
 const mapped:string[]=[],unmapped:string[]=[],sections:any[]=[];
 const notes:string[]=[];
 if(rawSections.length>40)
  notes.push(`${rawSections.length-40} sections over the 40-section cap were dropped`);
 const otherTemplates=entries.map(e=>e.entryName.replace(/\\/g,'/'))
  .filter(n=>/templates\/(?!index\.json)[^/]+\.json$/.test(n))
  .map(n=>n.split('/').pop());
 if(otherTemplates.length)
  notes.push(`other templates not converted: ${[...new Set(otherTemplates)].slice(0,8).join(', ')}`);
 let shopifyImageRefs=0;
 let n=0;
 for(const sec of rawSections.slice(0,40)){
  const type=String(sec.type);
  if(['header','footer','announcement-bar'].includes(type)){mapped.push(type+' (store chrome)');continue}
  const target=MAP[type];
  if(!target){unmapped.push(type);continue}
  const {title,text,image}=pickText(sec.settings);
  const allBlocks=sec.blocks&&typeof sec.blocks==='object'?Object.values(sec.blocks):[];
  if(allBlocks.length>50)notes.push(`section "${type}": blocks capped at 50`);
  const blocks=allBlocks.slice(0,50);
  shopifyImageRefs+=JSON.stringify(sec.settings||{}).split('shopify://').length-1;
  const blockText=blocks.map((b:any)=>pickText(b?.settings)).filter(b=>b.title||b.text)
    .map(b=>[b.title,b.text].filter(Boolean).join(' — ')).join('\n');
  sections.push({
   id:'imp-'+(++n)+'-'+type.replace(/[^a-z0-9-]/gi,'').slice(0,30),
   type:target,
   title:title||type.replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase()),
   text:[text,blockText].filter(Boolean).join('\n').slice(0,5000),
   enabled:sec.disabled!==true,
   html:target==='custom'?sanitizeHtml(String(sec.settings?.custom_liquid||sec.settings?.html||'')):'',
   css:'',image:image||'',
   collectionSlug:String(sec.settings?.collection||'').slice(0,100),
   settings:{shopifyType:type},
  });
  mapped.push(type);
 }
 // Colors/fonts from settings_data current
 const current=settingsData?.current||{};
 const oldTheme={...defaultTheme,...parseJSON<any>(ctx.store.theme,{})};
 const theme={...oldTheme,preset:'custom'};
 let colorsApplied=false;
 const primary=findColor(current,['button','primary','header_background','background_1']);
 const accent=findColor(current,['accent','link','sale','badge']);
 const background=findColor(current,['background','body_bg']);
 const textC=findColor(current,['text','foreground']);
 if(primary){theme.primary=primary;colorsApplied=true}
 if(accent){theme.accent=accent;colorsApplied=true}
 if(background){theme.background=background;colorsApplied=true}
 if(textC){theme.text=textC;colorsApplied=true}
 const fontRaw=JSON.stringify(current).match(/"[^"]*font[^"]*"\s*:\s*"([^"]+)"/i)?.[1]||'';
 if(/serif|georgia|playfair|times/i.test(fontRaw)){theme.font='Georgia, serif';colorsApplied=true}
 else if(/sans|inter|helvetica|arial/i.test(fontRaw)){theme.font='Inter, system-ui, sans-serif';colorsApplied=true}
 if(!sections.length)
  return NextResponse.json({error:'No convertible sections found in this theme — nothing imported.'+
   (unmapped.length?` Not convertible: ${[...new Set(unmapped)].slice(0,10).join(', ')}.`:''),
   mapped,unmapped:[...new Set(unmapped)]},{status:400});
 const finalSections=sections;
 // Draft only: conversion NEVER overwrites the live theme. The editor loads
 // this as a draft for preview; seller publishes explicitly.
 await logActivity(ctx.user.email,'theme.import.draft',`${slug}: ${themeName} mapped=${mapped.length} unmapped=${unmapped.length}`);
 if(shopifyImageRefs)notes.push(`${shopifyImageRefs} Shopify-hosted image reference(s) could not be copied — re-add those images in the editor`);
 return NextResponse.json({ok:true,themeName,mapped,unmapped:[...new Set(unmapped)],colorsApplied,sectionCount:finalSections.length,
  report:{mapped:mapped.length,skipped:[...new Set(unmapped)].length,sections:finalSections.length,colorsApplied,notes,
   liquid:'Liquid does not run — sections were converted, check the draft before publishing.'},
  storviaTheme:{name:themeName,theme,sections:finalSections}});
}
