import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';import {getOwnerThemeByKey} from '@/lib/owner-themes';
export const dynamic='force-dynamic';
// Theme versioning: owner edits DEFAULT theme (new version). Store keeps its
// snapshot until the seller themselves clicks Update here. Content, products
// and custom sections (separate field) are preserved.
async function status(slug:string){
 const ctx=await requireStore(slug);if(!ctx)return null;
 const theme=parseJSON<any>(ctx.store.theme,{});
 const preset=theme.preset||'minimal';
 const def=await getOwnerThemeByKey(preset);
 const storeVersion=Number(theme.themeVersion||1);
 const defaultVersion=def?.version||1;
 return {ctx,theme,preset,def,storeVersion,defaultVersion,updateAvailable:!!def&&def.enabled&&defaultVersion>storeVersion};
}
export async function GET(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const s=await status(slug);
 if(!s)return NextResponse.json({error:'Store not found.'},{status:404});
 return NextResponse.json({preset:s.preset,storeVersion:s.storeVersion,defaultVersion:s.defaultVersion,updateAvailable:s.updateAvailable});
}
export async function POST(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const s=await status(slug);
 if(!s)return NextResponse.json({error:'Store not found.'},{status:404});
 if(!['owner','admin'].includes(s.ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 if(!s.def||!s.def.enabled)return NextResponse.json({error:'Theme not available.'},{status:400});
 if(!s.updateAvailable)return NextResponse.json({ok:true,message:'Already up to date.',version:s.storeVersion});
 const BUILTIN=['minimal','bold','elegant','fresh','luxe','rose'];
 const heroImage=s.theme.heroImage&&!String(s.theme.heroImage).startsWith('/themes/')
  ?s.theme.heroImage:`/themes/${BUILTIN.includes(s.preset)?s.preset:'minimal'}.webp`;
 const merged={...s.theme,...s.def.theme,preset:s.preset,themeVersion:s.defaultVersion,
  // preserve seller content
  heroTitle:s.theme.heroTitle,heroSub:s.theme.heroSub,heroText:s.theme.heroText,heroImage,
  announcement:s.theme.announcement,announcementOn:s.theme.announcementOn,
  currency:s.theme.currency,header:s.theme.header,footer:s.theme.footer,
  themeName:s.theme.themeName,published:s.theme.published,publishedAt:s.theme.publishedAt};
 await prisma.store.update({where:{id:s.ctx.store.id},data:{theme:JSON.stringify(merged)}});
 return NextResponse.json({ok:true,message:`Theme updated to v${s.defaultVersion}.`,version:s.defaultVersion});
}
