import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { requireStore, logActivity } from '@/lib/auth';
import { sharedRateLimited } from '@/lib/auth-guard';
import { readTextCapped } from '@/lib/capped-body';
import { isOwnerAdmin, assertStoreWritable } from '@/lib/tenant';
import {
  parseSegmentDef, evaluateSegment, segmentStats, normalizeTags, parseTags, SEGMENT_TEMPLATES,
} from '@/lib/customer-segments';
import { parseCustomerCsv, customersExportCsv, CUSTOMER_CSV_TEMPLATE, CUSTOMER_IMPORT_MAX_BYTES } from '@/lib/customer-csv';
import { loadCrmCustomers, toExportRow, logCustomerEvent, listAddresses, syncDefaultAddress, addressBookTx } from '@/lib/customer-crm';
import { csvDownloadResponse } from '@/lib/csv-export';
import {jsonRoute} from '@/lib/api-error';
import { maskedActorIdentity } from '@/lib/whatsapp-otp-shared'; // dec31-next118

// Customers CRM (FEATURE-PARITY §06): saved segments, tags, notes/timeline,
// CSV import/export, address book (seller side). Free on all plans — no plan
// condition anywhere here. Reads: any store member. Writes/export/import:
// owner/admin (same bar as existing customer create/edit/delete + export).
export const dynamic = 'force-dynamic';
const err = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s });

async function segmentRows(storeId: string) {
  const [segments, customers] = await Promise.all([
    prisma.customerSegment.findMany({ where: { storeId }, orderBy: { createdAt: 'asc' }, take: 1000 }),
    loadCrmCustomers(storeId),
  ]);
  return {
    customers,
    segments: segments.map((s) => {
      const parsed = parseSegmentDef(s.rules);
      const def = parsed.ok ? parsed.def : { match: 'all' as const, rules: [] };
      const members = customers.filter((c) => evaluateSegment(def, c));
      return { id: s.id, name: s.name, def, ...segmentStats(members),
        share: customers.length ? Math.round((members.length / customers.length) * 100) : 0 };
    }),
  };
}

