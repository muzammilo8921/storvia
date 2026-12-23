// Idempotent trial/plan backfill — safe on every deploy (wired into
// scripts/db-push.mjs after schema push) and safe to run by hand:
//   node scripts/backfill-trial.mjs
// Rules: existing stores start their free month at launch (when this first
// runs), never retroactively from createdAt — no instant pause. Paid-plan
// legacy rows keep paid status (+30 days). Only NULL/missing fields are
// stamped, so repeat runs change nothing.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const now = new Date();
const DAY = 86400_000;
// Paid legacy first, so the trial stamp below never downgrades them.
const paid = await prisma.store.updateMany({
  where: { plan: { in: ['growth', 'pro'] }, currentPeriodEndsAt: null },
  data: { planStatus: 'active', currentPeriodEndsAt: new Date(now.getTime() + 30 * DAY), pausedAt: null },
});
const legacy = await prisma.store.updateMany({
  where: {
    trialStartedAt: null, currentPeriodEndsAt: null,
    planStatus: { not: 'paused' }, plan: { notIn: ['growth', 'pro'] },
  },
  data: { trialStartedAt: now, planStatus: 'trialing' },
});
// Pending protection needs its start stamp, else it does not protect
// (plan-state fails secure on paymentPending with no since date).
const pending = await prisma.store.updateMany({
  where: { paymentPending: true, paymentPendingSince: null },
  data: { paymentPendingSince: now },
});
// Paused rows need pausedAt for the 90-day data-retention clock.
const paused = await prisma.store.updateMany({
  where: { planStatus: 'paused', pausedAt: null },
  data: { pausedAt: now },
});
console.log(
  `backfill: ${legacy.count} trialing from launch, ${paid.count} paid extended 30d, ` +
  `${pending.count} pending stamped, ${paused.count} paused stamped`,
);
await prisma.$disconnect();
