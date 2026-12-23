import { execSync } from 'node:child_process';
const url = process.env.DATABASE_URL || '';
if (!url || url.startsWith('file:')) {
  console.warn('[db-push] Skipped: DATABASE_URL missing or sqlite file URL. Set Neon Postgres DATABASE_URL to create tables.');
  process.exit(0);
}
console.log('[db-push] Pushing Prisma schema to Postgres...');
try {
  execSync('npx prisma db push --skip-generate --accept-data-loss', { stdio: 'inherit' });
} catch (e) {
  console.error('[db-push] FAILED (deploy continues):', e?.message || e);
}
// Trial/plan backfill on every deploy: idempotent (NULL fields only), so
// legacy stores get their free month from launch and never instant-pause.
// Non-fatal: the daily trial cron re-runs the same stamps as a backstop.
try {
  execSync('node scripts/backfill-trial.mjs', { stdio: 'inherit' });
} catch (e) {
  console.warn('[db-push] Trial backfill failed (cron will retry):', e?.message || e);
}
