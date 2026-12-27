import {createHash,timingSafeEqual} from 'node:crypto';
import {isPlaceholderEnvValue,isUnusableSecretValue} from './env-placeholders';

/**
 * Platform-owner identity comes ONLY from the OWNER_EMAIL environment
 * variable (server-only, never NEXT_PUBLIC_*). There is deliberately no
 * hardcoded fallback address anywhere in code: if OWNER_EMAIL is unset or
 * invalid, nobody matches the owner email (fail closed) and owner setup /
 * owner login are unavailable until it is configured.
 *
 * Matching OWNER_EMAIL by itself grants nothing. Owner access requires
 * role='OWNER' in the database, which is granted only by the one-time
 * bootstrap flow (OWNER_BOOTSTRAP_TOKEN + emailed code, see
 * app/api/auth/owner-login) or by an existing owner. There is no
 * email-match promotion and no self-heal on login.
 */
export const normalizeEmail = (email?: string | null) =>
  String(email || '').toLowerCase().trim();

const EMAIL_RE = /^[^\s@'"]+@[^\s@'"]+\.[^\s@'"]+$/;

/** Configured owner email, or '' when unset/invalid (fail closed). */
export function ownerEmail(): string {
  const email = normalizeEmail(process.env.OWNER_EMAIL);
  return EMAIL_RE.test(email)&&!isPlaceholderEnvValue('OWNER_EMAIL',email) ? email : '';
}

/** Snapshot for existing callers; prefer ownerEmail() in new code. '' = unset. */
export const OWNER_EMAIL = ownerEmail();
export const PLATFORM_OWNER_EMAIL = OWNER_EMAIL;

export const isOwnerEmail = (email?: string | null) => {
  const owner = ownerEmail();
  return owner !== '' && normalizeEmail(email) === owner;
};

/** Role a brand-new signup is created with. Signup never grants OWNER,
 *  not even for OWNER_EMAIL — use the bootstrap flow for that. */
export const roleForEmail = (_email?: string | null): 'USER' => 'USER';

type UserLike = {id: string; email: string; role?: string | null; status?: string | null};

/** Hard cap on platform owners (primary + added). Enforced under an
 *  advisory lock in lib/owner-admin.ts so parallel adds cannot race past it. */
export const MAX_PLATFORM_OWNERS = 5;

/** True only for a verified, active account explicitly granted OWNER in
 *  the database. Role alone is never enough: a suspended or unverified
 *  OWNER row (legacy/imported) gets no owner access or owner bypass. */
export const isOwnerUserLike = (u?: {
  email?: string | null; role?: string | null;
  status?: string | null; emailVerifiedAt?: Date | string | null;
} | null) =>
  !!u && u.role === 'OWNER' && u.status === 'active' && !!u.emailVerifiedAt;

/** Kept for call-site compatibility. No self-heal: returns the user as-is. */
export async function ensureOwnerRole<T extends UserLike>(user: T): Promise<T> {
  return user;
}

/**
 * One-time owner bootstrap token from OWNER_BOOTSTRAP_TOKEN env (>=32
 * chars), compared in constant time. The owner-login route only accepts
 * it while no verified OWNER account exists for OWNER_EMAIL, so it is
 * single-use in effect even if left in env; remove it after setup anyway.
 */
export function verifyBootstrapToken(presented?: string | null): boolean {
  const expected = process.env.OWNER_BOOTSTRAP_TOKEN || '';
  if (expected.length < 32 || isUnusableSecretValue('OWNER_BOOTSTRAP_TOKEN',expected) || !presented) return false;
  const a = createHash('sha256').update(String(presented)).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Production config problems (empty = ok). For health/startup checks;
 *  never includes secret values. */
export function assertProductionConfig(env: Record<string, string | undefined> = process.env): string[] {
  if (env.NODE_ENV !== 'production') return [];
  const problems: string[] = [];
  if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32)
    problems.push('AUTH_SECRET missing or shorter than 32 chars');
  for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'])
    if (!env[key]) problems.push(`${key} missing — email codes will not arrive`);
  if (!EMAIL_RE.test(normalizeEmail(env.OWNER_EMAIL)))
    problems.push('OWNER_EMAIL missing/invalid — owner identity must come from env, never code');
  if (!env.DATABASE_URL||isPlaceholderEnvValue('DATABASE_URL',env.DATABASE_URL)) problems.push('DATABASE_URL missing/placeholder');
  for(const k of ['AUTH_SECRET','OWNER_BOOTSTRAP_TOKEN','CRON_SECRET','PAYMENT_ENCRYPTION_KEY'])if(env[k]&&isUnusableSecretValue(k,env[k]))problems.push(`${k} is a placeholder or low-entropy value`);
  if(env.OWNER_EMAIL&&isPlaceholderEnvValue('OWNER_EMAIL',env.OWNER_EMAIL))problems.push('OWNER_EMAIL is a placeholder value');
  return problems;
}

/** Platform-account OTP purposes. Customer-account codes use
 *  `customer:<storeId>` (lib/customer-account) and must never be
 *  burned by platform actions (owner make/remove/suspend/delete,
 *  bootstrap, password reset) — scope every platform burn to these. */
export const PLATFORM_OTP_PURPOSES=['verify','login','reset'];
