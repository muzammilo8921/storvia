#!/usr/bin/env node
/* i18n + accessibility helper checks (parity 09-D / 22-E / 24-C).
   Transpiles the pure TS libs with the project's TypeScript and asserts
   behaviour — no DB, no server. Run: node scripts/check-i18n.mjs */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');

function load(path) {
  const src = readFileSync(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: 'ES2022' } }).outputText;
  const m = { exports: {} };
  new Function('module', 'exports', 'require', js)(m, m.exports, require);
  return m.exports;
}
const i18n = load('../lib/i18n.ts');
const a11y = load('../lib/accessibility.ts');
let fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fail++; console.error(`FAIL ${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); }
  else console.log(`ok ${name}`);
};
const ok = (name, cond) => eq(name, !!cond, true);

eq('ur covers every en key', i18n.missingUrduKeys(), []);
ok('ur checkout is Urdu script', /[\u0600-\u06FF]/.test(i18n.t('checkout', 'ur')));
eq('interpolation en', i18n.t('onlyLeft', 'en', { n: 3 }), 'Only 3 left in stock');
ok('interpolation ur keeps number', i18n.t('onlyLeft', 'ur', { n: 3 }).includes('3'));
eq('dir ur', i18n.localeDir('ur'), 'rtl');
eq('dir en', i18n.localeDir('en'), 'ltr');
eq('default settings both languages', i18n.storeLanguageSettings({}),
  { languages: ['en', 'ur'], defaultLanguage: 'en' });
eq('junk languages filtered', i18n.storeLanguageSettings({ languages: ['fr', 'ur'], defaultLanguage: 'en' }),
  { languages: ['ur'], defaultLanguage: 'ur' });
eq('shopper choice wins', i18n.resolveStoreLocale('ur', {}), 'ur');
eq('unpublished choice falls back to store default',
  i18n.resolveStoreLocale('ur', { languages: ['en'], defaultLanguage: 'en' }), 'en');
eq('store default ur, no cookie',
  i18n.resolveStoreLocale(null, { languages: ['en', 'ur'], defaultLanguage: 'ur' }), 'ur');
eq('chrome default translates', i18n.translateChromeLabel('Track order', 'ur'), i18n.t('trackOrder', 'ur'));
eq('seller custom label untouched', i18n.translateChromeLabel('New Arrivals 🔥', 'ur'), 'New Arrivals 🔥');
ok('money PKR en', /1,299/.test(i18n.formatMoneyLocale(1299, 'Rs', 'en')));
ok('money unknown code never blank', i18n.formatMoneyLocale(5, 'XYZ', 'en').includes('XYZ'));
ok('date invalid empty', i18n.formatDate('nope', 'ur') === '');
ok('number ur formats', i18n.formatNumber(1299, 'ur').length > 0);

eq('contrast black/white 21', Math.round(a11y.contrastRatio('#000000', '#ffffff')), 21);
ok('meetsAA black on white', a11y.meetsAA('#111827', '#ffffff'));
ok('fails AA light grey on white', !a11y.meetsAA('#d1d5db', '#ffffff'));
ok('warning only when failing',
  a11y.contrastWarning('#111827', '#ffffff') === null && !!a11y.contrastWarning('#d1d5db', '#ffffff'));

if (fail) { console.error(`${fail} check(s) failed`); process.exit(1); }
console.log('All i18n/accessibility checks passed.');
