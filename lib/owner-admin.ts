import {prisma} from './prisma';
import {isOwnerEmail, isOwnerUserLike, MAX_PLATFORM_OWNERS, PLATFORM_OTP_PURPOSES} from './owner-role';

/**
 * Platform-owner make/remove, shared by /api/owner (user.makeOwner /
 * user.removeOwner) and /api/owner/settings (owner.add / owner.remove)
 * so the two surfaces can never drift.
 *
 * Rules (callers still do password reauth before calling):
 * - Only the primary owner (OWNER_EMAIL, verified + active + OWNER role)
 *   may make/remove owners. Added owners keep full owner access but
 *   cannot mint or demote other owners.
 * - Hard cap MAX_PLATFORM_OWNERS, checked and applied inside one
 *   transaction under an advisory lock — parallel adds cannot race past.
 * - Make is a conditional update: target must still be non-OWNER,
 *   email-verified and active at write time (not just at read time).
 * - Remove is conditional on the target still being OWNER, never the
 *   primary, and never the last remaining owner.
 * - Both bump tokenVersion, so the target's existing sessions die and
 *   they must sign in again with their new role.
 */
export type OwnerAdminResult =
  | {ok: true; email: string; already?: boolean}
  | {ok: false; status: number; error: string};

const fail = (status: number, error: string): OwnerAdminResult => ({ok: false, status, error});

function assertPrimary(actor: any): OwnerAdminResult | null {
  if (!isOwnerUserLike(actor)) return fail(403, 'Owner only.');
  if (!isOwnerEmail(actor.email))
    return fail(403, 'Only the primary owner can add or remove owners.');
  return null;
}

/** Re-bind the actor inside the transaction: the caller's snapshot (and
 *  its password reauth) may be stale by write time — demoted, suspended,
 *  email-changed or password-reset (tokenVersion bump) actors must not
 *  mint/demote owners. Added owners are untouched: only the primary
 *  actor row is re-checked, against its own id+email+tokenVersion. */
async function assertPrimaryFresh(tx: any, actor: any): Promise<OwnerAdminResult | null> {
  const fresh: any = await tx.user.findUnique({where: {id: actor.id}});
  if (!fresh || !isOwnerUserLike(fresh) || !isOwnerEmail(fresh.email)
    || fresh.email.toLowerCase() !== String(actor.email || '').toLowerCase()
    || (actor.tokenVersion !== undefined && fresh.tokenVersion !== actor.tokenVersion))
    return fail(403, 'Your owner session changed. Sign in again and retry.');
  return null;
}

/** Fresh-owner re-check for sensitive actions: requireOwner + password
 * reauth read a snapshot; if the actor was demoted/suspended/reset
 * (tokenVersion bump) between that read and the write, the snapshot
 * must not still act. Call immediately before the mutation. */
export async function assertOwnerFresh(actor:any):Promise<Extract<OwnerAdminResult,{ok:false}>|null>{
 const fresh:any=await prisma.user.findUnique({where:{id:actor?.id}}).catch(()=>null);
 if(!fresh||!isOwnerUserLike(fresh)
  ||fresh.email.toLowerCase()!==String(actor.email||'').toLowerCase()
  ||(actor.tokenVersion!==undefined&&fresh.tokenVersion!==actor.tokenVersion)
  ||(actor.passwordHash&&fresh.passwordHash!==actor.passwordHash))
  return fail(403,'Your owner session changed. Sign in again and retry.') as Extract<OwnerAdminResult,{ok:false}>;
 return null;
}
export async function makePlatformOwner(actor: any, targetId: string): Promise<OwnerAdminResult> {
  const denied = assertPrimary(actor);
  if (denied) return denied;
  if (!targetId) return fail(400, 'User id required.');
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'platform-owners'},0))`;
    const stale = await assertPrimaryFresh(tx, actor);
    if (stale) return stale;
    const target: any = await tx.user.findUnique({where: {id: targetId}});
    if (!target) return fail(404, 'User not found.');
    if (target.role === 'OWNER') return {ok: true as const, email: target.email, already: true};
    if (!target.emailVerifiedAt)
      return fail(400, 'That account is not verified yet. They must verify their email first.');
    if (target.status !== 'active')
      return fail(400, 'That account is not active. Unsuspend it first.');
    const count = await tx.user.count({where: {role: 'OWNER'} as any});
    if (count >= MAX_PLATFORM_OWNERS)
      return fail(400, `Owner limit reached (max ${MAX_PLATFORM_OWNERS}). Remove an owner first.`);
    const updated = await tx.user.updateMany({
      // Pin email too: the account verified above is the one promoted,
      // even if its email changed between read and write.
      where: {id: targetId, email: target.email, role: {not: 'OWNER'}, emailVerifiedAt: {not: null}, status: 'active'} as any,
      data: {role: 'OWNER', tokenVersion: {increment: 1}} as any,
    });
    if (updated.count !== 1) return fail(409, 'That account changed while saving. Try again.');
    await tx.otpCode.deleteMany({where: {email: target.email, purpose: {in: PLATFORM_OTP_PURPOSES}}}); // platform codes minted pre-promotion die; customer codes untouched
    return {ok: true as const, email: target.email};
  });
}

export async function removePlatformOwner(actor: any, targetId: string): Promise<OwnerAdminResult> {
  const denied = assertPrimary(actor);
  if (denied) return denied;
  if (!targetId) return fail(400, 'User id required.');
  if (targetId === actor.id) return fail(400, 'You cannot remove yourself.');
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'platform-owners'},0))`;
    const stale = await assertPrimaryFresh(tx, actor);
    if (stale) return stale;
    const target: any = await tx.user.findUnique({where: {id: targetId}});
    if (!target || target.role !== 'OWNER') return fail(404, 'Owner not found.');
    if (isOwnerEmail(target.email))
      return fail(400, 'The primary owner cannot be removed.');
    const count = await tx.user.count({where: {role: 'OWNER'} as any});
    if (count <= 1) return fail(400, 'At least one owner must remain.');
    const updated = await tx.user.updateMany({
      where: {id: targetId, email: target.email, role: 'OWNER'} as any,
      data: {role: 'USER', tokenVersion: {increment: 1}} as any,
    });
    if (updated.count !== 1) return fail(409, 'That account changed while saving. Try again.');
    await tx.otpCode.deleteMany({where: {email: target.email, purpose: {in: PLATFORM_OTP_PURPOSES}}}); // platform codes minted while OWNER die; customer codes untouched
    return {ok: true as const, email: target.email};
  });
}
