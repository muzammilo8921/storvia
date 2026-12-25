import { execSync } from 'node:child_process';
const url = process.env.DATABASE_URL || '';
if (!url || url.startsWith('file:')) {
  if (process.env.VERCEL) { console.error('[db-push] DATABASE_URL missing on Vercel — aborting deploy.'); process.exit(1); }
  console.warn('[db-push] Skipped locally: DATABASE_URL missing or sqlite file URL.');
  process.exit(0);
}
console.log('[db-push] Pushing Prisma schema to Postgres...');
try {
  execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });
} catch (e) {
  console.error('[db-push] FAILED — aborting deploy; previous deployment stays live:', e?.message || e);
  process.exit(1);
}
// Trial/plan backfill on every deploy: idempotent (NULL fields only), so
// legacy stores get their free month from launch and never instant-pause.
// Non-fatal: the daily trial cron re-runs the same stamps as a backstop.
try {
  execSync('node scripts/backfill-trial.mjs', { stdio: 'inherit' });
} catch (e) {
  console.warn('[db-push] Trial backfill failed (cron will retry):', e?.message || e);
}
