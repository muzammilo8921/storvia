import {NextResponse} from 'next/server';
import {requireOwner} from '@/lib/auth';
import {clean, ensureSupportTables, oneOf, TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES, ticketStats, tickets} from '@/lib/support-tickets';
import {jsonRoute} from '@/lib/api-error';

export const dynamic = 'force-dynamic';

// GET /api/owner/support?q=&status=&priority=&category=&page=  (owner only)
async function GETHandler(req: Request) {
  const owner = await requireOwner();
  if (!owner) return NextResponse.json({error: 'Owner only.'}, {status: 403});
  await ensureSupportTables();
  const sp = new URL(req.url).searchParams;
  const q = clean(sp.get('q'), 120);
  const where: Record<string, unknown> = {};
  if (sp.get('status')) where.status = oneOf(sp.get('status'), TICKET_STATUSES, 'open');
  if (sp.get('priority')) where.priority = oneOf(sp.get('priority'), TICKET_PRIORITIES, 'normal');
  if (sp.get('category')) where.category = oneOf(sp.get('category'), TICKET_CATEGORIES, 'other');
  if (q) where.OR = [
    {subject: {contains: q}}, {userEmail: {contains: q}},
    {userName: {contains: q}}, {storeSlug: {contains: q}}, {id: {contains: q}},
  ];
  const page = Math.min(2000, Math.max(1, parseInt(sp.get('page') || '1', 10) || 1)), pageSize = 50; // bounded OFFSET
  const [rows, total, stats] = await Promise.all([
    tickets().findMany({
      where, orderBy: [{status: 'asc'}, {lastReplyAt: 'desc'}],
      skip: (page - 1) * pageSize, take: pageSize,
      include: {_count: {select: {messages: true}}},
    }),
    tickets().count({where}),
    ticketStats(),
  ]);
  return NextResponse.json({tickets: rows, total, page, pages: Math.max(1, Math.ceil(total / pageSize)), stats});
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
