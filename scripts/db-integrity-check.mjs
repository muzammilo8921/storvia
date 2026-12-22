#!/usr/bin/env node
/**
 * Read-only database integrity audit (Agent 100).
 *   node scripts/db-integrity-check.mjs          # human summary, exit 1 on errors
 *   node scripts/db-integrity-check.mjs --json   # full JSON report
 * Run after every `prisma db push` and before go-live. Never writes.
 * Requires Node >= 22.6 (imports the TypeScript lib directly via type
 * stripping; no build step, no extra dependency).
 */
import {PrismaClient} from '@prisma/client';
import {auditDatabaseIntegrity} from '../lib/db-integrity.ts';

const prisma = new PrismaClient();
try {
  const report = await auditDatabaseIntegrity(prisma);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Storvia DB integrity — ${report.checkedAt}`);
    for (const [t, n] of Object.entries(report.tables))
      console.log(`  ${t.padEnd(18)} ${n === null ? 'MISSING' : n}`);
    for (const f of report.errors) console.log(`ERROR [${f.check}] ${f.detail}${f.count ? ` (${f.count})` : ''}`);
    for (const f of report.warnings) console.log(`warn  [${f.check}] ${f.detail}${f.count ? ` (${f.count})` : ''}`);
    console.log(report.ok ? 'OK — no integrity errors.' : `FAILED — ${report.errors.length} error(s).`);
  }
  process.exitCode = report.ok ? 0 : 1;
} finally {
  await prisma.$disconnect();
}
