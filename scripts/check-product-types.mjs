// Product-types pure-helper checks (no test runner in repo).
// Run: node scripts/check-product-types.mjs
import {execSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const out = mkdtempSync(join(tmpdir(), 'sv-pt-'));
execSync(`./node_modules/.bin/tsc lib/product-types.ts --outDir ${out} --module commonjs --target es2022 --skipLibCheck`, {stdio: 'inherit'});
writeFileSync(join(out, 'run.mjs'), `
import {addInterval, planPrice, bundleAvailability, preorderSplit, isPreorder, normalizeKind} from '${out}/product-types.js';
let n = 0; const eq = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(m + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b)); };
eq(addInterval(new Date('2026-01-31T00:00:00Z'), 'month', 1).toISOString().slice(0,10), '2026-02-28', 'month clamp');
eq(addInterval(new Date('2024-01-31T00:00:00Z'), 'month', 1).toISOString().slice(0,10), '2024-02-29', 'leap clamp');
eq(addInterval(new Date('2026-02-28T00:00:00Z'), 'month', 1).toISOString().slice(0,10), '2026-03-28', 'no drift back');
eq(addInterval(new Date('2024-02-29T00:00:00Z'), 'year', 1).toISOString().slice(0,10), '2025-02-28', 'year clamp');
eq(addInterval(new Date('2026-12-24T00:00:00Z'), 'week', 2).toISOString().slice(0,10), '2027-01-07', 'weeks');
eq(planPrice(1000, 10), 900, 'plan price');
eq(planPrice(999, 15), 849.15, 'plan price rounding');
eq(planPrice(1000, 500), 100, 'discount capped 90');
eq(bundleAvailability([{qty:2,stock:10},{qty:1,stock:3}]), 3, 'bundle scarcest');
eq(bundleAvailability([{qty:2,stock:9}]), 4, 'bundle floor');
eq(bundleAvailability([]), 0, 'empty bundle');
eq(bundleAvailability([{qty:1,stock:0,trackStock:false}]), null, 'untracked unlimited');
eq(preorderSplit(1000, 30), {deposit:300, balance:700, percent:30}, 'deposit split');
eq(preorderSplit(1000, null), {deposit:1000, balance:0, percent:100}, 'full preorder');
eq(isPreorder({preorderReleaseAt:new Date(Date.now()+86400000)}), true, 'future preorder');
eq(isPreorder({preorderReleaseAt:new Date(Date.now()-86400000)}), false, 'released');
eq(normalizeKind('digital'), 'digital', 'kind');
eq(normalizeKind('nope'), 'physical', 'kind fallback');
console.log('product-types check:', n, 'PASS');
`);
execSync(`node ${join(out, 'run.mjs')}`, {stdio: 'inherit'});
