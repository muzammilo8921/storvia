/** Shared session constants/options — single source of truth for lib/auth.ts + middleware.ts.
 *  Edge-safe: no Node/Prisma imports, usable from middleware. */
import {isPlaceholderEnvValue} from './env-placeholders';
export const SESSION_COOKIE = 'storvia_session';
export const SESSION_ISSUER = 'storvia';
export const SESSION_AUDIENCE = 'storvia-web';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days, matches JWT exp
export const SESSION_ALGORITHMS = ['HS256'] as const; // pin alg: reject none/RS256 confusion

export function authSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32 || isPlaceholderEnvValue('AUTH_SECRET',s))
    throw new Error('AUTH_SECRET must be set (32+ chars)');
  return s;
}
export function sessionSecret(): Uint8Array {
  return new TextEncoder().encode(authSecret());
}
export function sessionSecretOrNull(): Uint8Array | null {
  try { return sessionSecret(); } catch { return null; } // middleware: fail closed (redirect to login)
}
export const sessionVerifyOptions = {
  algorithms: [...SESSION_ALGORITHMS],
  issuer: SESSION_ISSUER,
  audience: SESSION_AUDIENCE,
  clockTolerance: 30, // seconds of clock skew only
  maxTokenAge: `${SESSION_MAX_AGE_SECONDS}s`,
};
export function sessionCookieOptions(maxAge: number = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true, // not readable from JS (XSS cannot exfiltrate)
    secure: process.env.NODE_ENV === 'production', // HTTPS-only in prod; dev stays http://localhost
    sameSite: 'lax' as const, // blocks cross-site POST CSRF, allows top-level navigation
    path: '/',
    maxAge,
    priority: 'high' as const,
  };
}
/** Validate claim shapes before trusting them (defense if a token is ever minted elsewhere). */
export function validSessionClaims(p: Record<string, unknown>): boolean {
  return typeof p.sub === 'string' && p.sub.length > 0
    && typeof p.email === 'string' && p.email.includes('@')
    && Number.isInteger(p.tv) && (p.tv as number) >= 0
    && typeof p.jti === 'string' && p.jti.length >= 16
    && typeof p.iat === 'number' && p.iat <= Math.floor(Date.now() / 1000) + 30;
}
