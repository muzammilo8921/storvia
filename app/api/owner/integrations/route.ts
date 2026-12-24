import {NextResponse} from 'next/server';
import {requireOwner, logActivity, rateLimit} from '@/lib/auth';
import {getHubState, saveHubValues} from '@/lib/settings-hub';

export const dynamic = 'force-dynamic';

/** Owner-only: all 1000 platform settings/integrations.
 *  GET returns plain values + which secrets are set (never secret values).
 *  POST {values:{id:value}} saves a batch; blank secret keeps the saved one,
 *  "__clear__" removes it. */
export async function GET() {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({error: 'Owner only.'}, {status: 403});
  return NextResponse.json({ok: true, ...(await getHubState())});
}

export async function POST(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({error: 'Owner only.'}, {status: 403});
  if (!rateLimit('owner-integrations:' + owner.id, 120, 3600_000))
    return NextResponse.json({error: 'Too many saves. Try again later.'}, {status: 429});
  const body = await req.json().catch(() => null);
  const values = body?.values;
  if (!values || typeof values !== 'object' || Array.isArray(values))
    return NextResponse.json({error: 'Send {values:{...}}.'}, {status: 400});
  if (Object.keys(values).length > 1000)
    return NextResponse.json({error: 'Too many settings in one save.'}, {status: 400});
  try {
    const r = await saveHubValues(values);
    if (!r.ok) return NextResponse.json({error: r.error}, {status: 400});
    await logActivity(owner.email, 'settings.hub.save', r.changed.join(',').slice(0, 500));
    return NextResponse.json({ok: true, changed: r.changed, ...r.state});
  } catch (e: any) {
    return NextResponse.json({error: String(e?.message || 'Could not save.')}, {status: 400});
  }
}
