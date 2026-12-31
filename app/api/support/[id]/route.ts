import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {getUser, isOwnerUser, logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {clean, ensureSupportTables, oneOf, publicMessage, publicTicket, TICKET_PRIORITIES, TICKET_STATUSES, ticketMessages, tickets} from '@/lib/support-tickets';
import {ownerEmail} from '@/lib/owner-role'; // dec31-next120: blank owner identity in customer DTO
import {jsonRoute} from '@/lib/api-error';
import {maskPhone} from '@/lib/whatsapp-otp-shared'; // dec31-next117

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
  // dec31-next120: raw rows leaked the owner's login email/authorId
  // to the ticket customer (UI shows only "Storvia support").
  return NextResponse.json({ticket: publicTicket(r.ticket, !!r.owner),
    messages: messages.map((m: any) => publicMessage(m, !!r.owner, ownerEmail())),
    isOwner: !!r.owner});
}

// POST /api/support/:id {body, internal?} — reply; customer reply reopens, owner reply -> pending
async function POSTHandler(req: Request, {params}: {params: Promise<{id: string}>}) {
  const r = await load((await params).id);
  if (r.error) return r.error;
  if (await sharedRateLimited(null, 'support-reply', r.user!.id, 60, 3600_000))
    return NextResponse.json({error: 'Too many replies. Please wait.'}, {status: 429});
  const b = (await readJsonCapped(req,65536)) ?? {};
  const body = clean(b.body, 5000);
  if (body.length < 1) return NextResponse.json({error: 'Write a reply first.'}, {status: 400});
  const internal = !!r.owner && b.internal === true;
  const message = await ticketMessages().create({
    data: {
      // dec31-next117: verified-email identity only (see support POST)
      ticketId: r.ticket.id, authorId: r.user!.id,
      authorEmail: (r.user as any).emailVerifiedAt ? r.user!.email
        : ((r.user as any).phone ? maskPhone((r.user as any).phone) : ''),
      authorRole: r.owner ? 'OWNER' : ((r.user as any).role || 'USER'), body, internal,
    },
  });
  const status = internal ? r.ticket.status
    : r.owner ? (r.ticket.status === 'closed' ? 'closed' : 'pending') : 'open';
  // CAS on the status read at load: an owner close (or customer
  // reopen) landing while this reply was composed must not be
  // overwritten by the stale transition. On a pin miss the message
  // still lands and lastReplyAt moves; status stays the fresh one.
  const claimed = await tickets().updateMany({
    where: {id: r.ticket.id, status: r.ticket.status},
    data: {status, lastReplyAt: new Date()},
  });
  const ticket = claimed.count
    ? {...r.ticket, status}
    : await tickets().update({
        where: {id: r.ticket.id}, data: {lastReplyAt: new Date()},
      });
  await logActivity(r.user!.email, internal ? 'support.ticket.note' : 'support.ticket.reply', r.ticket.id);
  return NextResponse.json({ok: true,
    message: publicMessage(message, !!r.owner, ownerEmail()),
    ticket: publicTicket(ticket, !!r.owner)});
}

// PATCH /api/support/:id — owner: status/priority/assignedTo/internalNote; customer: close/reopen own
async function PATCHHandler(req: Request, {params}: {params: Promise<{id: string}>}) {
  const r = await load((await params).id);
  if (r.error) return r.error;
  if (await sharedRateLimited(null, 'support-patch', r.user!.id, 60, 3600_000))
    return NextResponse.json({error: 'Too many updates. Please wait.'}, {status: 429});
  const b = (await readJsonCapped(req,65536)) ?? {};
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
  // CAS on updatedAt: parallel owner/customer edits must not
  // lost-update each other (e.g. close overwritten by a stale
  // internal-note save carrying the old status).
  const claimed = await tickets().updateMany({
    where: {id: r.ticket.id, updatedAt: r.ticket.updatedAt}, data,
  });
  if (!claimed.count)
    return NextResponse.json({error: 'Ticket changed just now. Reload and try again.'}, {status: 409});
  const ticket = {...r.ticket, ...data};
  // Field names only: the old log embedded the data JSON, copying
  // the owner's internalNote into the activity log (and its CSV
  // export) — a second, wider-visible home for internal text.
  await logActivity(r.user!.email, 'support.ticket.update',
    `${r.ticket.id} fields=${Object.keys(data).join(',')}`);
  return NextResponse.json({ok: true, ticket: publicTicket(ticket, !!r.owner)});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
export const PATCH=jsonRoute(PATCHHandler);
