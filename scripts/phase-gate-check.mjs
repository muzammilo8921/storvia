#!/usr/bin/env node
// Storvia phase-gate check (Slice L) — dependency-free, read-only.
// Automated half of docs/PHASE-GATES.md:
//   1. Live URL status: public pages 200, protected routes redirect,
//      unknown store slug is a real 404, live homepage copy is clean.
//   2. Forbidden-copy grep over user-facing source (app/, components/, lib/):
//      "free forever", multiple-stores promises, COD-only claims.
//   3. Required copy: "Free first month" + one-store FAQ answer.
// Usage:
//   node scripts/phase-gate-check.mjs [--base https://storvia-tawny.vercel.app]
//                                     [--no-live] [--json] [--timeout 15000]
// Exit 1 on any FAIL. WARN = verify by hand (see docs/PHASE-GATES.md).
// Note: docs/ and scripts/ are intentionally NOT grepped — the gate docs
// and this script must be able to name the forbidden phrases.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const BASE = opt('--base',
  process.env.PHASE_GATE_BASE || process.env.NEXT_PUBLIC_APP_URL ||
  'https://storvia-tawny.vercel.app').replace(/\/$/, '');
const NO_LIVE = args.includes('--no-live');
const JSON_OUT = args.includes('--json');
const TIMEOUT = Number(opt('--timeout', '15000')) || 15000;

const results = [];
const check = (section, name, status, detail = '') =>
  results.push({ section, name, status, detail });
const pass = (s, n, d) => check(s, n, 'PASS', d);
const fail = (s, n, d) => check(s, n, 'FAIL', d);
const warn = (s, n, d) => check(s, n, 'WARN', d);

