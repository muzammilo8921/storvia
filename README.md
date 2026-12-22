# Storvia

Your own store platform — like Shopify, but yours. Landing page, email OTP signup/login,
store onboarding, full dashboard (products, variants, collections, orders, customers,
discounts, gift cards, newsletter + campaigns, pages/blog, reviews, theme editor with live
preview, settings, staff), and a themed storefront (sections home, shop search/filter/sort,
product + reviews, cart, COD checkout with discount/gift card, order tracking).

Also included: **Owner Portal** (`/owner`, super-admin for the platform owner: all users/stores,
suspend/activate/delete, plans, announcements, platform newsletter, system settings, activity log),
**Apps marketplace** (install/uninstall really turns features on/off: reviews, wishlist, loyalty,
abandoned-cart email, free-shipping bar, recently viewed, countdown, WhatsApp, back-in-stock, sticky buy),
**Pixel connect** (Meta / TikTok / GA4 / GTM per store, Purchase event on confirmation),
**6 full themes** + custom section builder (sanitized HTML + scoped CSS) + **Shopify theme .zip import**
(converts sections/settings/colors; Liquid itself cannot run), CSV exports, and
**Developer Docs** at `/docs` + developer blog post at `/blog`.

**Light glass panels:** owner portal + seller dashboard use a light warm blurred background, frosted white glass sidebar/cards, lime-green accent, dark text and pill nav items (no dark background image in panels).

Stack: Next.js 15 + TypeScript + Prisma + SQLite. Logo: `public/logo.webp`.

## Run on your laptop (Windows)

1. Install **Node.js LTS** from https://nodejs.org (tick "Add to PATH"), then restart your terminal.
2. Open a terminal in this folder (`storvia`).
3. Run:

```bash
npm install
npx prisma db push
npm run dev
```

4. Open http://localhost:3000 in Chrome.
5. Click **Start free** → sign up. Without SMTP configured (see below), the OTP code is
   shown on the signup screen in dev mode and printed in the terminal — so local testing works.
6. Create your store (demo products are added automatically), open the dashboard,
   then **View store** to see your shop at `/s/your-store-name`. Try checkout with code `WELCOME10`.

To stop: press `Ctrl + C` in the terminal. To run again later: `npm run dev`.

Production build check: `npm run build` then `npm start`.

## Real OTP + newsletter email (Gmail SMTP)

1. In your Google account, turn on **2-Step Verification**, then create an **App Password**
   (Google Account → Security → App passwords). You get a 16-character password.
2. Put these in `.env.local` in this folder (never share this file or commit it; `.gitignore` already covers it). The platform owner is `muzammilhussain7143@gmail.com` — that account is always role OWNER (hardcoded fallback in `lib/owner-role.ts`, even if `OWNER_EMAIL` is unset) and can open `/owner`:

```ini
DATABASE_URL="file:./dev.db"
AUTH_SECRET="paste-a-long-random-secret-here-at-least-32-chars"
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="587"
SMTP_USER="your-email@gmail.com"
SMTP_PASS="your-16-char-app-password"
SMTP_FROM="Storvia <your-email@gmail.com>"
OWNER_EMAIL="muzammilhussain7143@gmail.com"
```

3. Restart `npm run dev`. Now OTP codes, order confirmations, staff invites and
   newsletter campaigns are sent as real email. (In production the OTP is never shown on screen.)

## Go live later (Vercel + Postgres)

SQLite is perfect on your laptop, but live hosting needs Postgres:

1. Create a free Postgres database (e.g. Neon or Supabase) and copy its connection string.
2. In `prisma/schema.prisma` change `provider = "sqlite"` to `provider = "postgresql"`.
3. Push this folder to GitHub, import it in **Vercel**, and set environment variables there:
   `DATABASE_URL` (Postgres string), `AUTH_SECRET` (long random), and the `SMTP_*` vars.
4. Deploy. Vercel runs `npm run build` (which runs `prisma generate`). Run
   `npx prisma db push` once against the live database to create tables.
5. Add your custom domain in Vercel → Settings → Domains.

## Notes

- Passwords are bcrypt-hashed; OTP codes are stored only as hashes (10-min expiry, max 5 tries).
- Sessions are JWTs in an httpOnly cookie. `/dashboard` is protected by middleware.
- Cart is saved per store in the browser (localStorage). Orders/customers save to the database.
- Data file: `prisma/dev.db` (back this up to keep your local data).
- Design/module specs used to build this are in `modules/`.
