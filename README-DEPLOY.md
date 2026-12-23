# Storvia — FREE live deployment (Vercel Hobby + Neon Postgres)

No card required. Render free now asks for payment, so use Vercel.

## Steps (one time, ~5 minutes)
1. Go to **https://vercel.com/new** and sign in with **GitHub** (muzammilo8921).
2. Import repository **`muzammilo8921/storvia`**. Framework: Next.js (auto-detected). Do not change build settings.
3. Open the project → **Storage** tab → **Create Database** → **Neon (Postgres)** → free plan → Connect to project. This automatically sets `DATABASE_URL` in the project.
4. Project → **Settings → Environment Variables**, add:
   - `AUTH_SECRET` = any long random string (32+ characters)
   - `OWNER_EMAIL` = your owner email (env-only; no hardcoded owner in code)
   - `OWNER_BOOTSTRAP_TOKEN` = 32+ random chars, one-time for first owner setup at `/owner-login` (remove after setup)
   - Optional for real email OTP/newsletter: `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASS` (Gmail App Password), `SMTP_FROM`
   - Optional: `CRON_SECRET` (16+ chars), `NEXT_PUBLIC_APP_URL` = live URL e.g. `https://storvia.vercel.app`
5. **Deployments → Redeploy** (or push a commit). The build runs `prisma db push`, creating all tables in Neon automatically.
6. Open the live URL, go to `/owner-login` → **Set up owner**, enter the owner email, set a password, enter the `OWNER_BOOTSTRAP_TOKEN`, then the emailed code. Remove `OWNER_BOOTSTRAP_TOKEN` from env afterwards. (Normal signup never grants OWNER.)

## Notes
- **Neon Postgres free tier**: permanent data, no wipe on redeploy.
- Vercel Hobby: free, no card; fair-use limits apply.
- Local dev: set `DATABASE_URL` to a Postgres URL in `.env.local`. If missing, build skips `db push` with a warning instead of failing.
- `render.yaml` remains but Render is no longer recommended (payment required).
