// One-time backfill: existing stores start their free month at launch
// (when this runs), never retroactively from createdAt — no instant pause.
// Run after db push: node scripts/backfill-trial.mjs
import {PrismaClient} from '@prisma/client';
const prisma=new PrismaClient();
const now=new Date();
const legacy=await prisma.store.updateMany({
 where:{trialStartedAt:null,currentPeriodEndsAt:null,planStatus:{not:'paused'}},
 data:{trialStartedAt:now,planStatus:'trialing'}});
const paid=await prisma.store.updateMany({
 where:{plan:{in:['growth','pro']},currentPeriodEndsAt:null},
 data:{planStatus:'active',currentPeriodEndsAt:new Date(now.getTime()+30*86400_000)}});
console.log(`backfill: ${legacy.count} trialing from launch, ${paid.count} paid extended 30d`);
await prisma.$disconnect();
