import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';import {requireStore} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {headerFooterSchema,normalizeHeaderFooter,resolveHref} from '@/lib/header-footer';
/** Header & footer editor API (complete100/050). Merges into Store.theme JSON
 * preserving every other theme key; owner/admin only (same rule as theme). */
export async function GET(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const theme=parseJSON<any>(ctx.store.theme,{});
 return NextResponse.json({data:normalizeHeaderFooter(theme),announcement:theme.announcement||'',headerStyle:theme.headerStyle||'classic'});
}
export async function POST(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const p=headerFooterSchema.safeParse(await req.json().catch(()=>null));
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Invalid input'},{status:400});
 const clean=(links:{label:string;href:string}[])=>links.filter(l=>l.label.trim());
 const header={...p.data.header,nav:clean(p.data.header.nav)};
 const footer={...p.data.footer,columns:p.data.footer.columns.filter(c=>c.title.trim()).map(c=>({...c,links:clean(c.links)}))};
 const theme={...parseJSON<any>(ctx.store.theme,{}),header,footer,announcementOn:header.showAnnouncement,announcementLink:header.announcementLink?resolveHref(slug,header.announcementLink):''};
 await prisma.store.update({where:{id:ctx.store.id},data:{theme:JSON.stringify(theme)}});
 return NextResponse.json({ok:true,data:{header,footer}});
}
