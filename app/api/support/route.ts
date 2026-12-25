import {NextResponse} from 'next/server';
import {prisma} from '@/lib/prisma';
import {getUser, logActivity, rateLimit} from '@/lib/auth';
import {clean, ensureSupportTables, oneOf, publicTicket, TICKET_CATEGORIES, TICKET_PRIORITIES, ticketMessages, tickets} from '@/lib/support-tickets';
import {jsonRoute} from '@/lib/api-error';

export const dynamic = 'force-dynamic';

// GET /api/support — signed-in user's own tickets
async function GETHandler() {
  const user = await getUser();
  if (!user) return NextResponse.json({error: 'Sign in first.'}, {status: 401});
  await ensureSupportTables();
  const rows = await tickets().findMany({
    where: {userId: user.id}, orderBy: {lastReplyAt: 'desc'}, take: 100,
    include: {_count: {select: {messages: true}}},
  });
  return NextResponse.json({tickets: rows.map((t: any) => publicTicket(t, false))});
}

// POST /api/support {subject, body, category?, priority?, storeSlug?}
async function POSTHandler(req: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({error: 'Sign in first.'}, {status: 401});
  if (!rateLimit(`support:${user.id}`, 10, 3600_000))
    return NextResponse.json({error: 'Too many tickets this hour. Please wait.'}, {status: 429});
  const b = await req.json().catch(() => ({}));
  const subject = clean(b.subject, 160), body = clean(b.body, 5000);
  if (subject.length < 3 || body.length < 5)
    return NextResponse.json({error: 'Add a subject and describe the issue.'}, {status: 400});
  await ensureSupportTables();
  // Only attach a store the user actually owns / staffs.
  let storeId: string | null = null, storeSlug = '';
  const slug = clean(b.storeSlug, 80).toLowerCase();
  if (slug) {
    const store = await prisma.store.findFirst({
      where: {slug, OR: [{ownerId: user.id}, {staff: {some: {email: user.email, status: 'active'}}}]},
      select: {id: true, slug: true},
    });
    if (store) { storeId = store.id; storeSlug = store.slug; }
  }
  const ticket = await tickets().create({
    data: {
      userId: user.id, userEmail: user.email, userName: (user as any).name || '',
      storeId, storeSlug, subject,
      category: oneOf(b.category, TICKET_CATEGORIES, 'other'),
      priority: oneOf(b.priority, TICKET_PRIORITIES, 'normal'),
    },
  });
  await ticketMessages().create({
    data: {ticketId: ticket.id, authorId: user.id, authorEmail: user.email, authorRole: (user as any).role || 'USER', body},
  });
  await logActivity(user.email, 'support.ticket.create', `${ticket.id} ${subject}`);
  return NextResponse.json({ok: true, ticket: publicTicket(ticket, false)}, {status: 201});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
