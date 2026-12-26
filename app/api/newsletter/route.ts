import { NextResponse, after } from 'next/server';
import { z } from 'zod';
import { requestDoubleOptIn, subscribeLimited, subscribeTimingFloor } from '@/lib/marketing';
import {jsonRoute} from '@/lib/api-error';
import { readTextCapped } from '@/lib/capped-body';

// Platform newsletter: same double opt-in as store lists; owner
// campaigns skip pending/unsubscribed. Uniform body/status/timing for
// new, pending, already-subscribed, suppressed, rate-limited and
// mail-failure alike (see store subscribe route) — no status oracle.
// Durable caps: email 5/h, IP 30/h, platform list 200/h, global 2000/h.
const Body = z.object({ email: z.string().email().max(254),
  website: z.string().max(200).optional().default('') });
async function POSTHandler(req: Request) {
  const startedAt = Date.now();
  if (Number(req.headers.get('content-length') || 0) > 4096)
    return NextResponse.json({ error: 'Invalid email.' }, { status: 400 });
  const raw = await readTextCapped(req, 4096);
  let parsed: unknown = null; try { parsed = raw === null ? null : JSON.parse(raw); } catch { parsed = null; }
  const p = Body.safeParse(parsed);
  if (!p.success) return NextResponse.json({ error: 'Invalid email.' }, { status: 400 });
  const email = p.data.email.toLowerCase().trim();
  const uniform = async () => {
    await subscribeTimingFloor(startedAt);
    return NextResponse.json({ ok: true, pending: true });
  };
  if (await subscribeLimited(req, 'platform', email, p.data.website)) return uniform();
  after(async () => {
    try { await requestDoubleOptIn({ store: null, email }); }
    catch (e) { console.error('[newsletter] confirm mail failed:', e instanceof Error ? e.message : e); }
  });
  return uniform();
}
export const POST=jsonRoute(POSTHandler);
