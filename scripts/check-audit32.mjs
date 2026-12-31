// next142 audit32 integration checks (no DB, no network, no secrets).
// Run: node scripts/check-audit32.mjs   (Node >=22 type-stripping)
import assert from 'node:assert';
import bcrypt from 'bcryptjs';
import { hashPassword, verifyPassword, needsRehash, DUMMY_PASSWORD_HASH } from '../lib/password.ts';
import { redactValue, recordLatency, latencySnapshot, withCircuitBreaker } from '../lib/observability.ts';
import { parsePagination } from '../lib/perf.ts';
import { buildBackup, verifyBackup } from '../lib/backup-manifest.ts';

let n = 0; const ok = (name) => console.log(`ok ${++n} - ${name}`);

// Passwords: new scrypt round-trip, wrong password, legacy bcrypt still
// verifies + flagged for rehash, dummy hash never verifies, crafted
// params cannot DoS verify.
const h = await hashPassword('correct horse battery');
assert.match(h, /^scrypt\$32768\$8\$1\$/);
assert.equal(await verifyPassword('correct horse battery', h), true);
assert.equal(await verifyPassword('wrong', h), false);
assert.equal(needsRehash(h), false); ok('scrypt hash/verify');
const legacy = await bcrypt.hash('correct horse battery', 12);
assert.equal(await verifyPassword('correct horse battery', legacy), true);
assert.equal(await verifyPassword('wrong', legacy), false);
assert.equal(needsRehash(legacy), true); ok('legacy bcrypt verifies + needsRehash (rehash-on-login path)');
assert.equal(await verifyPassword('anything', DUMMY_PASSWORD_HASH), false);
assert.equal(await verifyPassword('x', 'scrypt$1073741824$8$1$AAAA$AAAA'), false);
assert.equal(await verifyPassword('x', ''), false);
assert.equal(await verifyPassword('x', null), false); ok('dummy/crafted/empty hashes fail closed');

// Logging redaction: keys + value shapes.
const red = JSON.stringify(redactValue({ email: 'a@b.com', apiKey: 'sk_live_123456', note: 'Bearer abc.def', count: 3 }));
assert.ok(!red.includes('a@b.com') && !red.includes('sk_live') && !red.includes('abc.def') && red.includes('"count":3'));
ok('structured-log redaction (email/token/bearer)');

// Latency metrics: real samples only.
for (const ms of [10, 20, 30, 40, 100]) recordLatency('/test', ms);
const snap = latencySnapshot();
assert.equal(snap.sampleCount, 5); assert.equal(snap.maxMs, 100); assert.ok(snap.p95Ms >= 40);
assert.match(snap.scope, /instance only/); ok('latency snapshot p50/p95 labelled per-instance');

// Circuit breaker opens after 5 fails, then fails fast.
let calls = 0;
for (let i = 0; i < 5; i++) await assert.rejects(withCircuitBreaker('test-svc', async () => { calls++; throw new Error('down'); }));
await assert.rejects(withCircuitBreaker('test-svc', async () => { calls++; }), /circuit-open/);
assert.equal(calls, 5); ok('circuit breaker opens + fails fast');

// Pagination caps.
assert.equal(parsePagination(new URLSearchParams('limit=99999')).take, 100);
assert.equal(parsePagination(new URLSearchParams('page=99999')).page, 2000);
ok('pagination caps (limit<=100, bounded offset)');

// Backup manifest: secrets stripped, verify passes, tamper fails.
const b = buildBackup({ users: [{ id: '1', email: 'a@b.com', passwordHash: 'x', apiKey: 'y' }] });
assert.ok(!JSON.stringify(b.data).includes('passwordHash'));
assert.equal(verifyBackup(b).ok, true);
b.data.users[0].email = 'evil@b.com';
assert.equal(verifyBackup(b).ok, false); ok('backup build/verify + secret strip + tamper detection');

console.log(`\nAUDIT32 CHECKS PASS (${n})`);
