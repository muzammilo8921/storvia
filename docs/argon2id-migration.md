# Argon2id migration — decision prep (next143, local only)

## Audit of current state (2026-12-31)

- `lib/password.ts` is the single hashing door. Every set-password path
  (signup verify email + WhatsApp, reset-password, owner bootstrap)
  calls `hashPassword()`; every check (login, owner-login, reauth,
  owner settings/billing/cron/newsletter, dashboard campaign/marketing)
  calls `verifyPassword()`. No direct `bcrypt.hash` anywhere;
  `bcryptjs` remains only to verify legacy rows.
- Current format: scrypt `scrypt$32768$8$1$salt$key` (N=32768, r=8,
  p=1, ~32 MiB, 16-byte salt, 64-byte key) from `node:crypto` — no
  dependency, OWASP-listed, memory-hard. Legacy bcrypt `$2a/$2b/$2y$`
  (cost 12) still verifies.
- Migration already works with **no forced reset**: login and
  owner-login rehash-on-proven-login when `needsRehash()` (CAS on the
  old hash value, best-effort — a failed rehash never blocks login).
  Unknown-account logins verify against a fixed dummy scrypt hash so
  timing does not enumerate accounts.
- Verify is hardened against crafted stored rows: scrypt params are
  bounded (N power-of-two 1024–262144, r ≤ 32, p ≤ 16, salt/key length
  caps) so a corrupt/attacker-written hash cannot become a CPU/memory
  bomb. `verifyPassword` never throws.
- Known residuals: (1) a legacy-bcrypt account's verify (~bcrypt cost
  12) is slower than the scrypt dummy, so unknown-vs-legacy timing is
  distinguishable until those rows migrate on login; (2) the 72-byte
  password cap (bcrypt truncation era) is still enforced at signup /
  verify / reset / owner bootstrap and in `lib/validation.ts` — scrypt
  does not need it, but raising it is a product decision (passphrases)
  and must be raised in all five places at once; (3) rehash happens
  only on login/owner-login, not on reauth — a user who never logs in
  again keeps the old format indefinitely (acceptable; it still
  verifies).

## Decision needed (owner/coordinator, not this round)

Argon2id is OWASP's first choice, but Node has no built-in Argon2.
Options:

1. **`@node-rs/argon2`** (recommended if switching): prebuilt native
   binaries, PHC string output, `hash`/`verify` API. Risk: native
   binary in the Vercel build (platform/arch selection) — must be
   proven with a real deployment build before any hash is written in
   the new format, because a runtime that cannot load the binary
   cannot verify Argon2id rows.
2. **`argon2`** (node-argon2): node-gyp build — higher Vercel build
   risk, not recommended.
3. **Stay on scrypt** N=32768 (or raise to N=65536, ~64 MiB): zero
   dependency risk, already deployed. The security delta vs Argon2id
   at these params is small; the operational delta is not.

No install/push was authorised in next143, so nothing was added to
`package.json`. Recommendation: stay on scrypt until a deployment
build with `@node-rs/argon2` is proven on a preview; the code path
below makes the switch a one-function change after that proof.

## Code path already prepared (`lib/password.ts`, next143)

- `ARGON2ID_TARGET` = OWASP params: m=19456 KiB, t=2, p=1, 32-byte
  hash, 16-byte salt.
- `isArgon2idHash()` / `passwordHashAlgorithm()` recognise PHC
  `$argon2id$v=19$m=…,t=…,p=…$…` rows alongside scrypt/bcrypt.
- `argon2idParams()` parses and bounds PHC params (v=19, m 8–256 MiB,
  t 1–10, p 1–8); out-of-bounds rows fail closed.
- `verifyPassword()` dispatches Argon2id rows to a dynamic,
  `webpackIgnore`d `@node-rs/argon2` import and **fails closed** if
  the dep is absent. No Argon2id rows can exist before `hashPassword`
  produces them, so this cannot lock anyone out today.
- `needsRehash()` already returns true for below-target Argon2id rows
  and false at/above target (no churn).

## Switch procedure (when approved)

1. Add `@node-rs/argon2` to `package.json`; prove a preview
   deployment build + a login round-trip on the preview URL.
2. Flip `hashPassword()` to Argon2id with `ARGON2ID_TARGET`; add
   scrypt rows to the `needsRehash()` true branch. Keep bcrypt +
   scrypt verify branches and the dummy hash (update dummy to an
   Argon2id PHC of a throwaway at target params for timing parity).
3. Existing users migrate silently on next successful login — no
   forced reset, no lockout, OTP same-code/no-lockout untouched.
   Dormant accounts keep verifying under their old format forever.
4. Monitor rehash failures via `logEvent` (`auth.login.rehash_failed`
   / `auth.owner_login.rehash_failed`, next143) and the
   `passwordHashAlgorithm` mix before ever removing a verify branch.
   Never remove bcrypt/scrypt verify while rows of that format exist.
5. Optional, separate decision: raise the 72-byte cap (all five
   enforcement points together) once no new bcrypt hashes can be
   written — already true today.
