# Storvia — make it LIVE for free

Storvia is Next.js + Prisma + **SQLite**. That one fact decides the host:

| Route | Free? | Works as-is? | Catch |
|---|---|---|---|
| **Render** (recommended now) | Yes, free web service | **Yes — zero code change** | Sleeps after ~15 min idle (first visit ~30–60s wake); SQLite file is **wiped on every redeploy/restart** |
| Vercel + Neon Postgres | Yes | No — needs DB switch | Vercel filesystem is read-only/ephemeral, SQLite cannot live there. Switch Prisma provider to `postgresql`, use Neon free Postgres. No sleep, data permanent. Best long-term free route. |
| Vercel + Turso | Yes | No — needs adapter | Turso is SQLite-compatible but Prisma needs the libSQL driver adapter + code changes. |
| GitHub Pages | Yes | **No** | Static files only — no server, no database, no login. GitHub's job here is only to *hold the code* that Render/Vercel deploy from. |

**Plan: GitHub (code) → Render free (live today, as-is) → later Vercel + Neon (permanent data, no sleep) when real users/orders matter.**

---

## Route A — Render free (live today, recommended)

### 1. Put the code on GitHub
Create a **private** repo named `storvia` on github.com, then from this folder:

```bash
git init
git add .
git commit -m "Storvia"
git branch -M main
git remote add origin https://github.com/<your-username>/storvia.git
git push -u origin main
```

`.gitignore` already excludes `node_modules`, `.next`, all `.env*` (except
`.env.example`) and `*.db` — **no secrets or database go to GitHub.**

### 2. Deploy on Render
1. render.com → sign up with GitHub (free).
2. **New → Blueprint** → select the `storvia` repo → Render reads
   `render.yaml` in this folder and creates the free web service.
3. It asks for the `sync: false` env vars (SMTP etc.) — fill or leave blank
   for now, click **Apply**. First build takes a few minutes.
4. Live URL appears: `https://storvia.onrender.com` (name may get a suffix).
5. Set `NEXT_PUBLIC_APP_URL` in Render → Environment to that URL, save
   (triggers a redeploy).
6. Sign up on the live site with the owner email — that account is
   automatically OWNER. Create your store, done.

Every future `git push` auto-deploys.

### What render.yaml runs
- Build: `npm install && npx prisma generate && npx prisma db push && npm run build`
- Start: `npx prisma db push && npm run start -- -p $PORT`
  (db push at start recreates tables after the free disk is wiped)

### Free-plan limits — read this
- **Sleeps** after ~15 minutes with no visitors; next visitor waits
  ~30–60 seconds. 750 free hours/month.
- **SQLite data is ephemeral**: users, stores, products and orders are
  **deleted on every redeploy and restart**. Perfect for showing/demo/first
  testers — do NOT rely on it for real orders yet.
- Fix later with Route B (permanent free Postgres) or Render's paid disk/Postgres.

---

## Route B — Vercel + Neon Postgres (permanent free, needs small change)

1. neon.tech → free project → copy the Postgres connection string.
2. In `prisma/schema.prisma` change `provider = "sqlite"` → `"postgresql"`.
   (SQLite-specific bits to check: none expected — schema uses plain types;
   run `npx prisma db push` against Neon once to create tables.)
3. vercel.com → sign up with GitHub → **Add New → Project** → import repo
   (`vercel.json` here already sets the build command).
4. Add the env vars below with `DATABASE_URL` = Neon string. Deploy.
5. No sleep, data permanent, free. This is the route to graduate to.

---

## Environment variables (exact list the code uses)

| Variable | Required | Value |
|---|---|---|
| `DATABASE_URL` | ✅ | Render: `file:./dev.db` · Neon: `postgresql://…` |
| `AUTH_SECRET` | ✅ prod (32+ chars, app refuses to run without it) | Render generates it via render.yaml; elsewhere any long random string |
| `OWNER_EMAIL` | Recommended | `muzammilhussain7143@gmail.com` (also hardcoded as fallback in code) |
| `SMTP_HOST` | For real email | `smtp.gmail.com` |
| `SMTP_PORT` | For real email | `587` |
| `SMTP_USER` | For real email | your Gmail address |
| `SMTP_PASS` | For real email | Gmail **App Password** (16 chars, myaccount.google.com/apppasswords) — never your Gmail password, never commit it |
| `SMTP_FROM` | For real email | `Storvia <your@gmail.com>` |
| `CRON_SECRET` | Optional (16+ chars) | Enables `/api/cron/abandoned-cart`; endpoint stays disabled without it. Render generates it. |
| `NEXT_PUBLIC_APP_URL` | Recommended | Live URL, e.g. `https://storvia.onrender.com` |
| `APP_URL` / `NEXT_PUBLIC_SITE_URL` / `NEXT_PUBLIC_URL` | Optional | Fallbacks the code also checks; setting `NEXT_PUBLIC_APP_URL` is enough |
| `NEXT_PUBLIC_PLATFORM_DOMAIN`, `STORVIA_CNAME_TARGET` | Optional | Only for custom-domain storefronts later |
| `TRUST_PROXY` | Leave unset | Only set `0` if exposed with no proxy; Render/Vercel sit behind a proxy |
| `PORT` | Automatic | Set by Render; start script uses `-p $PORT` |

Without SMTP the site still runs, but OTP/newsletter email cannot be
delivered to real users — set SMTP before inviting signups.

## Secrets safety
- `.env`, `.env.local` are gitignored; only `.env.example` (placeholders) is committed.
- Set real secrets only in the Render/Vercel dashboard.
- Rotate the Gmail App Password that was once pasted in chat before going live.
