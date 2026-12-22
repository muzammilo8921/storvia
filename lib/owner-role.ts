import {prisma} from './prisma';

/**
 * Canonical platform owner (Agent 23).
 * muzammilhussain7143@gmail.com is ALWAYS role OWNER. This is intentionally
 * hardcoded — an OWNER_EMAIL env var that is missing, mistyped, or pointed
 * elsewhere must never lock the real owner out or hand the owner portal to
 * someone else. Additional OWNERs can still be granted from /owner/users
 * (role='OWNER' in DB), but the canonical owner can never be demoted,
 * suspended, or blocked.
 */
export const OWNER_EMAIL = 'muzammilhussain7143@gmail.com';
export const PLATFORM_OWNER_EMAIL = OWNER_EMAIL;

export const normalizeEmail = (email?: string | null) =>
  String(email || '').toLowerCase().trim();

export const isOwnerEmail = (email?: string | null) =>
  normalizeEmail(email) === OWNER_EMAIL;

/** Role a brand-new signup must be created with. */
export const roleForEmail = (email?: string | null): 'OWNER' | 'USER' =>
  isOwnerEmail(email) ? 'OWNER' : 'USER';

type UserLike = {id: string; email: string; role?: string | null; status?: string | null};

/** True for the canonical owner or anyone explicitly granted OWNER in DB. */
export const isOwnerUserLike = (u?: {email?: string | null; role?: string | null} | null) =>
  !!u && (u.role === 'OWNER' || isOwnerEmail(u.email));

/**
 * Self-heal the canonical owner's row: promote to OWNER (and clear any
 * accidental suspension) whenever they authenticate. No-op for everyone
 * else. Returns the up-to-date user. Never throws — auth must not break
 * because a repair write failed; requireOwner still grants by email.
 */
export async function ensureOwnerRole<T extends UserLike>(user: T): Promise<T> {
  if (!isOwnerEmail(user.email)) return user;
  if (user.role === 'OWNER' && user.status !== 'suspended') return user;
  try {
    const updated = await prisma.user.update({
      where: {id: user.id},
      data: {role: 'OWNER', status: 'active'} as any,
    });
    return updated as unknown as T;
  } catch {
    return {...user, role: 'OWNER', status: 'active'};
  }
}
