import {NextResponse} from 'next/server';
import {readJsonCapped} from '@/lib/capped-body';
import {prisma} from '@/lib/prisma';
import {getUser, logActivity} from '@/lib/auth';
import {sharedRateLimited} from '@/lib/auth-guard';
import {clean, ensureSupportTables, oneOf, publicTicket, TICKET_CATEGORIES, TICKET_PRIORITIES, ticketMessages, tickets} from '@/lib/support-tickets';
import {jsonRoute} from '@/lib/api-error';import {clientIp} from '@/lib/rate-limit';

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
    const ticket=await tickets().create({data:{userId:null,userEmail:email,userName:clean(b0.name,80),storeId:null,storeSlug:clean(b0.storeSlug,80).toLowerCase(),subject,category:oneOf(b0.category,TICKET_CATEGORIES,'other'),priority:'normal'}});
    await ticketMessages().create({data:{ticketId:ticket.id,authorId:'',authorEmail:email,authorRole:'GUEST',body}});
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
