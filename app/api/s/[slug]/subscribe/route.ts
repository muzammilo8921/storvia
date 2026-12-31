import { NextResponse, after } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requestDoubleOptIn, subscribeLimited, subscribeTimingFloor } from '@/lib/marketing';
import {jsonRoute} from '@/lib/api-error';
import {isStorefrontClosed,STOREFRONT_CLOSED_SELECT} from '@/lib/tenant'; // dec31-next112
import { readTextCapped } from '@/lib/capped-body';

// Double opt-in: subscribing sends only a confirmation mail; campaigns/
// flows send to status='subscribed' only. Confirming with a FRESH token
// clears an unsubscribe suppression (never bounce/complaint).
// Abuse/oracle hardening: durable DB caps (email 5/h, IP 30/h, list
// 200/h, global 2000/h — rotating IPs/emails still hit list/global),
// honeypot field, and a UNIFORM response: same body, same status, same
// timing floor whether the address is new, pending, already subscribed,
// suppressed, rate-limited, or the mail attempt fails. The old 502-on-
// mail-failure and fast already-subscribed path were status oracles.
const Body = z.object({ email: z.string().email().max(254),
  website: z.string().max(200).optional().default('') });
async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const startedAt = Date.now();
  const { slug } = await params;
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true, name: true, slug: true, apps: true, ...STOREFRONT_CLOSED_SELECT } });
  // dec31-next112: closed/paused store harvests no subscribers / sends no confirm mail.
  if (!store || isStorefrontClosed(store)) return NextResponse.json({ error: 'Store not found' }, { status: 404 });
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
  if (await subscribeLimited(req, store.id, email, p.data.website)) return uniform();
  // Mail work after the response: SMTP variance/failure can neither
  // leak subscription status through timing nor through a 502. The
  // outbox retry owns delivery once queued; failures are logged only.
  after(async () => {
    try { await requestDoubleOptIn({ store: store as any, email }); }
    catch (e) { console.error('[subscribe] confirm mail failed:', e instanceof Error ? e.message : e); }
  });
  return uniform();
}
export const POST=jsonRoute(POSTHandler);
