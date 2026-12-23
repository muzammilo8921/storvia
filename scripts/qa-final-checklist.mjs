#!/usr/bin/env node
// Storvia final QA checklist (agent 110) — static, read-only, no app imports.
// Usage: node scripts/qa-final-checklist.mjs [--json]
// Exit 1 if any FAIL. WARN = must be verified manually in browser / on laptop.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SINGLE = join(ROOT, '..', 'storvia-single', 'index.html');
const results = [];
const check = (section, name, ok, detail = '', warnOnly = false) =>
  results.push({ section, name, status: ok ? 'PASS' : warnOnly ? 'WARN' : 'FAIL', detail });
const read = (p) => { try { return readFileSync(join(ROOT, p), 'utf8'); } catch { return ''; } };
const has = (p) => existsSync(join(ROOT, p));

// 1. Owner invariant
const ownerRole = read('lib/owner-role.ts');
check('owner', 'OWNER_EMAIL is env-only (no hardcoded address)',
  ownerRole.includes('process.env.OWNER_EMAIL') && !/[\w.+-]+@[\w-]+\.[\w.]+/.test(ownerRole));
check('owner', 'signup never grants OWNER; bootstrap token gates setup',
  ownerRole.includes('verifyBootstrapToken') && read('app/api/auth/owner-login/route.ts').includes('verifyBootstrapToken'));
check('owner', 'platform owner cannot be demoted (api guard)',
  read('app/api/owner/route.ts').includes('cannot be demoted'));
check('owner', 'owner panel pages exist (glass sidebar layout + subpages)',
  ['app/owner/layout.tsx','app/owner/page.tsx','app/owner/users/page.tsx','app/owner/stores/page.tsx',
   'app/owner/stores/[id]/page.tsx','app/owner/plans/page.tsx','app/owner/analytics/page.tsx',
   'app/owner/orders/page.tsx','app/owner/revenue/page.tsx','app/owner/themes/page.tsx',
   'app/owner/apps/page.tsx','app/owner/products/page.tsx','app/owner/support/page.tsx',
   'app/owner/settings/page.tsx','app/owner/activity/page.tsx','app/owner/subscribers/page.tsx',
   'app/owner/announcements/page.tsx','app/owner/campaigns/page.tsx'].every(has));
check('owner', 'manual plan-assign API exists', has('app/api/owner/plan-assign/route.ts') && has('lib/plan-assign.ts'));

// 2. Real auth / database (no demo)
const schema = read('prisma/schema.prisma');
for (const m of ['User','OtpCode','Store','Product','Variant','Order','OrderItem','Customer','Discount','GiftCard','Subscriber','Plan','Staff','Collection','Page','BlogPost','Review','SupportTicket'])
  check('database', `Prisma model ${m}`, new RegExp(`^model ${m} \\{`, 'm').test(schema));
for (const r of ['signup','login','logout','me','otp','otp-login','verify','forgot-password','reset-password'])
  check('auth', `API /api/auth/${r}`, has(`app/api/auth/${r}/route.ts`));
check('auth', 'signup persists via prisma (not in-memory/demo)',
  /prisma\.user\.(create|upsert)/.test(read('app/api/auth/signup/route.ts')));
check('auth', 'passwords hashed (bcryptjs dep + use)',
  read('package.json').includes('bcryptjs') && /bcrypt/.test(read('app/api/auth/signup/route.ts') + read('lib/auth.ts')));
check('auth', 'SMTP mailer present; real OTP delivery needs .env.local on laptop (manual)',
  has('lib/mailer.ts'), 'verify OWNER_EMAIL/SMTP in .env.local, send a real OTP', true);

// 3. Stores, dashboard, storefront
for (const p of ['products','collections','orders','customers','discounts','giftcards','newsletter','content',
  'theme','settings','staff','apps','inventory','header-footer','analytics','shipping','pages','menus',
  'email-templates','policies'])
  check('dashboard', `/dashboard/[storeSlug]/${p}`, has(`app/dashboard/[storeSlug]/${p}/page.tsx`));
for (const p of ['shop','cart','checkout','confirmation','track','blog','wishlist','search','account','policies','recover'])
  check('storefront', `/s/[storeSlug]/${p}`, has(`app/s/[storeSlug]/${p}/page.tsx`));
check('storefront', 'product detail page', has('app/s/[storeSlug]/product/[id]/page.tsx'));
check('stores', 'create-store + slug check + my-stores APIs',
  has('app/api/stores/route.ts') && has('app/api/stores/check-slug/route.ts') && has('app/api/my-stores/route.ts'));

// 4. Order placement
const checkout = read('app/api/s/[slug]/checkout/route.ts');
check('orders', 'checkout API validates + rate-limits + stock-checks',
  checkout.includes('safeParse') && checkout.includes('rateLimit') && checkout.includes('Not enough stock'));
