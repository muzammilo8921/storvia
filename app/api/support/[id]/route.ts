import {NextResponse} from 'next/server';
import {getUser, isOwnerUser, logActivity, rateLimit} from '@/lib/auth';
import {clean, ensureSupportTables, oneOf, publicTicket, TICKET_PRIORITIES, TICKET_STATUSES, ticketMessages, tickets} from '@/lib/support-tickets';
import {jsonRoute} from '@/lib/api-error';

export const dynamic = 'force-dynamic';

async function load(id: string) {
  const user = await getUser();
  if (!user) return {error: NextResponse.json({error: 'Sign in first.'}, {status: 401})};
  await ensureSupportTables();
  const ticket = await tickets().findUnique({where: {id}});
  if (!ticket) return {error: NextResponse.json({error: 'Ticket not found.'}, {status: 404})};
  const owner = await isOwnerUser(user);
  if (!owner && ticket.userId !== user.id)
    return {error: NextResponse.json({error: 'Ticket not found.'}, {status: 404})};
  return {user, ticket, owner};
}

// GET /api/support/:id — thread (internal notes hidden from the customer)
async function GETHandler(_req: Request, {params}: {params: Promise<{id: string}>}) {
  const r = await load((await params).id);
  if (r.error) return r.error;
  const messages = await ticketMessages().findMany({
    where: {ticketId: r.ticket.id, ...(r.owner ? {} : {internal: false})},
    orderBy: {createdAt: 'asc'}, take: 500,
  });
  return NextResponse.json({ticket: publicTicket(r.ticket, !!r.owner), messages, isOwner: !!r.owner});
}

// POST /api/support/:id {body, internal?} — reply; customer reply reopens, owner reply -> pending
async function POSTHandler(req: Request, {params}: {params: Promise<{id: string}>}) {
  const r = await load((await params).id);
  if (r.error) return r.error;
  if (!rateLimit(`support-reply:${r.user!.id}`, 60, 3600_000))
    return NextResponse.json({error: 'Too many replies. Please wait.'}, {status: 429});
  const b = await req.json().catch(() => ({}));
  const body = clean(b.body, 5000);
  if (body.length < 1) return NextResponse.json({error: 'Write a reply first.'}, {status: 400});
  const internal = !!r.owner && b.internal === true;
  const message = await ticketMessages().create({
    data: {
      ticketId: r.ticket.id, authorId: r.user!.id, authorEmail: r.user!.email,
      authorRole: r.owner ? 'OWNER' : ((r.user as any).role || 'USER'), body, internal,
    },
  });
  const status = internal ? r.ticket.status
    : r.owner ? (r.ticket.status === 'closed' ? 'closed' : 'pending') : 'open';
  const ticket = await tickets().update({
    where: {id: r.ticket.id}, data: {status, lastReplyAt: new Date()},
  });
  await logActivity(r.user!.email, internal ? 'support.ticket.note' : 'support.ticket.reply', r.ticket.id);
  return NextResponse.json({ok: true, message, ticket: publicTicket(ticket, !!r.owner)});
}

// PATCH /api/support/:id — owner: status/priority/assignedTo/internalNote; customer: close/reopen own
async function PATCHHandler(req: Request, {params}: {params: Promise<{id: string}>}) {
  const r = await load((await params).id);
  if (r.error) return r.error;
  const b = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (b.status !== undefined) {
    const status = oneOf(b.status, TICKET_STATUSES, r.ticket.status);
    if (!r.owner && !['closed', 'open'].includes(status))
      return NextResponse.json({error: 'You can only close or reopen your ticket.'}, {status: 403});
    data.status = status;
  }
  if (r.owner) {
    if (b.priority !== undefined) data.priority = oneOf(b.priority, TICKET_PRIORITIES, r.ticket.priority);
    if (b.assignedTo !== undefined) data.assignedTo = clean(b.assignedTo, 120);
    if (b.internalNote !== undefined) data.internalNote = clean(b.internalNote, 2000);
  }
  if (!Object.keys(data).length) return NextResponse.json({error: 'Nothing to update.'}, {status: 400});
  const ticket = await tickets().update({where: {id: r.ticket.id}, data});
  await logActivity(r.user!.email, 'support.ticket.update', `${r.ticket.id} ${JSON.stringify(data).slice(0, 200)}`);
  return NextResponse.json({ok: true, ticket: publicTicket(ticket, !!r.owner)});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
export const PATCH=jsonRoute(PATCHHandler);
