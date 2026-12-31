import {prisma} from './prisma';
import {withSchemaLock} from './schema-lock';
import {stripDisplaySpoofChars} from './sanitize';

/** Owner support tickets: real DB rows (SupportTicket/SupportMessage).
 * Tables are created idempotently so the feature works even before the
 * next `prisma db push`; the Prisma models in schema.prisma match this DDL. */
export const TICKET_STATUSES = ['open', 'pending', 'resolved', 'closed'] as const;
export const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const TICKET_CATEGORIES = ['billing', 'store', 'orders', 'themes', 'apps', 'account', 'other'] as const;
export type TicketStatus = typeof TICKET_STATUSES[number];

let ready: Promise<void> | null = null;
export function ensureSupportTables(): Promise<void> {
  if (!ready) ready = withSchemaLock(async(tx:any)=>{
    await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "SupportTicket" (
      "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT, "userEmail" TEXT NOT NULL,
      "userName" TEXT NOT NULL DEFAULT '', "storeId" TEXT, "storeSlug" TEXT NOT NULL DEFAULT '',
      "subject" TEXT NOT NULL, "category" TEXT NOT NULL DEFAULT 'other',
      "priority" TEXT NOT NULL DEFAULT 'normal', "status" TEXT NOT NULL DEFAULT 'open',
      "assignedTo" TEXT NOT NULL DEFAULT '', "internalNote" TEXT NOT NULL DEFAULT '',
      "lastReplyAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL)`);
    // Guarded DO block, not .catch: a failed statement aborts the
    // schema-lock transaction in Postgres, catch or not.
    await tx.$executeRawUnsafe(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.columns
        WHERE table_name='SupportTicket' AND column_name='userId') THEN
        ALTER TABLE "SupportTicket" ALTER COLUMN "userId" DROP NOT NULL;
      END IF; END $$`);
    await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "SupportMessage" (
      "id" TEXT NOT NULL PRIMARY KEY, "ticketId" TEXT NOT NULL REFERENCES "SupportTicket"("id") ON DELETE CASCADE,
      "authorId" TEXT NOT NULL DEFAULT '', "authorEmail" TEXT NOT NULL DEFAULT '',
      "authorRole" TEXT NOT NULL DEFAULT 'USER', "body" TEXT NOT NULL,
      "internal" BOOLEAN NOT NULL DEFAULT false,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    await tx.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "SupportTicket_status_priority_lastReplyAt_idx" ON "SupportTicket"("status","priority","lastReplyAt")`);
    await tx.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "SupportMessage_ticketId_createdAt_idx" ON "SupportMessage"("ticketId","createdAt")`);
  }).catch(e => { ready = null; throw e; });
  return ready;
}

// Delegate exists after `prisma generate` (run by the build script).
export const tickets = () => (prisma as any).supportTicket;
export const ticketMessages = () => (prisma as any).supportMessage;
/** Ticket + first message in ONE transaction: separate creates left a
 *  body-less ticket (owner sees an empty thread) when the message write
 *  failed, and the caller's retry duplicated the ticket (next36). */
export async function createTicketWithMessage(ticketData:any,messageData:(ticket:any)=>any){
  return prisma.$transaction(async(tx:any)=>{
    const ticket=await tx.supportTicket.create({data:ticketData});
    await tx.supportMessage.create({data:messageData(ticket)});
    return ticket;
  });
}

// dec30-next85: string-only — String({})="[object Object]" passed the
// subject/body length gates and stored as a real ticket; bidi/control
// chars are stripped so a guest subject cannot spoof owner display.
export const clean = (v: unknown, max: number) =>
  typeof v === 'string' ? stripDisplaySpoofChars(v).trim().slice(0, max) : '';
export const oneOf = <T extends readonly string[]>(v: unknown, list: T, fallback: T[number]): T[number] =>
  (list as readonly string[]).includes(String(v)) ? String(v) as T[number] : fallback;

export async function ticketStats() {
  await ensureSupportTables();
  const rows = await tickets().groupBy({by: ['status'], _count: {_all: true}});
  const by: Record<string, number> = {open: 0, pending: 0, resolved: 0, closed: 0};
  for (const r of rows) by[r.status] = r._count._all;
  const urgent = await tickets().count({where: {priority: 'urgent', status: {in: ['open', 'pending']}}});
  return {...by, urgent, total: Object.values(by).reduce((a, b) => a + b, 0)};
}

// dec31-next120: allowlist DTOs live in lib/support-public (pure);
// re-exported so existing route imports keep working.
export {publicTicket, publicMessage} from './support-public';
