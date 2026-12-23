export const meta = { name: "storvia-complete1000", description: "1000 agents audit+fix Storvia everything user POV Dec 23 2026", phases: ["audit1000","integrate","verify"] };
const AREAS = [
"homepage hero","homepage menu mobile","homepage features bento","homepage themes showcase","homepage pricing","homepage faq newsletter footer","homepage animations performance",
"login page","signup page","otp verify flow","forgot reset password","owner-login separate","onboarding store step","onboarding theme step","onboarding launch success",
"seller sidebar nav","seller dashboard home","seller products list","seller product create edit","seller orders list detail","seller customers","seller discounts","seller collections","seller gift cards","seller analytics","seller settings store","seller shipping tax","seller menus header footer","seller pages policies","seller domains","seller staff",
"theme editor layout rail","theme editor drag drop","theme editor inspector","theme editor add section picker","theme editor custom AI section","theme editor theme library","theme editor custom theme upload","theme update available flow","theme Minimal","theme Bold","theme Elegant","theme Fresh","theme Dark Luxe","theme Rose","theme demo products","theme featured homepage images",
"storefront header nav","storefront hero sections","storefront shop grid filters","storefront product page","storefront cart drawer","storefront checkout COD","storefront order tracking","storefront search","storefront account wishlist","storefront newsletter footer","storefront mobile 390",
"apps marketplace install","apps reviews wishlist","apps loyalty countdown","apps whatsapp sticky bar","pixels meta tiktok ga4","shopify theme import","developer docs","blog public list post","faq support pages",
"owner sidebar nav","owner overview kpi","owner analytics charts","owner revenue","owner users manage","owner stores manage","owner all orders","owner all products","owner plans pricing assign","owner apps catalogue","owner themes default edit","owner announcements","owner blog manager","owner newsletter campaigns","owner subscribers","owner support tickets","owner activity audit","owner settings platform","owner cmd-k search","owner notifications",
"custom dropdown component","status pills badges","tables all panels","forms inputs validation","modals drawers toasts","buttons lime green texture","logo Option5 everywhere favicon","light glass consistency","typography spacing minimal text","broken images links audit","empty loading error states","accessibility keyboard focus","security authz api","performance bundle images","seo metadata sitemap","api error handling","database prisma integrity","email smtp otp templates","csv export","mobile seller panel","mobile owner panel"
];
const LENSES = ["functionality dead buttons","user POV flow smoothness","mobile 390 layout","desktop layout polish","animations hover scroll","minimal text clarity","broken links images","forms validation errors","accessibility keyboard","performance code quality"];
phase("audit1000");
const jobs = [];
AREAS.forEach((a,ai)=>{ LENSES.forEach((l,li)=>{ jobs.push({a,l,n:ai*10+li+1}); }); });
const results = await parallel(jobs.map(j=>()=>agent(
`Audit agent ${j.n} of 1000 for Storvia (workspace/storvia, Next.js multi-user store platform, live storvia-tawny.vercel.app). Area: "${j.a}". Lens: "${j.l}".
Inspect ONLY relevant files quickly (grep/read). Rules: light white glass + lime, minimal text, no bottom pill menu, owner separate from seller, owner edits default themes only, new glossy S logo /logo.webp everywhere, dropdowns must open anchored below trigger.
Write SHORT fragment to workspace/storvia/complete1000/agent-${String(j.n).padStart(4,"0")}.md with: area, lens, up to 3 concrete findings (file:line), exact fix/patch instruction, severity. If area is already good, say so with evidence, do not invent work. DO NOT edit app code (integration phase does), do not touch birthday card, never secrets.
Return one line: severity + main finding.`,
{key:`c1000-${j.n}`,label:`${j.n} ${j.a} / ${j.l}`,phase:"audit1000",timeoutMs:900000})),{concurrency:25});
log(`audit done: ${results.filter(Boolean).length}/1000`);
phase("integrate");
const GROUPS = [
"homepage + public pages (app/page.tsx, home css, blog, faq, support, docs)",
"auth + onboarding (login, signup, otp, forgot, owner-login, onboarding)",
"seller dashboard core (dashboard home, products, orders, customers)",
"seller extras (discounts, collections, gift cards, analytics, settings, menus, domains, staff)",
"theme editor (drag drop, inspector, sections, custom AI, library, update flow)",
"6 themes + demo products + featured images",
"storefront + cart + checkout COD + tracking + search",
"apps + pixels + shopify import",
"owner panel core (overview, analytics, revenue, users, stores, all orders/products)",
"owner extras (plans, apps/themes catalogue, announcements, blog manager, newsletter, support, activity, settings, cmd-k, notifications)",
"shared UI (dropdown component anchored open, pills, tables, forms, modals, toasts, buttons, logo, glass, typography)",
"quality (security authz, api errors, prisma, email templates, seo, performance, accessibility, broken links/images, mobile panels)"
];
const integResults = [];
for (let g=0; g<GROUPS.length; g++){
  const r = await agent(
`Integration agent ${g+1}/${GROUPS.length} for Storvia workspace/storvia. Group: ${GROUPS[g]}.
Read relevant fragments in workspace/storvia/complete1000/agent-*.md (grep your area keywords; 1000 fragments from audit). Apply REAL fixes only: highest severity concrete bugs, dead buttons, broken links/images, dropdown anchoring, mobile overflow, minimal-text violations. Skip vague/duplicated/already-good. Edit code carefully, keep light glass+lime, no bottom pill, owner/seller separation, logo /logo.webp.
After edits run: npx tsc --noEmit (fix your errors; note pre-existing if any). Do NOT push yet. Do NOT touch birthday card, never secrets.
Return: files changed list + fixes applied + tsc result.`,
{key:`c1000-integrate-${g+1}`,label:`integrate ${GROUPS[g]}`,phase:"integrate",timeoutMs:3600000});
  integResults.push(String(r).slice(0,2000));
  log(`integrate ${g+1}/${GROUPS.length} done`);
}
phase("verify");
const verify = await agent(
`Final verify+ship agent for Storvia workspace/storvia (live https://storvia-tawny.vercel.app, GitHub muzammilo8921/storvia).
1) npm run build (if prisma generate network fails locally, npx next build; report honestly). Fix build errors from integration.
2) Start prod server locally if possible, screenshot homepage desktop+mobile 390, owner-login, signup, blog, one storefront if exists, open dropdown state; save workspace/storvia/complete1000/shots/*.png. Check no horizontal overflow mobile.
3) Push changed UTF-8 files to GitHub muzammilo8921/storvia main via GitHub connector snapshot push (binary via assets-b64 .b64 existing decode script). Exclude node_modules/.next/.env*/fragments complete1000/agent-*.md/logo-options.
4) Wait Vercel deploy, curl live: /, /owner-login, /blog, /signup, /logo.webp all 200; a storefront /s/<slug> if known.
Return commit, build result, live codes, screenshot paths, honest gaps. Never secrets.`,
{key:"c1000-verify",label:"build push live verify",phase:"verify",timeoutMs:3600000});
return {message:`1000 audit agents: ${results.filter(Boolean).length}/1000 returned. Integration groups: ${integResults.length}.`, integResults, verify:String(verify).slice(0,4000)};
