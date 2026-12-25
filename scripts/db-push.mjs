import { execSync } from 'node:child_process';
const url = process.env.DATABASE_URL || '';
if (!url || url.startsWith('file:')) {
  console.warn('[db-push] Skipped: DATABASE_URL missing or sqlite file URL.');
  process.exit(0);
}
// Additive-only schema sync. Never --accept-data-loss and never DROP:
// legacy columns/tables in the live DB but not in schema.prisma must not
// be removed by a deploy. Statements apply one by one; a statement that
// cannot apply yet (unique index over duplicate rows, NOT NULL column on
// a populated table, transient DB reachability) is logged and skipped —
// it must never fail the whole deployment. The app also self-heals
// missing columns at runtime (lib/dashboard-schema.ts).
console.log('[db-push] Additive schema sync (no drops, non-fatal)...');
let statements = [];
try {
  const diff = execSync(
    './node_modules/.bin/prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script',
    { encoding: 'utf8', shell: '/bin/sh', timeout: 60000 },
  );
  statements = diff
    .split(/;\s*\n/)
    .map((s) => s.replace(/^--.*$/gm, '').trim())
    .filter(Boolean)
    .filter((s) => !/\bDROP\s+(TABLE|COLUMN|INDEX|CONSTRAINT|TYPE)\b/i.test(s));
} catch (e) {
  console.warn('[db-push] Diff failed, continuing deploy:', e?.message || e);
}
if (!statements.length) {
  console.log('[db-push] Nothing additive to apply.');
} else {
  // Fast path: one batched execute. Only if that fails do we retry
  // statement by statement (direct binary, no npx startup per statement,
  // hard time budget) so a bad statement cannot stall the deploy.
  const prismaBin = './node_modules/.bin/prisma';
  let done = false;
  try {
    execSync(`${prismaBin} db execute --stdin --url "$DATABASE_URL"`, {
      input: statements.map((s) => s + ';').join('\n'),
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: '/bin/sh',
      timeout: 120000,
    });
    console.log(`[db-push] Additive sync: ${statements.length} applied (batch).`);
    done = true;
  } catch (e) {
    console.warn('[db-push] Batch failed, retrying per statement:', String(e?.stderr || e?.message || e).slice(0, 300));
  }
  if (!done) {
    let applied = 0;
    let skipped = 0;
    const deadline = Date.now() + 180000;
    for (const stmt of statements) {
      if (Date.now() > deadline) { skipped++; continue; }
      try {
        execSync(`${prismaBin} db execute --stdin --url "$DATABASE_URL"`, {
          input: stmt + ';',
          stdio: ['pipe', 'pipe', 'pipe'],
          shell: '/bin/sh',
          timeout: 30000,
        });
        applied++;
      } catch (e) {
        skipped++;
        console.warn('[db-push] Skipped:', stmt.slice(0, 140), '|', String(e?.stderr || e?.message || e).slice(0, 200));
      }
    }
    console.log(`[db-push] Additive sync: ${applied} applied, ${skipped} skipped.`);
  }
}
// Trial/plan backfill on every deploy: idempotent (NULL fields only).
try {
  execSync('node scripts/backfill-trial.mjs', { stdio: 'inherit', timeout: 60000 });
} catch (e) {
  console.warn('[db-push] Trial backfill failed (cron will retry):', e?.message || e);
}
