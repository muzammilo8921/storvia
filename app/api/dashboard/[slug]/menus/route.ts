import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {requireStore,logActivity} from '@/lib/auth';
import {parseJSON} from '@/lib/utils';
import {menusSchema,normalizeMenus,syncLegacyNav} from '@/lib/menus';
import {menuTargetLists,menuTargetMaps,normalizeMenuTargets} from '@/lib/menu-targets';
import {assertStoreWritable} from '@/lib/tenant';
import {jsonRoute} from '@/lib/api-error';
import {updateStoreThemeCas} from '@/lib/store-settings-cas';
/** Menus / navigation editor API (complete100/078, FEATURE-PARITY §12).
 * Menus live in Store.theme.menus (3 levels); saving also syncs legacy
 * header.nav/footer.columns. Collection/page/post targets are row IDs
 * (legacy slugs migrated here). Owner/admin only. */
async function GETHandler(_req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 const theme=parseJSON<any>(ctx.store.theme,{});
 const targets=await menuTargetLists(ctx.store.id);
 const menus=normalizeMenus(theme);
 normalizeMenuTargets(menus as any,targets); // present IDs to the editor
 return NextResponse.json({data:{menus},targets});
}
async function POSTHandler(req:Request,{params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;const ctx=await requireStore(slug);
 if(!ctx)return NextResponse.json({error:'Not allowed'},{status:403});
 if(!['owner','admin'].includes(ctx.role))return NextResponse.json({error:'Owner/admin only.'},{status:403});
 const writable=assertStoreWritable(ctx.store as any);
 if(!writable.ok)return NextResponse.json({error:writable.error},{status:writable.status});
 const p=menusSchema.safeParse(await readJsonCapped(req,1048576));
 if(!p.success)return NextResponse.json({error:p.error.issues[0]?.message||'Invalid menus'},{status:400});
 const menus=p.data.menus;
 const targets=await menuTargetLists(ctx.store.id);
 const err=normalizeMenuTargets(menus as any,targets);
 if(err)return NextResponse.json({error:err},{status:400});
 // CAS over the fresh theme blob: merging over the auth-time snapshot
 // resurrected a just-published theme / currency / chrome edit.
 const cas=await updateStoreThemeCas(ctx.store.id,({theme:old})=>({
  theme:{...old,menus,...syncLegacyNav(old,menus,menuTargetMaps(targets))},
  value:true}));
 if(!cas.ok)return NextResponse.json({error:cas.error},{status:cas.status});
 await logActivity(ctx.user.email,'menus.update',`${slug} menus=${menus.length}`);
 return NextResponse.json({ok:true,data:{menus}});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
