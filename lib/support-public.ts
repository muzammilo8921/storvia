/** Support-ticket response DTOs (dec31-next120, Sebastián role).
 *
 * The customer thread endpoint returned raw SupportMessage rows: an
 * owner reply carried authorEmail = the platform owner's personal
 * login email (the OTP/reset target) plus authorId, even though the
 * UI only ever shows "Storvia support" for OWNER messages. Any
 * signed-in user who opened a ticket and got a reply could read the
 * owner's email from the API JSON. publicTicket likewise stripped
 * only internalNote, so assignedTo (owner-set free text, often a
 * name/email), userId/storeId and any future column rode along.
 *
 * Customer views are now allowlists (future columns fail closed);
 * the owner viewer keeps the full row (owner panel needs
 * assignedTo/internalNote/customer email). Pure, no imports, so the
 * probe exercises the exact shipped logic. */

const TICKET_FIELDS = [
  'id', 'userEmail', 'userName', 'storeSlug', 'subject', 'category',
  'priority', 'status', 'lastReplyAt', 'createdAt', 'updatedAt', '_count',
] as const;

export function publicTicket(t: any, viewerIsOwner: boolean) {
  if (!t || typeof t !== 'object') return t ?? null;
  if (viewerIsOwner) return t;
  const out: Record<string, unknown> = {};
  for (const k of TICKET_FIELDS) if (k in t) out[k] = t[k];
  return out;
}

/** ownerEmail: configured platform-owner address ('' when unset) —
 *  legacy rows written before authorRole='OWNER' still blank it. */
export function publicMessage(m: any, viewerIsOwner: boolean, ownerEmail = '') {
  if (!m || typeof m !== 'object') return m ?? null;
  if (viewerIsOwner) return m;
  const email = typeof m.authorEmail === 'string' ? m.authorEmail : '';
  const isOwnerMsg = m.authorRole === 'OWNER'
    || (!!ownerEmail && email.toLowerCase() === ownerEmail.toLowerCase());
  return {
    id: m.id, ticketId: m.ticketId,
    authorRole: m.authorRole,
    // Own/guest label stays (UI shows it); owner identity never ships.
    authorEmail: isOwnerMsg ? '' : email,
    body: m.body, internal: !!m.internal, createdAt: m.createdAt,
  };
}
