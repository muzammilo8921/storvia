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

/**
 * May `actor` manage a staff row whose current role is `targetRole`,
 * optionally changing it to `nextRole`? Owner manages everyone; admin
 * manages plain staff only and can never create/promote an admin (that
 * would let an admin mint peers the owner never approved); staff manage
 * nobody. Self-management is blocked by callers (actor email check).
 */
export function canManageStaff(actor: unknown, targetRole: unknown, nextRole?: unknown): boolean {
  const a = normalizeRole(actor);
  if (a === 'owner') return true;
  if (a !== 'admin') return false;
  if (normalizeRole(targetRole) !== 'staff') return false;
  return nextRole === undefined || normalizeRole(nextRole) === 'staff';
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