async function GETHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return err('Not allowed', 403);
  const sid = ctx.store.id;
  const q = new URL(req.url).searchParams;

  if (q.get('template') === 'csv') return csvDownloadResponse(CUSTOMER_CSV_TEMPLATE, 'customers-template.csv');

  // Export: all / one saved segment / one tag / selected ids. Owner/admin.
  if (q.get('export') === 'csv') {
    if (!isOwnerAdmin(ctx.role)) return err('Owner/admin only.', 403);
    const { customers, segments } = await segmentRows(sid);
    let rows = customers; let label = 'all';
    const segmentId = q.get('segmentId'), tag = q.get('tag'), ids = q.get('ids');
    if (segmentId) {
      const seg = segments.find((s) => s.id === segmentId);
      if (!seg) return err('Segment not found.', 404);
      rows = customers.filter((c) => evaluateSegment(seg.def, c)); label = seg.name;
    } else if (tag) {
      rows = customers.filter((c) => c.tags.some((t) => t.toLowerCase() === tag.toLowerCase())); label = `tag-${tag}`;
    } else if (ids) {
      const wanted = new Set(ids.split(',').filter(Boolean).slice(0, 2000));
      rows = customers.filter((c) => wanted.has(c.id)); label = 'selected';
    }
    await logActivity(ctx.user.email, 'store.export', `${slug} customers-crm ${label} rows=${rows.length}`);
    return csvDownloadResponse(customersExportCsv(rows.map(toExportRow)), `${slug}-customers-${label}.csv`);
  }

  // One customer: timeline (events + orders + reviews merged), addresses, tags.
  const customerId = q.get('customerId');
  if (customerId) {
    const customer = await prisma.customer.findFirst({ where: { id: customerId, storeId: sid } });
    if (!customer) return err('Customer not found.', 404);
    const [events, orders, reviews, addresses] = await Promise.all([
      prisma.customerEvent.findMany({ where: { storeId: sid, customerId }, orderBy: { createdAt: 'desc' }, take: 100 }),
      prisma.order.findMany({ where: { storeId: sid, OR: [{ customerId }, { email: customer.email }] },
        select: { id: true, number: true, status: true, total: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 50 }),
      prisma.review.findMany({ where: { storeId: sid, authorEmail: customer.email },
        select: { id: true, rating: true, title: true, status: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 20 }),
      listAddresses(customer),
    ]);
    // Internal notes are owner/admin (the customers list strips note for
    // plain staff); this detail read leaked the pinned note AND every
    // timeline note body to any staff login.
    const admin = isOwnerAdmin(ctx.role);
    const timeline = [
      ...events.filter((e) => admin || e.type !== 'note')
        .map((e) => ({ id: e.id, kind: e.type, body: e.body, actor: maskedActorIdentity(e.actor), at: e.createdAt.toISOString() })),
      ...orders.map((o) => ({ id: `order-${o.id}`, kind: 'order', body: `Order ${o.number} · ${o.status} · ${o.total}`, actor: '', at: o.createdAt.toISOString() })),
      ...reviews.map((r) => ({ id: `review-${r.id}`, kind: 'review', body: `${r.rating}★ ${r.title || 'Review'} (${r.status})`, actor: '', at: r.createdAt.toISOString() })),
      { id: 'joined', kind: 'created', body: 'Customer added', actor: '', at: customer.createdAt.toISOString() },
    ].sort((a, b) => b.at.localeCompare(a.at));
    return NextResponse.json({ data: {
      tags: parseTags((customer as any).tags),
      note: admin ? ((customer as any).note ?? '') : '',
      addresses, timeline,
    } });
  }

  const { customers, segments } = await segmentRows(sid);
  const tagCounts = new Map<string, number>();
  for (const c of customers) for (const t of c.tags) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
  return NextResponse.json({ data: {
    segments, templates: SEGMENT_TEMPLATES,
    tags: [...tagCounts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count),
  } });
}

const Address = z.object({
  label: z.string().trim().max(40).optional().default('Home'),
  name: z.string().trim().max(120).optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
  line: z.string().trim().min(1, 'Address line is required.').max(500),
  city: z.string().trim().max(120).optional().default(''),
  country: z.string().trim().max(80).optional().default(''),
  isDefault: z.boolean().optional().default(false),
});
const Body = z.object({ action: z.string().max(40) }).passthrough();

async function POSTHandler(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await requireStore(slug);
  if (!ctx) return err('Not allowed', 403);
  if (!isOwnerAdmin(ctx.role)) return err('Owner/admin only.', 403);
  const writable = assertStoreWritable(ctx.store as any);
  if (!writable.ok) return err(writable.error, writable.status);
  const sid = ctx.store.id; const actor = ctx.user.email;
  // Hard body cap before parsing: the CSV import actions carry up to
  // CUSTOMER_IMPORT_MAX_BYTES of CSV inside JSON (escaping can roughly
  // double it), and req.json() would otherwise buffer unboundedly.
  const rawBody = await readTextCapped(req, CUSTOMER_IMPORT_MAX_BYTES * 2 + 65536).catch(() => null);
  if (rawBody === null) return err('Request is too large (CSV max 2 MB).', 413);
  let parsedBody: unknown = null;
  try { parsedBody = JSON.parse(rawBody); } catch { /* invalid -> 400 below */ }
  const p = Body.safeParse(parsedBody);
  if (!p.success) return err('Invalid request.');
  const d: any = p.data;

  const ownCustomer = async (id: unknown) =>
    typeof id === 'string' ? prisma.customer.findFirst({ where: { id, storeId: sid } }) : null;

  try {
    switch (d.action) {
      case 'segment-preview': {
        const parsed = parseSegmentDef(d.def ?? d);
        if (!parsed.ok) return err(parsed.error);
        const customers = await loadCrmCustomers(sid);
        const members = customers.filter((c) => evaluateSegment(parsed.def, c));
        return NextResponse.json({ ok: true, ...segmentStats(members),
          sample: members.slice(0, 5).map((m) => ({ id: m.id, name: m.name, email: m.email })) });
      }
      case 'segment-create': case 'segment-update': {
        const name = String(d.name || '').trim().slice(0, 80);
        if (!name) return err('Segment name is required.');
        const parsed = parseSegmentDef(d.def ?? d);
        if (!parsed.ok) return err(parsed.error);
        const rules = JSON.stringify(parsed.def);
        if (d.action === 'segment-create') {
          // Creation was uncapped (list reads cap at 1000, silent9):
          // rows could grow unbounded and segmentRows loads them all.
          const seg = await prisma.$transaction(async (tx: any) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'segment-cap:' + sid}))`;
            if (await tx.customerSegment.count({ where: { storeId: sid } }) >= 1000) return null;
            return tx.customerSegment.create({ data: { storeId: sid, name, rules } });
          });
          if (!seg) return err('Segment limit reached (1000). Delete one first.');
          await logActivity(actor, 'segment.create', `${slug} ${name}`);
          return NextResponse.json({ ok: true, data: { id: seg.id, name } });
        }
        const r = await prisma.customerSegment.updateMany({ where: { id: String(d.id || ''), storeId: sid }, data: { name, rules } });
        if (!r.count) return err('Segment not found.', 404);
        return NextResponse.json({ ok: true });
      }
      case 'segment-duplicate': {
        const src = await prisma.customerSegment.findFirst({ where: { id: String(d.id || ''), storeId: sid } });
        if (!src) return err('Segment not found.', 404);
        // Cap + name choice under the same lock, names resolved from one
        // bounded load: the old while-loop issued a query per existing
        // copy (unbounded) and parallel duplicates picked the same name.
        const seg = await prisma.$transaction(async (tx: any) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'segment-cap:' + sid}))`;
          const existing = await tx.customerSegment.findMany({ where: { storeId: sid }, select: { name: true }, take: 1000 });
          if (existing.length >= 1000) return null;
          const taken = new Set(existing.map((s: any) => s.name));
          let name = `${src.name} copy`.slice(0, 80), i = 2;
          while (taken.has(name)) name = `${src.name} copy ${i++}`.slice(0, 80);
          return tx.customerSegment.create({ data: { storeId: sid, name, rules: src.rules } });
        });
        if (!seg) return err('Segment limit reached (1000). Delete one first.');
        return NextResponse.json({ ok: true, data: { id: seg.id, name } });
      }
      case 'segment-delete': {
        const r = await prisma.customerSegment.deleteMany({ where: { id: String(d.id || ''), storeId: sid } });
        if (!r.count) return err('Segment not found.', 404);
        await logActivity(actor, 'segment.delete', `${slug} ${d.id}`);
        return NextResponse.json({ ok: true });
      }
      case 'tags-set': {
        const customer = await ownCustomer(d.customerId);
        if (!customer) return err('Customer not found.', 404);
        const tags = normalizeTags(d.tags);
        await prisma.customer.update({ where: { id: customer.id }, data: { tags: JSON.stringify(tags) } as any });
        await logCustomerEvent(sid, customer.id, 'tag', tags.length ? `Tags: ${tags.join(', ')}` : 'Tags cleared', actor);
        return NextResponse.json({ ok: true, tags });
      }
      case 'bulk-tag': {
        const ids = Array.isArray(d.ids) ? d.ids.filter((x: any) => typeof x === 'string').slice(0, 500) : [];
        const tags = normalizeTags(d.tags);
        if (!ids.length || !tags.length) return err('Select customers and enter at least one tag.');
        const mode = ['add', 'remove', 'replace'].includes(d.mode) ? d.mode : 'add';
        // Read-modify-write under a per-store lock: parallel bulk-tag
        // runs (or a tags-set) erased each other's tag changes.
        const rows = await prisma.$transaction(async (tx: any) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'crm-bulk-tag:' + sid}))`;
          const fresh = await tx.customer.findMany({ where: { storeId: sid, id: { in: ids } } });
          for (const c of fresh) {
            const cur = parseTags((c as any).tags);
            const next = mode === 'replace' ? tags
              : mode === 'remove' ? cur.filter((t) => !tags.some((x) => x.toLowerCase() === t.toLowerCase()))
              : normalizeTags([...cur, ...tags]);
            await tx.customer.update({ where: { id: c.id }, data: { tags: JSON.stringify(next) } as any });
          }
          return fresh;
        });
        for (const c of rows)
          await logCustomerEvent(sid, c.id, 'tag', `Bulk ${mode}: ${tags.join(', ')}`, actor);
        await logActivity(actor, 'customers.bulk-tag', `${slug} ${mode} ${tags.join(',')} n=${rows.length}`);
        return NextResponse.json({ ok: true, updated: rows.length });
      }
      case 'bulk-status': {
        const ids = Array.isArray(d.ids) ? d.ids.filter((x: any) => typeof x === 'string').slice(0, 500) : [];
        const status = d.status === 'blocked' ? 'blocked' : d.status === 'active' ? 'active' : '';
        if (!ids.length || !status) return err('Select customers and choose block or unblock.');
        const rows = await prisma.customer.findMany({ where: { storeId: sid, id: { in: ids } },
          select: { id: true, status: true } });
        const changing = rows.filter((c: any) => c.status !== status);
        await prisma.$transaction(changing.map((c: any) => prisma.customer.update({
          where: { id: c.id },
          data: { status, ...(status === 'blocked' ? { tokenVersion: { increment: 1 } } : {}) } as any })));
        for (const c of changing)
          await logCustomerEvent(sid, c.id, 'status',
            status === 'blocked' ? 'Blocked (sessions revoked)' : 'Unblocked', actor);
        await logActivity(actor, 'customers.bulk-status', `${slug} ${status} n=${changing.length}`);
        return NextResponse.json({ ok: true, updated: changing.length });
      }
      case 'note-set': { // pinned note on the profile
        const customer = await ownCustomer(d.customerId);
        if (!customer) return err('Customer not found.', 404);
        const note = String(d.note || '').slice(0, 2000);
        await prisma.customer.update({ where: { id: customer.id }, data: { note } as any });
        return NextResponse.json({ ok: true, note });
      }
      case 'note-add': { // dated timeline note
        const customer = await ownCustomer(d.customerId);
        if (!customer) return err('Customer not found.', 404);
        const body = String(d.body || '').trim().slice(0, 2000);
        if (!body) return err('Write a note first.');
        const ev = await prisma.customerEvent.create({ data: { storeId: sid, customerId: customer.id, type: 'note', body, actor: maskedActorIdentity(actor) } });
        return NextResponse.json({ ok: true, data: { id: ev.id, kind: 'note', body, actor: maskedActorIdentity(actor), at: ev.createdAt.toISOString() } });
      }
      case 'note-delete': {
        const r = await prisma.customerEvent.deleteMany({
          where: { id: String(d.id || ''), storeId: sid, type: 'note' } });
        if (!r.count) return err('Note not found.', 404);
        return NextResponse.json({ ok: true });
      }
      case 'address-add': case 'address-update': {
        const customer = await ownCustomer(d.customerId);
        if (!customer) return err('Customer not found.', 404);
        const a = Address.safeParse(d.address ?? d);
        if (!a.success) return err(a.error.issues[0]?.message || 'Check the address.');
        // Same per-customer lock as the shopper account page: CRM and
        // shopper writes raced each other past the cap / two defaults.
        const outcome: any = await addressBookTx(customer.id, async (tx: any) => {
          const count = await tx.customerAddress.count({ where: { customerId: customer.id } });
          if (d.action === 'address-add' && count >= 20) return { error: 'Maximum 20 addresses per customer.', status: 400 };
          const data = { ...a.data, isDefault: a.data.isDefault || count === 0 };
          let row;
          if (d.action === 'address-add') {
            row = await tx.customerAddress.create({ data: { customerId: customer.id, ...data } });
          } else {
            const existing = await tx.customerAddress.findFirst({ where: { id: String(d.addressId || ''), customerId: customer.id } });
            if (!existing) return { error: 'Address not found.', status: 404 };
            row = await tx.customerAddress.update({ where: { id: existing.id }, data });
          }
          if (data.isDefault)
            await tx.customerAddress.updateMany({ where: { customerId: customer.id, NOT: { id: row.id } }, data: { isDefault: false } });
          await syncDefaultAddress(customer.id, tx);
          return { row };
        });
        if (outcome.error) return err(outcome.error, outcome.status);
        await logCustomerEvent(sid, customer.id, 'address', `Address ${d.action === 'address-add' ? 'added' : 'updated'}: ${outcome.row.label}, ${outcome.row.city}`, actor);
        return NextResponse.json({ ok: true, data: outcome.row, addresses: await listAddresses(customer) });
      }
      case 'address-delete': case 'address-default': {
        const customer = await ownCustomer(d.customerId);
        if (!customer) return err('Customer not found.', 404);
        const outcome: any = await addressBookTx(customer.id, async (tx: any) => {
          const existing = await tx.customerAddress.findFirst({ where: { id: String(d.addressId || ''), customerId: customer.id } });
          if (!existing) return { error: 'Address not found.', status: 404 };
          if (d.action === 'address-delete') {
            await tx.customerAddress.delete({ where: { id: existing.id } });
            const next = await tx.customerAddress.findFirst({ where: { customerId: customer.id }, orderBy: { createdAt: 'asc' } });
            if (next && existing.isDefault)
              await tx.customerAddress.update({ where: { id: next.id }, data: { isDefault: true } });
          } else {
            await tx.customerAddress.updateMany({ where: { customerId: customer.id }, data: { isDefault: false } });
            await tx.customerAddress.update({ where: { id: existing.id }, data: { isDefault: true } });
          }
          await syncDefaultAddress(customer.id, tx);
          return { ok: true };
        });
        if (outcome.error) return err(outcome.error, outcome.status);
        return NextResponse.json({ ok: true, addresses: await listAddresses(customer) });
      }
      case 'import-preview': {
        if (typeof d.csv !== 'string') return err('Invalid import request.');
        if (d.duplicatePolicy !== undefined && !['update', 'skip'].includes(d.duplicatePolicy))
          return err('Invalid import request.');
        if (await sharedRateLimited(null, 'import-customers', sid, 20, 3600_000))
          return err('Too many imports. Try later.', 429);
        const parsed = parseCustomerCsv(d.csv);
        if (!parsed.ok) return err(parsed.error);
        // Case-insensitive duplicate detection: a mixed-case stored email
        // is the same customer, preview must say update/skip, not create.
        const existing: { email: string }[] = [];
        const emails = parsed.rows.map((r) => r.email);
        for (let i = 0; i < emails.length; i += 100) {
          const chunk = emails.slice(i, i + 100);
          existing.push(...await prisma.customer.findMany({
            where: { storeId: sid, OR: chunk.map((e) => ({ email: { equals: e, mode: 'insensitive' as const } })) },
            select: { email: true },
          }).catch(() => prisma.customer.findMany({
            where: { storeId: sid, email: { in: chunk } }, select: { email: true },
          })));
        }
        const have = new Set(existing.map((c) => c.email.toLowerCase()));
        const skip = d.duplicatePolicy === 'skip';
        return NextResponse.json({ ok: true, preview: true, source: parsed.source,
          totalRows: parsed.totalRows, customers: parsed.rows.length,
          wouldCreate: parsed.rows.filter((r) => !have.has(r.email)).length,
          wouldUpdate: skip ? 0 : parsed.rows.filter((r) => have.has(r.email)).length,
          wouldSkip: skip ? parsed.rows.filter((r) => have.has(r.email)).length : 0,
          duplicates: parsed.duplicates,
          sample: parsed.rows.slice(0, 5).map((r) => ({ name: r.name, email: r.email, exists: have.has(r.email) })),
          errors: parsed.errors.slice(0, 50), warnings: parsed.warnings });
      }
      case 'import': {
        if (typeof d.csv !== 'string') return err('Invalid import request.');
        if (d.duplicatePolicy !== undefined && !['update', 'skip'].includes(d.duplicatePolicy))
          return err('Invalid import request.');
        if (await sharedRateLimited(null, 'import-customers', sid, 20, 3600_000))
          return err('Too many imports. Try later.', 429);
        const parsed = parseCustomerCsv(d.csv);
        if (!parsed.ok) return err(parsed.error);
        let created = 0, updated = 0, skipped = 0;
        for (const row of parsed.rows) {
          // Customer write + its timeline event commit together per row;
          // email match is case-insensitive so a mixed-case existing
          // customer is updated by id, never duplicated by upsert.
          const outcome = await prisma.$transaction(async (tx: any) => {
            if (String(process.env.DATABASE_URL || '').startsWith('postgres'))
              await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'import-customers:' + sid}))`;
            const existing = await tx.customer.findFirst({
              where: { storeId: sid, email: { equals: row.email, mode: 'insensitive' } },
            }).catch(() => tx.customer.findUnique({
              where: { storeId_email: { storeId: sid, email: row.email } },
            }));
            if (existing && d.duplicatePolicy === 'skip') return 'skip' as const;
            // Import never blanks existing data with empty cells, and tags
            // merge. A parser-fallback name (email prefix) never overwrites
            // a real existing name either.
            const data: any = {
              ...(row.name && !(existing && row.name === row.email.split('@')[0]) ? { name: row.name } : {}),
              ...(row.phone ? { phone: row.phone } : {}),
              ...(row.address ? { address: row.address } : {}),
              ...(row.city ? { city: row.city } : {}),
              ...(row.note ? { note: row.note } : {}),
              tags: JSON.stringify(normalizeTags([...parseTags((existing as any)?.tags), ...row.tags])),
            };
            const saved = existing
              ? await tx.customer.update({ where: { id: existing.id }, data })
              : await tx.customer.create({ data: { storeId: sid, email: row.email, name: row.name, ...data } });
            await tx.customerEvent.create({
              data: { storeId: sid, customerId: saved.id, type: 'import',
                body: existing ? 'Updated by CSV import' : 'Created by CSV import', actor: maskedActorIdentity(actor) },
            });
            return existing ? 'updated' as const : 'created' as const;
          }, { timeout: 30000, maxWait: 10000 });
          if (outcome === 'created') created++;
          else if (outcome === 'updated') updated++;
          else skipped++;
        }
        await logActivity(actor, 'customers.import', `${slug} created=${created} updated=${updated} errors=${parsed.errors.length}`);
        return NextResponse.json({ ok: true, source: parsed.source, created, updated, skipped, duplicates: parsed.duplicates, errors: parsed.errors.slice(0, 50), warnings: parsed.warnings });
      }
      default:
        return err('Unknown action.', 404);
    }
  } catch (e: any) {
    if (e?.code === 'P2002') return err('A segment with that name already exists.');
    return err('Could not save. Please try again.');
  }
}
// Unhandled throws return JSON {error} 500, never an HTML error page.
export const GET=jsonRoute(GETHandler);
export const POST=jsonRoute(POSTHandler);
