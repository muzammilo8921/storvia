import {parseStrictDate} from './validation';
// Staff hierarchy: owner > admin > staff (FEATURE-PARITY #16, Phase 0/2).
// Pure helpers so routes, UI and tests share one rule set. No plan gates:
// every role/invite feature is free on all plans.
export type StoreRole = 'owner' | 'admin' | 'staff';
export const ROLE_RANK: Record<StoreRole, number> = { owner: 3, admin: 2, staff: 1 };
export const INVITE_TTL_DAYS = 2; // 48 hours: stale invites are an ex-staff risk

export function normalizeRole(role: unknown): StoreRole {
  return role === 'owner' || role === 'admin' ? role : 'staff';
}
export const isOwnerAdminRole = (role: unknown) => ROLE_RANK[normalizeRole(role)] >= 2;

/** dec29-next72: exact staff-row role, or null. Writers only ever store
 *  'admin'/'staff' (zod enum + PATCH allowlist), so any other spelling
 *  ('revoked', 'owner', ' ADMIN ', unknown legacy values) is corrupt —
 *  normalizeRole read it as plain staff (dashboard access) and a staff
 *  row carrying 'owner' as the store owner. Authorization must use
 *  this and deny on null; ownership comes from Store.ownerId alone. */
export function parseStaffRole(role: unknown): 'admin' | 'staff' | null {
  return role === 'admin' || role === 'staff' ? role : null;
}

/**
 * May `actor` manage a staff row whose current role is `targetRole`,
 * optionally changing it to `nextRole`? Owner manages everyone; admin
 * manages plain staff only and can never create/promote an admin (that
 * would let an admin mint peers the owner never approved); staff manage
 * nobody. Self-management is blocked by callers (actor email check).
 */
export function canManageStaff(actor: unknown, targetRole: unknown, nextRole?: unknown): boolean {
  // dec29-next72 strict: unknown spellings are not plain staff. An
  // admin managing a corrupt/'OWNER' target row (or setting an
  // unknown next role) was authorized by the normalize-to-staff
  // default. Owner may still repair a corrupt row, but only into a
  // real staff role.
  if (nextRole !== undefined && !parseStaffRole(nextRole)) return false;
  if (actor === 'owner') return true;
  if (actor !== 'admin') return false;
  if (parseStaffRole(targetRole) !== 'staff') return false;
  return nextRole === undefined || parseStaffRole(nextRole) === 'staff';
}

export const inviteExpiry = (from: Date = new Date()) =>
  new Date(from.getTime() + INVITE_TTL_DAYS * 24 * 3600_000);

/** Only a still-pending invite can expire; active/suspended rows never do.
 *  Legacy invited rows (no expiry recorded) are grandfathered, not locked out. */
export function isInviteExpired(
  row: { status?: string | null; inviteExpiresAt?: Date | string | null },
  now: Date = new Date(),
): boolean {
  // next52 fail-closed: status " INVITED " dodged the exact match and a
  // corrupt/wrong-type expiry parsed NaN, so the invite never expired.
  // Present-but-unparseable expiry = expired; absent stays grandfathered.
  if (String(row.status || '').trim().toLowerCase() !== 'invited' || !row.inviteExpiresAt) return false;
  const at = parseStrictDate(row.inviteExpiresAt);
  return !at || at.getTime() <= now.getTime();
}

/** dec29-next73: exact live-staff predicate for sibling identity reads
 *  (my-stores list, GET /api/stores, support store attach). next72 made
 *  requireStore deny suspendedAt/corrupt-role rows, but those reads
 *  still keyed on status alone — a suspendedAt+active row listed the
 *  store with counts/revenue, a staff row carrying role 'owner'
 *  surfaced as owner, and a support ticket attached to a store the
 *  staffer no longer staffs. Returns the exact role, or null. */
export function liveStaffRole(
  row: { role?: unknown; status?: string | null; suspendedAt?: unknown;
    inviteExpiresAt?: Date | string | null } | null | undefined,
  opts?: { activeOnly?: boolean },
): 'admin' | 'staff' | null {
  if (!row) return null;
  if (opts?.activeOnly ? row.status !== 'active'
    : row.status !== 'invited' && row.status !== 'active') return null;
  if (row.suspendedAt) return null;
  if (isInviteExpired(row)) return null;
  return parseStaffRole(row.role);
}
