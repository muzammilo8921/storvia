export const meta = { name: "storvia-platform", description: "30 parallel agents build Storvia multi-tenant commerce platform", phases: ["modules", "integrate", "qa"] };

const MODULES = [
"auth signup login password hashing sessions","email OTP send verify expiry rate limit","SMTP mailer nodemailer env config","store creation onboarding slug uniqueness","storefront home sections renderer","theme editor colors fonts sections add remove reorder","product CRUD variants inventory","collections CRUD","cart and checkout COD","orders management fulfilment status","customers management","discount codes","newsletter subscribe unsubscribe","newsletter campaign send via SMTP","pages and blog editor","dashboard analytics charts","settings store payments shipping taxes","staff roles permissions","image upload handling","search and filters storefront","reviews ratings","gift cards","abandoned checkout tracking","SEO meta sitemap robots","security headers CSRF validation zod","rate limiting brute force protection","landing page Storvia marketing pricing","admin UI design system sidebar","storefront UI design responsive","database schema Prisma relations indexes"
];

phase("modules");
const mods = await parallel(MODULES.map((m,i)=>()=>agent(
`You are agent ${i+1} of 30 building Storvia, a Shopify-like multi-tenant platform: Next.js 15 App Router + TypeScript + Prisma + SQLite (local laptop first, Postgres-ready), bcryptjs, jose JWT httpOnly cookie, nodemailer SMTP from env, zod validation. Your module: "${m}".
Write ready-to-integrate TypeScript code + schema notes for ONLY this module to workspace/storvia/modules/${String(i+1).padStart(2,"0")}.md via muse.write. Secure by default: owner checks on every store-scoped query, hashed OTP/passwords, no secrets in code. Max ~220 lines. Return one line.`,
{key:`mod-${i+1}`,label:m,phase:"modules",timeoutMs:900000})),{concurrency:15});
log(`modules done ${mods.filter(Boolean).length}/30`);

phase("integrate");
const built = await agent(
`You are the integration agent for Storvia in workspace/storvia/ (logo already at public/logo.webp — use it in header, landing, auth pages, favicon). Read modules/*.md (30 files, skim all, read key ones fully).
Build a complete WORKING Next.js 15 + TypeScript + Prisma + SQLite app in workspace/storvia/:
- package.json with scripts dev/build/start/db:push, deps: next, react, react-dom, @prisma/client, bcryptjs, jose, nodemailer, zod; devDeps: prisma, typescript, @types/node, @types/react, @types/bcryptjs, @types/nodemailer.
- prisma/schema.prisma: User, Store(owner, slug unique, theme JSON, sections JSON), Product, Variant, Collection, Order, OrderItem, Customer, Discount, Subscriber, Page, BlogPost, Review, GiftCard, OtpCode(email, codeHash, purpose, expiresAt, attempts), Staff.
- Auth: signup with email OTP verification (6-digit, hashed, 10-min expiry, max 5 attempts, resend cooldown), login password + optional OTP login, logout, JWT httpOnly secure cookie, middleware protecting /dashboard.
- Mailer lib: nodemailer using SMTP_HOST/PORT/USER/PASS/FROM env; if SMTP not configured, log OTP to server console and return devOtp in API response ONLY when NODE_ENV=development so local testing works. .env.example + .env with DATABASE_URL=file:./dev.db and AUTH_SECRET placeholder. NEVER put real credentials.
- Landing page: Storvia hero with logo, features, pricing, newsletter subscribe form (working, saved to DB), footer.
- Onboarding: create store (name, slug auto, category), seeds demo products + default theme/sections.
- Dashboard /dashboard/[storeSlug]: overview KPIs+chart, products CRUD+variants, collections, orders list/detail/status, customers, discounts, gift cards, newsletter subscribers + send campaign via SMTP, pages/blog, theme editor (colors, fonts, announcement, hero text/image, sections add/remove/reorder/toggle with live preview), settings (store, shipping, taxes, payments COD toggle), staff invite by email+role.
- Storefront /s/[storeSlug]: themed home rendering sections in order, shop grid search/filter/sort, product page variants/reviews, cart (localStorage per store), checkout (COD, discount code, gift card), order confirmation, newsletter subscribe, pages/blog, order tracking by order number+email.
- Security: zod on all inputs, owner/staff authorization on every dashboard API, rate limit OTP/login, security headers in next.config, passwords/OTPs hashed, no user enumeration on OTP request.
- Clean refined UI, one-word labels, SVG icons no emoji, responsive.
- README.md: laptop run steps (install Node LTS, npm install, npx prisma db push, npm run dev, open localhost:3000), how to add his Gmail SMTP app password in .env for real OTP/newsletter mail, how to go live later (Vercel + Postgres).
Then actually run: cd workspace/storvia && npm install && npx prisma generate && npx prisma db push && npm run build. Fix errors until build passes. Report file count, build result, and any feature gaps honestly.`,
{key:"integrate",label:"integrate Storvia",phase:"integrate",timeoutMs:3600000});

phase("qa");
const qa = await parallel([1,2,3].map(n=>()=>agent(
`QA agent ${n} for Storvia at workspace/storvia/. Slice ${n}: (1) auth/OTP/security: hashed codes, expiry, attempts, owner checks, protected routes; (2) store creation, dashboard CRUD, theme/sections editor saving; (3) storefront, cart, checkout, newsletter, build health. Inspect code, fix small bugs with muse.edit, run npx tsc --noEmit if feasible. Report issues, fixes, remaining gaps.`,
{key:`qa-${n}`,label:`qa ${n}`,phase:"qa",timeoutMs:1800000})),{concurrency:3});

return {message:"Storvia build finished", built:String(built).slice(0,2500), qa:qa.filter(Boolean).map(q=>String(q).slice(0,900))};
