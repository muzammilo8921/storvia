import { execSync } from 'node:child_process';
const url = process.env.DATABASE_URL || '';
if (!url || url.startsWith('file:')) {
  console.warn('[db-push] Skipped: DATABASE_URL missing or sqlite file URL. Set Neon Postgres DATABASE_URL to create tables.');
  process.exit(0);
}
console.log('[db-push] Pushing Prisma schema to Postgres...');
execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });
