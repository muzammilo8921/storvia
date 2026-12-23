// Unit checks for FEATURE-PARITY §12 pure helpers (redirects/menus/content/seo).
// Run: npx tsc lib/redirects.ts lib/content.ts lib/seo.ts lib/site-url.ts lib/prisma.ts
//   --outDir /tmp/seo-test --module commonjs --target es2022 --moduleResolution node
//   --esModuleInterop --skipLibCheck --strict false
// then: node scripts/test-seo-content.mjs
import assert from 'node:assert';
process.env.DATABASE_URL ||= 'postgresql://u:p@localhost:5432/db';
const R = await import('/tmp/seo-test/redirects.js');
const C = await import('/tmp/seo-test/content.js');
const S = await import('/tmp/seo-test/seo.js');

// normalizePath
assert.equal(R.normalizePath('/Old-Page/'), '/old-page');
assert.equal(R.normalizePath('old//page?x=1#y'), '/old/page');
assert.equal(R.normalizePath('/s/mystore/pages/about', 'mystore'), '/pages/about');
assert.equal(R.normalizePath('https://example.com/Foo/'), '/foo');
assert.equal(R.normalizePath('/'), '/');
// shape validation
assert.equal(R.validateRedirectShape('/a', '/b', 301).ok, true);
assert.equal(R.validateRedirectShape('/a', 'https://x.com/y', 302).ok, true);
assert.equal(R.validateRedirectShape('/a', '/a', 301).ok, false);
assert.equal(R.validateRedirectShape('/checkout', '/b', 301).ok, false);
assert.equal(R.validateRedirectShape('/a', '/b', 307).ok, false);
assert.equal(R.validateRedirectShape('/', '/b', 301).ok, false);
// loops
const rows = [{ fromPath: '/a', toPath: '/b' }, { fromPath: '/b', toPath: '/c' }];
assert.equal(R.createsLoop(rows, '/c', '/a'), true);
assert.equal(R.createsLoop(rows, '/c', '/d'), false);
assert.equal(R.createsLoop(rows, '/x', 'https://x.com'), false);
// CSV round-trip + Shopify 2-column + row errors
const csv = R.redirectsToCsv([{ fromPath: '/a', toPath: '/b', statusCode: 301 }]);
assert.match(csv, /Redirect from,Redirect to,Status/);
const parsed = R.parseRedirectCsv(csv + '/old,/new\n/bad\n/x,/y,999\n');
assert.equal(parsed.rows.length, 2);
assert.equal(parsed.errors.length, 2);
// content visibility
const now = new Date('2026-12-24T00:00:00Z');
assert.equal(C.contentStatus({ published: false }, now), 'draft');
assert.equal(C.contentStatus({ published: true, publishAt: '2026-12-25' }, now), 'scheduled');
assert.equal(C.contentStatus({ published: true, publishAt: '2026-12-20' }, now), 'live');
assert.equal(C.isLive({ published: true }, now), true);
assert.equal(C.normalizeTags(' Sale, guides ,SALE,, '), 'sale, guides');
// canonical origin
assert.equal(S.storeCanonicalUrl({ slug: 'mystore', settingsObj: {} }, '/blog'),
  `${S.siteUrl()}/s/mystore/blog`);
assert.equal(S.storeCanonicalUrl(
  { slug: 'mystore', settingsObj: { customDomain: 'shop.example.com', domainStatus: 'verified' } }, '/blog'),
  'https://shop.example.com/blog');
assert.equal(S.storeCanonicalUrl(
  { slug: 'mystore', settingsObj: { customDomain: 'shop.example.com', domainStatus: 'pending' } }, '/'),
  `${S.siteUrl()}/s/mystore`);
// FAQ extraction
const faq = S.extractFaq('## Do you deliver?\nYes, nationwide.\n\n## COD available?\nYes, pay at door.');
assert.equal(faq.length, 2);
assert.equal(S.faqJsonLdForBody('## Only one?\nYes.'), null);
console.log('test-seo-content: all assertions passed');
