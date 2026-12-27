# Storvia

Your own store platform. Landing page, email OTP signup/login,
store onboarding, full dashboard (products, variants, collections, orders, customers,
discounts, gift cards, newsletter + campaigns, pages/blog, reviews, theme editor with live
preview, settings, staff), and a themed storefront (sections home, shop search/filter/sort,
product + reviews, cart, checkout with discount/gift card, order tracking).
Checkout payments: COD + bank transfer live; Safepay + PayFast hosted checkout live
when the seller connects complete keys (Pakistan; cards + JazzCash/Easypaisa/Raast on
their hosted pages when the merchant account enables them; PayFast PKR only, Safepay
PKR/USD); Stripe hosted checkout for supported-country sellers (not Pakistan).
Direct JazzCash/Easypaisa/Raast adapters are keys-saved only, not live. Credentials
are AES-256-GCM encrypted, never returned to the browser; orders/plans change only
from signed, idempotent webhooks. Owner plan billing: Stripe only (Owner → Settings →
Payments); sellers connect their own checkout providers per country in their panel.
Also: markets (per-country currency/shipping/payments), custom domains, shipping zones,
email templates, header/footer + menu editors, analytics (funnel/cohorts), customer
accounts, support tickets. All features on all plans; free = 1-month trial, then paid.

Also included: **Owner Portal** (`/owner`, super-admin for the platform owner: all users/stores,
suspend/activate/delete, plans, announcements, platform newsletter, system settings, activity log),
**Apps marketplace** (install/uninstall really turns features on/off: reviews, wishlist, loyalty,
abandoned-cart email, free-shipping bar, recently viewed, countdown, WhatsApp, back-in-stock, sticky buy),
**Pixel connect** (Meta / TikTok / GA4 / GTM per store, Purchase event on confirmation),
**9 full themes** + custom section builder (sanitized HTML + scoped CSS) + **Shopify theme .zip import**
(converts sections/settings/colors; Liquid itself cannot run), CSV exports, and
**Developer Docs** at `/docs` + developer blog post at `/blog`.

**Light glass panels:** owner portal + seller dashboard use a light warm blurred background, frosted white glass sidebar/cards, lime-green accent, dark text and pill nav items (no dark background image in panels).

Stack: Next.js 15 + TypeScript + Prisma + PostgreSQL. Logo: `public/logo.webp`.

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
5. Click **Start free month** → sign up. In production the email code is never
   shown on screen; locally (development only) it may be printed in the terminal.
6. Create your store, open the dashboard,
   then **View store** to see your shop at `/s/your-store-name`.

To stop: press `Ctrl + C` in the terminal. To run again later: `npm run dev`.

Production build check: `npm run build` then `npm start`.

## Real OTP + newsletter email (Gmail SMTP)

1. In your Google account, turn on **2-Step Verification**, then create an **App Password**
   (Google Account → Security → App passwords). You get a 16-character password.
2. Put these in `.env.local` in this folder (never share this file or commit it; `.gitignore` already covers it). Owner identity comes only from `OWNER_EMAIL` in env — there is no hardcoded owner address, and if it is unset owner login/setup are disabled (fail closed):

```ini
DATABASE_URL="postgresql://user:password@host:5432/storvia"
AUTH_SECRET="paste-a-long-random-secret-here-at-least-32-chars"
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="587"
SMTP_USER="your-email@example.com"
SMTP_PASS="your-16-char-app-password"
SMTP_FROM="Storvia <your-email@example.com>"
OWNER_EMAIL="you@example.com"
# One-time only, for first owner setup at /owner-login (32+ random chars).
# Remove it from env after setup; it stops working once the owner is verified.
OWNER_BOOTSTRAP_TOKEN=""
```

3. First owner setup: open `/owner-login`, choose **Set up owner**, enter the owner email, a password you set, and the `OWNER_BOOTSTRAP_TOKEN` value, then enter the emailed code. After that, remove `OWNER_BOOTSTRAP_TOKEN` from env and just log in normally.
4. Sender domain: `SMTP_FROM` must be the `SMTP_USER` address (the app
   falls back to it otherwise); store mail likewise only sends From the
   seller login's own domain (Gmail/Outlook/Yahoo-style logins: exactly
   the login address), and the sender name cannot claim to be Storvia
   or an official/security/billing team — no sending as another brand.
   New stores get a starter discount seeded **inactive** with an
   unguessable suffix; the seller enables it deliberately in
   Dashboard → Discounts. (Its code is seller-side information —
   never advertise a predictable code to shoppers.)
5. Restart `npm run dev`. Now OTP codes, order confirmations, staff invites and
   newsletter campaigns are sent as real email. (In production the OTP is never shown on screen.)

## Go live (Vercel + Postgres)

Live hosting uses Postgres (the Prisma schema provider is `postgresql` — the
same locally and in production):

1. Create a free Postgres database (e.g. Neon or Supabase) and copy its connection string.
2. Push this folder to GitHub, import it in **Vercel**, and set environment variables there:
   `DATABASE_URL` (Postgres string), `AUTH_SECRET` (long random), `OWNER_EMAIL`, and the `SMTP_*` vars.
3. Deploy. The build runs `prisma generate` only — it never mutates the
   database. Create/update tables deliberately, once, from a trusted
   machine with `DATABASE_URL` set: `npm run db:sync` (back up first;
   schema changes can drop data).
4. Add your custom domain in Vercel → Settings → Domains.

## Notes

- **Trust:** Storvia will never ask for a password or login code by email,
  WhatsApp, call or support ticket. Before signing in, check the address
  bar spelling — lookalike sites copy the name/logo to steal codes. The
  official address is the one the owner publishes; a similar-looking
  `*.vercel.app` address is not proof it is Storvia.
- **Repo visibility:** this README and the code map the platform's routes
  and security design. Keep the repository private unless the owner
  deliberately decides to publish it.

- Passwords are bcrypt-hashed. OTP codes expire in 10 minutes; resends reuse
  the same code (30s between emails), wrong guesses are delayed and capped
  per code, and a fresh code is issued after expiry/use — there is no
  account lockout for asking again. Verification compares a hash; the
  resend copy is stored encrypted, never in plain text.
- Sessions are JWTs in an httpOnly cookie. `/dashboard` is protected by middleware.
- Cart is saved per store in the browser (localStorage). Orders/customers save to the database.
- Data lives in PostgreSQL via `DATABASE_URL` (back up the database to keep your data).
- Design/module specs used to build this are in `modules/`.
