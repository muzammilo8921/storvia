// Slice D audit evidence (jan fails): FAQ duplicates, storefront
// loading-only/not-found, WhatsApp card length, feature-center counts.
// Run: node scripts/check-slice-d.mjs  (exit 1 on any failure)
import { readFileSync, existsSync } from 'node:fs';

let fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) fail++;
};

// FAQ: no duplicate questions in the single source of truth.
const faq = readFileSync('lib/faq.ts', 'utf8');
const qs = [...faq.matchAll(/q: '([^']+)'/g)].map(m => m[1].trim().toLowerCase());
check('faq questions unique', new Set(qs).size === qs.length, `${qs.length} questions`);
check('faq dedupe guard present', faq.includes('Duplicate guard'));

// Storefront SSR: no loading boundary may stream ahead of real HTML on
// root or SEO storefront routes; private routes keep skeletons.
for (const p of ['app/loading.tsx', 'app/s/[storeSlug]/loading.tsx',
  'app/s/[storeSlug]/shop/loading.tsx', 'app/s/[storeSlug]/product/[id]/loading.tsx',
  'app/s/[storeSlug]/collections/loading.tsx',
  'app/s/[storeSlug]/collections/[collectionSlug]/loading.tsx',
  'app/s/[storeSlug]/blog/loading.tsx', 'app/s/[storeSlug]/search/loading.tsx'])
  check(`no loading shell ${p}`, !existsSync(p) || readFileSync(p,'utf8').includes('return null'));
for (const p of ['app/dashboard/loading.tsx', 'app/owner/loading.tsx',
  'app/s/[storeSlug]/cart/loading.tsx', 'app/s/[storeSlug]/checkout/loading.tsx'])
  check(`skeleton kept ${p}`, existsSync(p));
check('invalid-slug 404 boundary exists', existsSync('app/s/not-found.tsx'));
check('in-store 404 boundary exists', existsSync('app/s/[storeSlug]/not-found.tsx'));

// WhatsApp card: collapsed by default, advanced controls nested.
const wa = readFileSync('components/whatsapp-settings.tsx', 'utf8');
check('whatsapp card collapsed by default', !/open=\{!initial\.number\}/.test(wa));
check('whatsapp advanced controls under More options', wa.includes('More options'));

// Feature center: counts, uniqueness, every Open route is a real page,
// and the honesty disclosure is present (index entries, not verified
// separate controls).
const cat = readFileSync('lib/features-catalog.ts', 'utf8');
const cats = [...cat.matchAll(/\{id:'([^']+)',label:'[^']+',icon:'[^']*',audience:'(\w+)',route:'([^']+)',items:\[([\s\S]*?)\]\}/g)];
let total = 0, seller = 0; const names = []; const routes = new Set();
for (const [, id, aud, route, items] of cats) {
  const pairs = [...items.matchAll(/\['([^']+)','([^']+)'\]|'([^']+)'/g)];
  check(`category ${id} has 40 entries`, pairs.length === 40, `${pairs.length}`);
  total += pairs.length; if (aud === 'seller') seller += pairs.length;
  routes.add(route);
  for (const [, a, b, c] of pairs) { names.push(a || c); if (b) routes.add(b); }
}
check('catalog total 1000 = 800 seller + 200 owner',
  total === 1000 && seller === 800, `${total} total, ${seller} seller`);
check('catalog names unique', new Set(names).size === names.length);
for (const r of routes) {
  const p = r.startsWith('/owner')
    ? `app${r.split('?')[0]}/page.tsx`
    : `app/dashboard/[storeSlug]/${r}/page.tsx`;
  check(`route exists ${r}`, existsSync(p), p);
}
check('catalog honesty disclosure present', cat.includes('NOT 1000 separately verified'));

console.log(fail ? `\n${fail} FAILURE(S)` : '\nALL PASS');
process.exit(fail ? 1 : 0);
