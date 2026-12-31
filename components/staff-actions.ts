// dec31-next141 adaa: Staff row Edit must match the API. PATCH allows
// only role/status, and the Crud edit form carries no status (suspend/
// resend/remove live in StaffGuardrails), so the only real Crud edit
// is a role CHANGE the actor may make: owner promoting/demoting (or
// repairing a corrupt role into staff/admin), never the actor's own
// row (403 self guard). An admin can only re-save staff->staff (a
// no-op) and is 403'd on admin/corrupt rows, so admins get no Edit
// button at all — the note says who can. Display-only: API rules,
// stored values and guardrail actions are unchanged.
import { canManageStaff, isInviteExpired, parseStaffRole } from '@/lib/staff-roles';

// dec31-next144 adaa: the Staff list pill humanised the stored role
// verbatim — a corrupt row carrying 'owner' read "Owner", ' ADMIN '
// read "Admin", 'superuser' read "Superuser" — while parseStaffRole
// (next72) grants those rows nothing. Same for status: ' ACTIVE',
// an invited row past its 48h expiry, and active+suspendedAt all
// read "Active/Invited" (guardrails even said "has access") while
// requireStore denies every one. One classifier, shared by the
// Crud pills, the guardrails line and the header counts, naming
// only what auth actually grants. Display-only.
export type StaffRowState = 'active' | 'invited' | 'suspended' | 'expired' | 'unknown';
export function staffRowState(row: {
  status?: unknown; suspendedAt?: unknown; inviteExpiresAt?: unknown;
} | null | undefined): StaffRowState {
  if (!row || typeof row !== 'object') return 'unknown';
  if (row.suspendedAt) return 'suspended'; // marker denies even if status stayed active
  if (row.status === 'expired' || isInviteExpired(row as any)) return 'expired';
  if (row.status === 'active' || row.status === 'invited' || row.status === 'suspended')
    return row.status;
  return 'unknown';
}
export const staffRoleLabel = (role: unknown): string =>
  role === 'admin' ? 'Admin' : role === 'staff' ? 'Staff' : 'Unknown role';
export const staffStatusLabel = (row: Parameters<typeof staffRowState>[0]): string =>
  ({ active: 'Active', invited: 'Invited', suspended: 'Suspended',
     expired: 'Invite expired', unknown: 'Unknown status' } as const)[staffRowState(row)];
/** Guardrails access line: never "has access" auth would refuse. */
export function staffAccessLabel(row: {
  role?: unknown; status?: unknown; suspendedAt?: unknown; inviteExpiresAt?: unknown;
} | null | undefined): string {
  if (!parseStaffRole(row?.role)) return 'no access — role needs fixing';
  return ({ active: 'has access', invited: 'invited — not joined yet',
    suspended: 'suspended — no access', expired: 'invite expired — no access',
    unknown: 'unknown status — no access' } as const)[staffRowState(row)];
}

export type StaffLike = { email?: unknown; role?: unknown };

const normEmail = (v: unknown) =>
  typeof v === 'string' ? v.trim().toLowerCase() : '';

export function staffEditActions(
  rows: StaffLike[],
  actorRole: unknown,
  actorEmail: unknown,
) {
  const list = Array.isArray(rows) ? rows : [];
  const me = normEmail(actorEmail);
  return list.map((r) => {
    if (!r || typeof r !== 'object') return { canEdit: false, note: 'Owner only' };
    const row = r;
    const self = !!me && normEmail(row.email) === me;
    // A real change exists iff some other real role is manageable:
    // owner->any row (incl. corrupt, repaired to staff/admin);
    // admin->none (staff->admin and admin->staff both refused).
    const canEdit = !self && (['staff', 'admin'] as const).some(
      (next) => next !== row.role && canManageStaff(actorRole, row.role, next));
    return { canEdit, note: canEdit ? '' : self ? 'Your row' : 'Owner only' };
  });
}

// dec31-next142 adaa: StaffGuardrails (suspend/unsuspend/resend =
// status-only PATCH, remove = DELETE) showed every button to every
// actor. The API 403s the actor's own row (both verbs), an admin on
// admin/corrupt rows (both), and even the owner status-PATCHing a
// corrupt-role row (nextRole defaults to the stored corrupt role,
// which canManageStaff rejects) — while owner DELETE of that same
// row works. Gate each verb by its own API predicate; the note
// names the way out (fix the role via Change role, next141).
export function staffGuardrailActions(
  rows: StaffLike[],
  actorRole: unknown,
  actorEmail: unknown,
) {
  const list = Array.isArray(rows) ? rows : [];
  const me = normEmail(actorEmail);
  return list.map((r) => {
    if (!r || typeof r !== 'object')
      return { canStatus: false, canRemove: false, note: 'Owner only' };
    const self = !!me && normEmail(r.email) === me;
    const canStatus = !self && canManageStaff(actorRole, r.role, r.role);
    const canRemove = !self && canManageStaff(actorRole, r.role);
    const note = self ? 'Your row'
      : canStatus && canRemove ? ''
      : canRemove ? 'Role needs fixing'
      : actorRole === 'admin' ? 'Owner only' : 'Owner/admin only';
    return { canStatus, canRemove, note };
  });
}
