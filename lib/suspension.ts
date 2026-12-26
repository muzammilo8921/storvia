// Owner user suspend/activate helpers. Owner identity is env-only
// (lib/owner-role.ts); platform-owner status is the OWNER role in DB,
// never an email match.
import {OWNER_EMAIL,isOwnerEmail} from './owner-role';
export {OWNER_EMAIL,isOwnerEmail};
export type SuspendableUser = { email: string; role?: string | null; status?: string | null };
export const isPlatformOwner = (u?: SuspendableUser | null) =>
  !!u && u.role === 'OWNER';
// A suspended account is blocked everywhere, owner included (the owner
// panel refuses to suspend an owner in the first place).
export const isSuspended = (u?: SuspendableUser | null) =>
  // Default-deny: suspended and any unknown/missing status block auth
  // paths (mirrors getUser's status!=='active' fail-closed check).
  !!u && u.status !== 'active';
export const SUSPENDED_MESSAGE = 'Your account has been suspended by the Storvia owner. Contact support to restore access.';