// ---------------------------------------------------------------- copy rules
// Each rule: promise-shaped pattern + why. A hit is excused when the same
// line clearly negates it ("No free-forever plan", "can own one store")
// or matches an explicit allowlist entry (legitimate feature wording).
const FORBIDDEN = [
  {
    id: 'free-forever',
    label: '"free forever" promise (rule: free first month, then paid)',
    re: /free[\s-]forever/i,
    negation: /\b(no|not|never|isn'?t|without)\b[^.]{0,30}free[\s-]forever/i,
    allow: [],
  },
  {
    id: 'multiple-stores',
    label: 'multiple-stores promise (rule: one account owns one store)',
    re: /\b(multiple|unlimited)\s+stores\b|\b(create|open|run|own|manage|launch|have|get)\s+(more\s+than\s+one|multiple|unlimited|many|several|two|three|as\s+many)\b[^.]{0,30}\bstores?\b|\bas\s+many\s+stores\s+as\b/i,
    negation: /\b(no|not|never|cannot|can'?t|only\s+one|one\s+store)\b/i,
    allow: [],
  },
  {
    id: 'cod-only',
    label: 'COD-only claim (rule: sellers add payment methods country-wise)',
    re: /\bCOD[\s-]only\b|\bonly\s+(cash\s+on\s+delivery|COD)\b|\bcash\s+on\s+delivery\s+only\b/i,
    negation: /\b(no|not|never|isn'?t)\b[^.]{0,30}\b(COD|cash\s+on\s+delivery)\b/i,
    // Legitimate seller feature: restrict COD to one country/market.
    allow: [/show\s+COD\s+only\s+in\s+one\s+country/i],
  },
];

function scanText(text, where, { skipComments = false } = {}) {
  const hits = [];
  const lines = text.split('\n');
  for (const rule of FORBIDDEN) {
    lines.forEach((line, i) => {
      // Comment-only lines are not user-facing copy (e.g. a code comment
      // about legacy "COD-only stores"); inline copy after code still scans.
      if (skipComments && /^\s*(\/\/|\/\*|\*|\{\/\*)/.test(line)) return;
      if (!rule.re.test(line)) return;
      if (rule.negation.test(line)) return;
      if (rule.allow.some((a) => a.test(line))) return;
      hits.push({ rule, where, line: i + 1, text: line.trim().slice(0, 160) });
    });
  }
  return hits;
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

// ------------------------------------------------------- 1. source copy grep
const sourceHits = [];
let filesScanned = 0;
for (const dir of ['app', 'components', 'lib']) {
  for (const file of walk(join(ROOT, dir))) {
    filesScanned++;
    sourceHits.push(...scanText(readFileSync(file, 'utf8'), relative(ROOT, file),
      { skipComments: true }));
  }
}
for (const rule of FORBIDDEN) {
  const hits = sourceHits.filter((h) => h.rule.id === rule.id);
  if (hits.length === 0) {
    pass('copy', `no ${rule.label}`, `${filesScanned} source files scanned`);
  } else {
    for (const h of hits)
      fail('copy', `${rule.label}`, `${h.where}:${h.line} — ${h.text}`);
  }
}

// Required copy (the honest version of the same promises).
const read = (p) => { try { return readFileSync(join(ROOT, p), 'utf8'); } catch { return ''; } };
if (/free first month/i.test(read('app/page.tsx')))
  pass('copy', 'required copy: "Free first month" on landing page');
else
  fail('copy', 'required copy: "Free first month" on landing page', 'not found in app/page.tsx');

if (/each account can own one store|each account owns one store|one store per account/i
    .test(read('lib/faq.ts') + read('app/page.tsx')))
  pass('copy', 'required copy: one-store rule stated (FAQ/landing)');
else
  fail('copy', 'required copy: one-store rule stated (FAQ/landing)',
    'no one-store statement found in lib/faq.ts or app/page.tsx');

// No demo store: starter/demo seeding must stay opt-in, never showcased.
if (/seedProducts[^;\n]*default\(false\)|off by default; no demo store/i
    .test(read('app/api/stores/route.ts')))
  pass('copy', 'no demo store: starter products opt-in only (off by default)');
else
  warn('copy', 'no demo store: starter products opt-in only',
    'could not confirm opt-in default in app/api/stores/route.ts — verify by hand');

// ------------------------------------------------------------ 2. live checks
async function fetchStatus(path, { redirect = 'follow' } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(BASE + path, {
      redirect,
      signal: ctrl.signal,
      headers: { 'user-agent': 'storvia-phase-gate-check' },
    });
    const body = redirect === 'follow' ? await res.text().catch(() => '') : '';
    return { status: res.status, location: res.headers.get('location') || '', body };
  } finally {
    clearTimeout(timer);
  }
}

if (NO_LIVE) {
  warn('live', 'live URL checks skipped (--no-live)',
    'run without --no-live before calling any live phase passed');
} else {
  const PUBLIC_PAGES = ['/', '/login', '/signup', '/owner-login', '/faq',
    '/docs', '/blog', '/terms', '/privacy', '/support'];
  let homeBody = '';
  for (const path of PUBLIC_PAGES) {
    try {
      const { status, body } = await fetchStatus(path);
      if (path === '/') homeBody = body;
      if (status === 200) pass('live', `GET ${path} → 200`, BASE + path);
      else fail('live', `GET ${path} → 200`, `got ${status} from ${BASE + path}`);
    } catch (e) {
      fail('live', `GET ${path} → 200`, `${BASE + path} unreachable: ${e.message}`);
    }
  }

  // Protected routes must bounce anonymous visitors to login, never render.
  for (const path of ['/dashboard', '/owner']) {
    try {
      const { status, location } = await fetchStatus(path, { redirect: 'manual' });
      if (status >= 300 && status < 400)
        pass('live', `GET ${path} redirects anonymous visitor`, `${status} → ${location}`);
      else if (status === 200)
        warn('live', `GET ${path} redirects anonymous visitor`,
          'got 200 — confirm by hand it is a login screen, not panel content');
      else
        fail('live', `GET ${path} redirects anonymous visitor`, `got ${status}`);
    } catch (e) {
      fail('live', `GET ${path} redirects anonymous visitor`, e.message);
    }
  }

  // Unknown store slug must be a real 404 (not loading-only, not 200).
  const slug = '/s/phase-gate-no-such-store-xyz';
  try {
    const { status } = await fetchStatus(slug);
    if (status === 404) pass('live', `GET ${slug} → 404`, 'unknown store is a real not-found');
    else fail('live', `GET ${slug} → 404`, `got ${status}`);
  } catch (e) {
    fail('live', `GET ${slug} → 404`, e.message);
  }

  // Forbidden copy in what visitors actually receive.
  if (homeBody) {
    const hits = scanText(homeBody.replace(/<[^>]+>/g, ' '), 'live homepage');
    if (hits.length === 0) pass('live', 'live homepage copy clean', BASE + '/');
    else for (const h of hits) fail('live', h.rule.label, `live homepage — ${h.text}`);
  } else {
    warn('live', 'live homepage copy clean', 'homepage body unavailable — verify by hand');
  }
}

// ------------------------------------------------------------------- report
const counts = { PASS: 0, WARN: 0, FAIL: 0 };
for (const r of results) counts[r.status]++;

if (JSON_OUT) {
  console.log(JSON.stringify({ base: BASE, counts, results }, null, 2));
} else {
  console.log(`Storvia phase-gate check — base ${BASE}${NO_LIVE ? ' (live skipped)' : ''}`);
  for (const r of results)
    console.log(`${r.status.padEnd(4)} [${r.section}] ${r.name}${r.detail ? ' — ' + r.detail : ''}`);
  console.log(`\n${counts.PASS} pass, ${counts.WARN} warn, ${counts.FAIL} fail`);
  if (counts.WARN) console.log('WARN = verify by hand and log evidence in docs/PHASE-GATES.md');
  if (counts.FAIL) console.log('FAIL = phase gate not passed; do not push/deploy on a red gate');
}
process.exit(counts.FAIL ? 1 : 0);
