import {NextResponse} from 'next/server';
import {logEvent} from '@/lib/observability'; // dec31-next143
import {assertStoreWritable} from '@/lib/tenant';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {parseJSON,defaultTheme,defaultSections} from '@/lib/utils';import {getOwnerThemeByKey} from '@/lib/owner-themes';
import {THEME_PRESETS} from '@/lib/themes';
import {createDraft,normalizeThemePayload} from '@/lib/theme-drafts';
import {normalizeHeaderFooter} from '@/lib/header-footer';
import {logActivity} from '@/lib/auth';
import {jsonRoute} from '@/lib/api-error';
import {sameOriginOk,sharedRateLimited} from '@/lib/auth-guard';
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
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const s=await status(slug);
 if(!s||!['owner','admin'].includes(s.ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 return NextResponse.json({preset:s.preset,storeVersion:s.storeVersion,defaultVersion:s.defaultVersion,updateAvailable:s.updateAvailable});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 if(!sameOriginOk(req))return NextResponse.json({error:'Cross-site request blocked.'},{status:403});
 const {slug}=await params;const s=await status(slug);
 if(!s)return NextResponse.json({error:'Store not found.'},{status:404});const __pw=assertStoreWritable((s.ctx as any)?.store);if(!__pw.ok)return NextResponse.json({error:__pw.error},{status:__pw.status});
 if(!['owner','admin'].includes(s.ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 if(await sharedRateLimited(null,'theme-update',s.ctx.store.id,30,3600_000))return NextResponse.json({error:'Too many theme updates. Try again in a while.'},{status:429});
 if(!s.def||!s.def.enabled)return NextResponse.json({error:'Theme not available.'},{status:400});
 if(!s.updateAvailable)return NextResponse.json({ok:true,message:'Already up to date.',version:s.storeVersion});
 const presetHero=THEME_PRESETS.find(p=>p.key===s.preset)?.theme.heroImage;
 const heroImage=s.theme.heroImage&&!String(s.theme.heroImage).startsWith('/themes/')
  &&!THEME_PRESETS.some(p=>p.theme.heroImage===s.theme.heroImage)
  ?s.theme.heroImage:(presetHero||s.theme.heroImage);
 const merged={...s.theme,...s.def.theme,preset:s.preset,themeVersion:s.defaultVersion,
  // preserve seller content
  heroTitle:s.theme.heroTitle,heroSub:s.theme.heroSub,heroText:s.theme.heroText,heroImage,
  announcement:s.theme.announcement,announcementOn:s.theme.announcementOn,
  currency:s.theme.currency,header:s.theme.header,footer:s.theme.footer,
  themeName:s.theme.themeName,published:s.theme.published,publishedAt:s.theme.publishedAt};
 // Review-first (parity #3): the update lands as a DRAFT merged over the
 // seller's content; live colours/fonts are never reset silently.
 const {header,footer}=normalizeHeaderFooter(s.theme);
 const sections=parseJSON<any>(s.ctx.store.sections,defaultSections);
 try{
  const draft=await createDraft(s.ctx.store,s.ctx.user.email,
   `${s.theme.themeName||s.preset} update v${s.defaultVersion}`,
   normalizeThemePayload({theme:merged,
    sections:Array.isArray(sections)?sections:defaultSections,header,footer},
    defaultTheme));
  await logActivity(s.ctx.user.email,'theme.update.draft',`${slug}: v${s.defaultVersion}`);
  return NextResponse.json({ok:true,draftId:draft.id,
   message:`Update v${s.defaultVersion} saved as a draft — open Themes in the editor to review and Publish. Your live theme is unchanged.`,
   version:s.defaultVersion});
 }catch(e:any){logEvent('error','theme.update_failed',{message:e instanceof Error?e.message:String(e)});return NextResponse.json({error:'Update failed.'},{status:400});}
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
