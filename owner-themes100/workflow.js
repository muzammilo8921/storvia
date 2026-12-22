export const meta = { name: "storvia-owner-themes-100", description: "100 agents: separate owner login + 6 full professional themes", phases: ["fanout"] };
const themes = ["minimal","bold","elegant","fresh","luxe","rose"];
const aspects = ["hero","header-nav","categories","featured-products","banner","testimonials","newsletter-footer","animations","mobile","typography-color","cards-buttons","qa-polish"];
const ownerAspects = ["auth-route","setup-otp","page-design","form-ux","redirects","security","footer-link","mobile","animations","error-states","session","rate-limit","accessibility","copy-minimal","qa-tests","integration-notes"];
const qaAspects = ["storefront-render","theme-editor-preview","custom-sections","broken-images","mobile-overflow","no-bottom-pill","build-check","owner-flow","seller-login-unchanged","seo-meta","performance","final-checklist"];
const jobs = [];
themes.forEach(t => aspects.forEach(a => jobs.push({kind:"theme", theme:t, aspect:a, file:`workspace/storvia/owner-themes100/theme-${t}-${a}.css`})));
ownerAspects.forEach(a => jobs.push({kind:"owner", aspect:a, file:`workspace/storvia/owner-themes100/owner-${a}.md`}));
qaAspects.forEach(a => jobs.push({kind:"qa", aspect:a, file:`workspace/storvia/owner-themes100/qa-${a}.md`}));
log(`Total agents: ${jobs.length}`);
phase("fanout");
const results = await parallel(jobs.map((j,i) => () => agent(
`You are agent ${i+1}/100 for Storvia (~/workspace/storvia, Next.js). User Muzammil: owner login completely separate (/owner-login -> directly sidebar /owner dashboard, first-time owner setup with OWNER_EMAIL + password he sets + email OTP, never hardcode password, non-owner rejected), and 6 storefront themes (minimal,bold,elegant,fresh,luxe,rose) rebuilt as FULL professional full-page themes: header, hero, categories, featured products, banner, testimonials, newsletter, footer; all equally complete, different look, full animations (scroll reveal, hover, marquee, parallax-lite, stagger), minimal text, existing public/ images only (e.g. /themes/<key>.webp, /products/*.webp), mobile perfect, NO bottom pill menu. Light white glass panels stay; owner login premium but light.
YOUR JOB: kind=${j.kind} ${j.theme?("theme="+j.theme):""} aspect=${j.aspect}.
Write ONLY this one file: ${j.file} (use muse.write, create dirs via exec mkdir -p if needed). ${j.kind==="theme" ? `It must be production-ready CSS scoped under .theme-${j.theme} targeting real storefront selectors (.sv-storefront, .header, .nav, .sv-store-home, .product-card, .product-body, .footer, .btn, section, h1/h2, .grid, .card, .muted, .pill, input) plus new full-theme classes .ft-hero,.ft-marquee,.ft-cats,.ft-banner,.ft-quotes,.ft-news,.ft-reveal if useful. Focus ONLY on aspect "${j.aspect}" for theme "${j.theme}", professional, animated, responsive, no global * resets, no bottom pill. 80-200 lines.` : `Write concise implementable notes/code snippets for aspect "${j.aspect}" (exact files/routes/selectors in this repo; check repo quickly with exec grep if needed). No secrets/passwords. 40-120 lines.`}
Do NOT edit any other file. Do NOT run build. Return one short line: file written + key idea.`,
{key:`job-${i+1}-${j.kind}-${j.theme||""}-${j.aspect}`, label:`${i+1} ${j.kind} ${j.theme||""} ${j.aspect}`, phase:"fanout", timeoutMs:600000}
)), {concurrency: 25});
const ok = results.filter(Boolean).length;
return `100-agent fanout done: ${ok}/${jobs.length} agents returned. Fragments in workspace/storvia/owner-themes100/.`;
