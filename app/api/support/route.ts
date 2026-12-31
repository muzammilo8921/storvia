import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';
import {getUser, logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {clean, createTicketWithMessage, ensureSupportTables, oneOf, publicTicket, TICKET_CATEGORIES, TICKET_PRIORITIES, tickets} from '@/lib/support-tickets';
import {jsonRoute} from '@/lib/api-error';import {clientIp} from '@/lib/rate-limit';
import {liveStaffRole} from '@/lib/staff-roles';
import {maskPhone} from '@/lib/whatsapp-otp-shared'; // dec31-next117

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
  const b0 = (await readJsonCapped(req,65536)) ?? {}; // capped once: clone().json() buffered unbounded before guest rate limit
  if (!user) {
    const email = clean(b0.email, 200).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({error:'Add a valid email.'},{status:400});
    if (b0.website) return NextResponse.json({ok:true},{status:201});
    // Durable layered caps: IP+email alone let rotating emails flood
    // guest tickets (and impersonate inboxes) from one source.
    const {sharedRateLimited}=await import('@/lib/auth-guard');
    if (await sharedRateLimited(null,'support-guest-ip',clientIp(req.headers),20,3600_000)
      || await sharedRateLimited(null,'support-guest-email',email,5,3600_000))
      return NextResponse.json({error:'Too many tickets this hour. Please wait.'},{status:429});
    const subject=clean(b0.subject,160), body=clean(b0.body,5000);
    if (subject.length<3||body.length<5) return NextResponse.json({error:'Add a subject and describe the issue.'},{status:400});
    await ensureSupportTables();
    const ticket=await createTicketWithMessage(
      // dec30-next85: guest-claimed storeSlug is unverified affiliation —
      // never stored as the ticket's store (guest can state it in body).
      {userId:null,userEmail:email,userName:clean(b0.name,80),storeId:null,storeSlug:'',subject,category:oneOf(b0.category,TICKET_CATEGORIES,'other'),priority:'normal'},
      (t:any)=>({ticketId:t.id,authorId:'',authorEmail:email,authorRole:'GUEST',body}));
    return NextResponse.json({ok:true,ticket:{id:ticket.id,subject:ticket.subject,status:ticket.status}},{status:201});
  }
  if (await sharedRateLimited(null, 'support-create', user.id, 10, 3600_000))
    return NextResponse.json({error: 'Too many tickets this hour. Please wait.'}, {status: 429});
  const b = b0;
  const subject = clean(b.subject, 160), body = clean(b.body, 5000);
  if (subject.length < 3 || body.length < 5)
    return NextResponse.json({error: 'Add a subject and describe the issue.'}, {status: 400});
  await ensureSupportTables();
  // Only attach a store the user actually owns / staffs.
  // dec29-next73: status:'active' alone attached tickets for
  // suspendedAt/corrupt-role staff rows requireStore denies (next72) —
  // the owner saw the ticket as coming from their store's staff.
  let storeId: string | null = null, storeSlug = '';
  const slug = clean(b.storeSlug, 80).toLowerCase();
  if (slug) {
    const store = await prisma.store.findFirst({
      where: {slug},
      select: {id: true, slug: true, ownerId: true,
        staff: {where: {email: (user as any).emailVerifiedAt ? user.email : '\u0000unverified'}, // next115: verified-email invites only
          select: {role: true, status: true, suspendedAt: true, inviteExpiresAt: true}, take: 1}},
    });
    if (store && (store.ownerId === user.id
      || liveStaffRole((store as any).staff?.[0], {activeOnly: true}))) {
      storeId = store.id; storeSlug = store.slug;
    }
  }
  // dec31-next117: ticket identity is the VERIFIED email only. The
  // unverified given email claimed at WhatsApp signup made tickets
  // look like they came from the victim; the reserved phone-only
  // address embeds the full phone shown in owner support. Masked
  // phone identifies the account without either leak.
  const ticketEmail = (user as any).emailVerifiedAt ? user.email
    : ((user as any).phone ? maskPhone((user as any).phone) : '');
  const ticket = await createTicketWithMessage({
      userId: user.id, userEmail: ticketEmail, userName: (user as any).name || '',
      storeId, storeSlug, subject,
      category: oneOf(b.category, TICKET_CATEGORIES, 'other'),
      priority: oneOf(b.priority, TICKET_PRIORITIES, 'normal'),
    },
    (t: any) => ({ticketId: t.id, authorId: user.id, authorEmail: ticketEmail, authorRole: (user as any).role || 'USER', body}));
  await logActivity(user.email, 'support.ticket.create', `${ticket.id} ${subject}`);
  return NextResponse.json({ok: true, ticket: publicTicket(ticket, false)}, {status: 201});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
