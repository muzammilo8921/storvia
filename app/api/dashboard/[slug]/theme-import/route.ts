import {NextResponse} from 'next/server';
import AdmZip from 'adm-zip';
import {prisma} from '@/lib/prisma';import {requireStore,logActivity} from '@/lib/auth';
import {parseJSON,defaultTheme,defaultSections} from '@/lib/utils';
import {sanitizeHtml} from '@/lib/sanitize';

// Shopify section type -> Storvia section type
const MAP:Record<string,string>={
 'image-banner':'hero','slideshow':'hero','video':'banner','banner':'banner',
 'featured-collection':'featured-collection','featured-product':'products','collection-list':'collections',
 'rich-text':'richtext','multicolumn':'multicolumn','newsletter':'newsletter',
 'testimonials':'testimonials','collapsible-content':'faq','faq':'faq',
 'countdown':'countdown','custom-liquid':'custom','custom-html':'custom','html':'custom',
 'image-with-text':'richtext','logo-list':'multicolumn','main-product':'products',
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
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx||!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const form=await req.formData().catch(()=>null);
 const file=form?.get('file') as File|null;
 if(!file)return NextResponse.json({error:'Upload a Shopify theme .zip file.'},{status:400});
 if(file.size>25*1024*1024)return NextResponse.json({error:'Theme zip is too large (max 25 MB).'},{status:400});
 let zip:AdmZip;
 try{zip=new AdmZip(Buffer.from(await file.arrayBuffer()))}
 catch{return NextResponse.json({error:'That file is not a valid .zip.'},{status:400})}
 const entries=zip.getEntries().filter(e=>!e.isDirectory);
 const read=(suffix:string)=>{
  const e=entries.find(x=>x.entryName.replace(/\\/g,'/').endsWith(suffix));
  return e?e.getData().toString('utf8'):null;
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
 try{if(settingsRaw)settingsData=JSON.parse(settingsRaw)}catch{}
 try{if(indexRaw)indexData=JSON.parse(indexRaw)}catch{}
 try{if(schemaRaw)schemaData=JSON.parse(schemaRaw)}catch{}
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
 let n=0;
 for(const sec of rawSections.slice(0,40)){
  const type=String(sec.type);
  if(['header','footer','announcement-bar'].includes(type)){mapped.push(type+' (store chrome)');continue}
  const target=MAP[type];
  if(!target){unmapped.push(type);continue}
  const {title,text,image}=pickText(sec.settings);
  const blocks=sec.blocks&&typeof sec.blocks==='object'?Object.values(sec.blocks):[];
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
 const finalSections=sections.length?sections:defaultSections;
 await prisma.store.update({where:{id:ctx.store.id},data:{theme:JSON.stringify(theme),sections:JSON.stringify(finalSections)}});
 await logActivity(ctx.user.email,'theme.import',`${slug}: ${themeName} mapped=${mapped.length} unmapped=${unmapped.length}`);
 return NextResponse.json({ok:true,themeName,mapped,unmapped,colorsApplied,sectionCount:finalSections.length});
}
