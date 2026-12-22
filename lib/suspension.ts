// Owner user suspend/activate helpers (Agent 7).
export const OWNER_EMAIL = 'muzammilhussain7143@gmail.com'; // canonical, see lib/owner-role.ts
export type SuspendableUser = { email: string; role?: string | null; status?: string | null };
export const isPlatformOwner = (u?: SuspendableUser | null) =>
  !!u && (u.role === 'OWNER' || u.email.toLowerCase().trim() === OWNER_EMAIL);
// A suspended account is blocked everywhere; the platform owner can never be locked out.
export const isSuspended = (u?: SuspendableUser | null) =>
  !!u && u.status === 'suspended' && !isPlatformOwner(u);
export const SUSPENDED_MESSAGE = 'Your account has been suspended by the Storvia owner. Contact support to restore access.';
