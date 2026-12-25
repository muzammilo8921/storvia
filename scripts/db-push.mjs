import { execSync } from 'node:child_process';
const url = process.env.DATABASE_URL || '';
if (!url || url.startsWith('file:')) {
  if (process.env.VERCEL) { console.error('[db-push] DATABASE_URL missing on Vercel — aborting deploy.'); process.exit(1); }
  console.warn('[db-push] Skipped locally: DATABASE_URL missing or sqlite file URL.');
  process.exit(0);
}
// Additive-only schema sync. Never --accept-data-loss: legacy columns/tables
// in the live DB but not in schema.prisma must not be dropped by a deploy.
// Diff live DB -> schema, strip every DROP statement, apply the rest.
// Any real failure aborts the deploy; the previous deployment stays live.
console.log('[db-push] Additive schema sync (no drops)...');
try {
  const diff = execSync(
    'npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script',
    { encoding: 'utf8', shell: '/bin/sh' },
  );
  const statements = diff
    .split(/;\s*\n/)
    .map((s) => s.replace(/^--.*$/gm, '').trim())
    .filter(Boolean)
    .filter((s) => !/\bDROP\s+(TABLE|COLUMN|INDEX|CONSTRAINT|TYPE)\b/i.test(s));
  if (!statements.length) {
    console.log('[db-push] Schema already in sync (additive view).');
  } else {
    console.log(`[db-push] Applying ${statements.length} additive statement(s)...`);
    execSync('npx prisma db execute --stdin --url "$DATABASE_URL"', {
      input: statements.map((s) => s + ';').join('\n'),
      stdio: ['pipe', 'inherit', 'inherit'],
      shell: '/bin/sh',
    });
    console.log('[db-push] Additive sync done.');
  }
} catch (e) {
  console.error('[db-push] FAILED — aborting deploy; previous deployment stays live:', e?.message || e);
  process.exit(1);
}
// Trial/plan backfill on every deploy: idempotent (NULL fields only).
try {
  execSync('node scripts/backfill-trial.mjs', { stdio: 'inherit' });
} catch (e) {
  console.warn('[db-push] Trial backfill failed (cron will retry):', e?.message || e);
}
