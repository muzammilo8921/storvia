import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';import {getOwnerThemes} from '@/lib/owner-themes';
export const dynamic='force-dynamic';
// Theme versioning: owner edits DEFAULT theme (new version). Store keeps its
// snapshot until the seller themselves clicks Update here. Content, products
// and custom sections (separate field) are preserved.
async function status(slug:string){
 const ctx=await requireStore(slug);if(!ctx)return null;
 const theme=parseJSON<any>(ctx.store.theme,{});
 const preset=theme.preset||'minimal';
 const {themes}=await getOwnerThemes();
 const def=themes.find(t=>t.key===preset);
 const storeVersion=Number(theme.themeVersion||1);
 const defaultVersion=def?.version||1;
 return {ctx,theme,preset,def,storeVersion,defaultVersion,updateAvailable:!!def&&defaultVersion>storeVersion};
}
export async function GET(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const s=await status(slug);
 if(!s)return NextResponse.json({error:'Store not found.'},{status:404});
 return NextResponse.json({preset:s.preset,storeVersion:s.storeVersion,defaultVersion:s.defaultVersion,updateAvailable:s.updateAvailable});
}
export async function POST(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const s=await status(slug);
 if(!s)return NextResponse.json({error:'Store not found.'},{status:404});
 if(!s.def)return NextResponse.json({error:'Theme not in catalogue.'},{status:400});
 if(!s.updateAvailable)return NextResponse.json({ok:true,message:'Already up to date.',version:s.storeVersion});
 const merged={...s.theme,...s.def.theme,preset:s.preset,themeVersion:s.defaultVersion,
  // preserve seller content
  heroTitle:s.theme.heroTitle,heroSub:s.theme.heroSub,heroImage:s.theme.heroImage,
  announcement:s.theme.announcement,currency:s.theme.currency,header:s.theme.header,footer:s.theme.footer};
 await prisma.store.update({where:{id:s.ctx.store.id},data:{theme:JSON.stringify(merged)}});
 return NextResponse.json({ok:true,message:`Theme updated to v${s.defaultVersion}.`,version:s.defaultVersion});
}
