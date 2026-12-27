import {jsonRoute} from '@/lib/api-error';
import {readJsonCapped} from '@/lib/capped-body';
import {sameOriginOk} from '@/lib/auth-guard';
import {themeReauthError} from '@/lib/theme-reauth';
import {NextResponse} from 'next/server';
import {requireOwner, logActivity} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {parseJSON} from '@/lib/utils';
import {
  getOwnerThemes, createOwnerTheme, updateOwnerTheme, deleteOwnerTheme,
  toggleOwnerTheme, setDefaultTheme, resetOwnerTheme, assignThemeToStore,
} from '@/lib/owner-themes';

export const dynamic = 'force-dynamic';

/** Owner themes management. GET: catalog + usage + stores for assignment.
 *  POST actions: create|update|duplicate|delete|toggle|setDefault|reset|assign */
async function GETHandler() {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({error: 'Owner only.'}, {status: 403});
  const [catalog, stores] = await Promise.all([
    getOwnerThemes(),
    prisma.store.findMany({
      select: {id: true, name: true, slug: true, plan: true, status: true, theme: true,
               owner: {select: {email: true}}},
      orderBy: {createdAt: 'desc'}, take: 500,
    }),
  ]);
  return NextResponse.json({
    ok: true, ...catalog,
    stores: stores.map(s => ({
      id: s.id, name: s.name, slug: s.slug, plan: s.plan, status: s.status,
      ownerEmail: s.owner.email, preset: parseJSON<any>(s.theme, {})?.preset || 'custom',
    })),
  });
}

async function POSTHandler(req: Request) {
  if (!sameOriginOk(req))
    return NextResponse.json({error: 'Cross-site request blocked.'}, {status: 403});
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({error: 'Owner only.'}, {status: 403});
  const body = await readJsonCapped(req,2097152);
  const action = String(body?.action || '');
  const key = String(body?.key || '');
  // Sensitive catalog actions (activate/delete/reset/toggle/update-as-
  // publish) need the signed-in owner's own password — added owners
  // included, not primary-only. Create/duplicate stay session-only.
  if (['delete','setDefault','reset','toggle','update'].includes(action)) {
    const denied = await themeReauthError(req, owner, body?.password);
    if (denied) return denied;
  }
  // Fresh-bind like every other owner mutation (round 6): requireOwner +
  // reauth read a snapshot; a demoted/suspended/reset owner must not act
  // on it. Covers create/duplicate too (session-only, still mutations).
  const {assertOwnerFresh} = await import('@/lib/owner-admin');
  const stale = await assertOwnerFresh(owner);
  if (stale) return NextResponse.json({error: stale.error}, {status: stale.status});
  let result: {ok: boolean; message?: string; error?: string};
  switch (action) {
    case 'create': result = await createOwnerTheme(body?.input); break;
    case 'duplicate': {
      const {themes} = await getOwnerThemes();
      const src = themes.find(t => t.key === key);
      result = src
        ? await createOwnerTheme({name: `${src.name} copy`.slice(0, 60), desc: src.desc, theme: src.theme}, key)
        : {ok: false, error: 'Theme not found.'};
      break;
    }
    case 'update': result = await updateOwnerTheme(key, body?.input); break;
    case 'delete': result = await deleteOwnerTheme(key); break;
    case 'toggle': result = await toggleOwnerTheme(key, body?.enabled === true); break;
    case 'setDefault': result = await setDefaultTheme(key); break;
    case 'reset': result = await resetOwnerTheme(key); break;
    case 'assign': result = await assignThemeToStore(String(body?.storeId || ''), key); break; // always refused: defaults only
    default: return NextResponse.json({error: `Unknown action: ${action}`}, {status: 400});
  }
  if (!result.ok) return NextResponse.json({error: result.error || 'Failed.'}, {status: 400});
  await logActivity(owner.email, `theme.${action}`, key || result.message || '');
  return NextResponse.json({ok: true, message: result.message, ...(await getOwnerThemes())});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
