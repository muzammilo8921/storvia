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
    'npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script',
    { encoding: 'utf8', shell: '/bin/sh', timeout: 120000 },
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
  let applied = 0;
  const skipped = [];
  for (const stmt of statements) {
    try {
      execSync('npx prisma db execute --stdin --url "$DATABASE_URL"', {
        input: stmt + ';',
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: '/bin/sh',
        timeout: 60000,
      });
      applied++;
    } catch (e) {
      const detail = String(e?.stderr || e?.message || e).slice(0, 300);
      skipped.push(detail);
      console.warn('[db-push] Skipped statement:', stmt.slice(0, 160), '|', detail);
    }
  }
  console.log(`[db-push] Additive sync: ${applied} applied, ${skipped.length} skipped.`);
}
// Trial/plan backfill on every deploy: idempotent (NULL fields only).
try {
  execSync('node scripts/backfill-trial.mjs', { stdio: 'inherit', timeout: 120000 });
} catch (e) {
  console.warn('[db-push] Trial backfill failed (cron will retry):', e?.message || e);
}