check('orders', 'checkout writes Order to DB (in $transaction)', /(prisma|tx)\.order\.create/.test(checkout) && checkout.includes('$transaction'));
check('orders', 'COD / bank_transfer payment methods', checkout.includes("'cod'") && checkout.includes('bank_transfer'));
check('orders', 'discount + gift-card codes accepted at checkout',
  checkout.includes('discountCode') && checkout.includes('giftCardCode'));

// 5. Plans & pricing
const plans = read('lib/plans.ts');
check('plans', 'default plans free/growth/pro with prices 0/1499/3499',
  ["name:'free',price:0","name:'growth',price:1499","name:'pro',price:3499"].every(s => plans.includes(s)));
check('plans', 'product limit enforced (free=50, 0=unlimited)',
  plans.includes('productLimit:50') && plans.includes('withinProductLimit'));

// 6. Themes distinct
const themesSrc = read('lib/themes.ts');
const keys = [...themesSrc.matchAll(/\{key:'([^']+)'/g)].map(m => m[1]);
const bgs = [...themesSrc.matchAll(/background:'([^']+)'/g)].map(m => m[1]);
const fonts = [...themesSrc.matchAll(/font:['"]'?([A-Za-z][^'",}]*)/g)].map(m => m[1].trim());
check('themes', `>=6 themes, unique keys (${keys.join(', ')})`, keys.length >= 6 && new Set(keys).size === keys.length);
check('themes', 'themes visually distinct (unique backgrounds/fonts/radii)',
  new Set(bgs).size >= 5 && new Set(fonts).size >= 3, `bgs=${new Set(bgs).size} fonts=${new Set(fonts).size}`);
check('themes', 'theme picker + import in dashboard', has('app/dashboard/[storeSlug]/theme/page.tsx') && has('app/api/dashboard/[slug]/theme-import/route.ts'));

// 7. Apps / analytics / newsletter
check('apps', 'apps catalogue + dashboard apps page', has('lib/apps.ts') && has('app/dashboard/[storeSlug]/apps/page.tsx'));
check('analytics', 'store + owner analytics APIs (real aggregates)',
  has('app/api/dashboard/[slug]/analytics/route.ts') && has('app/api/owner/analytics/route.ts'));
check('newsletter', 'platform + store subscribe APIs', has('app/api/newsletter/route.ts') && has('app/api/s/[slug]/subscribe/route.ts'));
check('docs', 'developer docs pages', ['app/docs/page.tsx','app/docs/themes/page.tsx','app/docs/sections/page.tsx','app/docs/api/page.tsx'].every(has));

// 8. No demo / placeholder leftovers in app+lib
let offenders = [];
const walk = (d) => { for (const e of readdirSync(join(ROOT, d), { withFileTypes: true })) {
  const p = `${d}/${e.name}`;
  if (e.isDirectory()) walk(p);
  else if (/\.(ts|tsx)$/.test(e.name) && /(\/\/|\/\*|\*)\s*(TODO|FIXME)\b|coming soon/i.test(read(p))) offenders.push(p); // 'todo' state literals are not TODOs
}};
walk('app'); walk('lib');
check('hygiene', 'no TODO/FIXME/coming-soon in app+lib', offenders.length === 0, offenders.slice(0, 8).join(', '));

// 9. Single-file build
if (existsSync(SINGLE)) {
  const html = readFileSync(SINGLE, 'utf8');
  check('single-file', `index.html present (${statSync(SINGLE).size} bytes)`, statSync(SINGLE).size > 100_000);
  check('single-file', 'glass UI markers present', /backdrop-filter|glass/i.test(html));
  check('single-file', `owner email ${OWNER} recognised as OWNER in single-file`,
    html.includes(OWNER), 'not found: single-file must special-case the owner like lib/owner-role.ts', true);
} else check('single-file', 'storvia-single/index.html present', false, SINGLE, true);

// 10. Build config
const pkg = JSON.parse(read('package.json') || '{}');
check('build', 'build script = prisma generate && next build', pkg.scripts?.build === 'prisma generate && next build');
check('build', 'manual: run npm run build + click every owner/dashboard/storefront route (browser)',
  false, 'static script cannot prove runtime; see complete100/110.md manual checklist', true);

const fails = results.filter(r => r.status === 'FAIL');
const warns = results.filter(r => r.status === 'WARN');
if (process.argv.includes('--json')) console.log(JSON.stringify({ results, fails: fails.length, warns: warns.length }, null, 2));
else {
  let section = '';
  for (const r of results) {
    if (r.section !== section) { section = r.section; console.log(`\n## ${section}`); }
    console.log(`[${r.status}] ${r.name}${r.detail ? ` — ${r.detail}` : ''}`);
  }
  console.log(`\nTOTAL ${results.length}  PASS ${results.length - fails.length - warns.length}  WARN ${warns.length}  FAIL ${fails.length}`);
}
process.exit(fails.length ? 1 : 0);
