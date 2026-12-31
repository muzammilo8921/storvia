// Password hashing (next142 audit32 SECURE).
// Argon2id is the reel's ask, but it needs a native/WASM dependency
// (@node-rs/argon2 / argon2) that is not in package.json and cannot be
// added safely in a local-only round (native binary + Vercel build risk,
// no install/push authorised). Strongest dependency-free option on
// Node 22/Vercel is scrypt from node:crypto — memory-hard, OWASP-listed.
// New hashes: scrypt N=32768 r=8 p=1 (~32 MiB, ~100ms), 16-byte salt,
// 64-byte key, format scrypt$N$r$p$saltB64$keyB64.
// Legacy bcrypt ($2a/$2b/$2y$, cost 12) still verifies; login routes
// rehash-on-login via needsRehash() so accounts migrate with no reset
// and no lockout. bcryptjs stays only for legacy verification.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';

const N = 32768, R = 8, P = 1, KEYLEN = 64, MAXMEM = 128 * 1024 * 1024;

function scryptAsync(password: string, salt: Buffer, n: number, r: number, p: number, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, keylen, { N: n, r, p, maxmem: MAXMEM }, (e, k) => (e ? reject(e) : resolve(k))));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(String(password ?? ''), salt, N, R, P, KEYLEN);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export const isLegacyHash = (h: unknown): boolean => /^\$2[aby]\$/.test(String(h ?? ''));

// --- Argon2id decision prep (next143; docs/argon2id-migration.md) ---
// Current: scrypt (above) + legacy bcrypt verify. Target when a native/
// WASM dep is approved + install/push authorised: Argon2id PHC strings
// $argon2id$v=19$m=19456,t=2,p=1$... (OWASP first-choice params).
// Prep only: recognition + dispatch + rehash policy are in place so the
// switch is a hashPassword() change + dep, with NO forced reset —
// existing scrypt/bcrypt rows keep verifying and migrate on next
// successful login via needsRehash(), exactly like bcrypt->scrypt did.
export const ARGON2ID_TARGET = { memoryKiB: 19456, timeCost: 2, parallelism: 1, hashLength: 32, saltLength: 16 } as const;
export const isArgon2idHash = (h: unknown): boolean => /^\$argon2id\$v=\d+\$m=\d+,t=\d+,p=\d+\$/.test(String(h ?? ''));
export type PasswordHashAlgorithm = 'scrypt' | 'bcrypt-legacy' | 'argon2id' | 'unknown';
export function passwordHashAlgorithm(h: unknown): PasswordHashAlgorithm {
  const s = String(h ?? '');
  if (isArgon2idHash(s)) return 'argon2id';
  if (isLegacyHash(s)) return 'bcrypt-legacy';
  if (/^scrypt\$\d+\$\d+\$\d+\$/.test(s)) return 'scrypt';
  return 'unknown';
}
/** Params parsed from an Argon2id PHC string, bounded like scrypt's so a
 *  crafted stored row cannot become a memory/CPU bomb at verify time.
 *  Returns null for malformed/out-of-bounds rows (verify fails closed). */
export function argon2idParams(h: unknown): { m: number; t: number; p: number } | null {
  const m = String(h ?? '').match(/^\$argon2id\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/);
  if (!m) return null;
  const [v, mem, t, par] = m.slice(1, 5).map(Number);
  if (v !== 19 || mem < 8192 || mem > 262144 || t < 1 || t > 10 || par < 1 || par > 8) return null;
  return { m: mem, t, p: par };
}
export const needsRehash = (h: unknown): boolean => {
  const s = String(h ?? '');
  if (isLegacyHash(s)) return true;
  // Argon2id rows weaker than target rehash on next proven login; at/above
  // target they are the destination format and never churn. (When the
  // dep lands and hashPassword flips, scrypt rows join this branch.)
  if (isArgon2idHash(s)) {
    const prm = argon2idParams(s);
    return !prm || prm.m < ARGON2ID_TARGET.memoryKiB || prm.t < ARGON2ID_TARGET.timeCost;
  }
  const m = s.match(/^scrypt\$(\d+)\$(\d+)\$(\d+)\$/);
  return !!m && (Number(m[1]) < N || Number(m[2]) < R || Number(m[3]) < P);
};

/** Verify against scrypt or legacy bcrypt. Never throws. */
export async function verifyPassword(password: string, stored: unknown): Promise<boolean> {
  const s = String(stored ?? '');
  const pw = String(password ?? '');
  try {
    if (isLegacyHash(s)) return await bcrypt.compare(pw, s);
    if (isArgon2idHash(s)) {
      // Fail closed until the approved dep is installed: no Argon2id rows
      // can exist before hashPassword produces them, so this cannot lock
      // anyone out. Dynamic + webpackIgnore keeps the optional dep out of
      // the build until it is actually added to package.json.
      if (!argon2idParams(s)) return false;
      try {
        // @ts-ignore optional dep, installed only after owner approval + preview proof
        const mod: any = await import(/* webpackIgnore: true */ '@node-rs/argon2');
        return await mod.verify(s, pw);
      } catch { return false; }
    }
    const parts = s.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [n, r, p] = parts.slice(1, 4).map(Number);
    // Bound attacker/corrupt-row params so verify cannot be turned into
    // a memory/CPU bomb via a crafted stored hash.
    if (!Number.isInteger(n) || n < 1024 || n > 262144 || (n & (n - 1)) !== 0) return false;
    if (!Number.isInteger(r) || r < 1 || r > 32 || !Number.isInteger(p) || p < 1 || p > 16) return false;
    const salt = Buffer.from(parts[4], 'base64');
    const expected = Buffer.from(parts[5], 'base64');
    if (salt.length < 8 || salt.length > 64 || expected.length < 16 || expected.length > 128) return false;
    const key = await scryptAsync(pw, salt, n, r, p, expected.length);
    return key.length === expected.length && timingSafeEqual(key, expected);
  } catch { return false; }
}

// Fixed dummy scrypt hash (of a random throwaway) so unknown-account
// logins pay the same KDF cost as real ones — no timing enumeration.
export const DUMMY_PASSWORD_HASH =
  'scrypt$32768$8$1$c3RvcnZpYS1kdW1teS1zYWx0$' +
  Buffer.alloc(64, 7).toString('base64');
