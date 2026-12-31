# Storvia production ops (next142 audit32)

Honest limits first: Storvia runs free-tier Vercel + Prisma Postgres.
Several reel items are paid-infrastructure, not code. This doc names
what exists, what is manual, and what needs payment — nothing here
claims automation that does not exist.

## Backups
- Seller per-store export: Dashboard → export-all (password reauth,
  rate-limited, secrets stripped, truncation reported).
- Owner platform export: `POST /api/owner/backup` with `{password}`
  (owner session + reauth, 5/hour, audit-logged, checksum manifest,
  `X-Backup-Truncated` header). Manual download only.
- NOT automated: there is no scheduled backup job. Recommended, in
  order: (1) enable the database provider's point-in-time recovery /
  daily backups (paid on most providers — this is the real backup);
  (2) until then, owner downloads the platform backup weekly and
  stores it outside Vercel (e.g. encrypted drive); (3) test-restore
  quarterly using `verifyBackup`/`restorePlan` (lib/backup-manifest).
- A backup file contains customer/order PII. Treat it like a password.

## Rollback (Vercel)
1. Vercel dashboard → project → Deployments.
2. Find the last known-good deployment → `...` → Promote to Production
   (instant rollback, no rebuild).
3. Verify `GET /api/health` build hash equals that deployment's commit.
4. Database schema is NOT rolled back by this: additive/self-healing
   DDL only is the project rule, so old code runs on new schema.
   Destructive schema changes need a manual DB restore (provider PITR).
5. CLI equivalent: `vercel rollback` (needs Vercel login/token).

## Scaling / load balancing / Redis / queues (paid needs)
- Horizontal scaling + load balancing: Vercel serverless does this
  automatically per request; there is no server to balance. Limit is
  the free-tier function/DB connection budget, not code.
- Stateless: sessions are signed JWT cookies, rate limits that matter
  are DB-backed, uploads go to Blob/DB. In-memory caches/limiters are
  per-instance soft layers only, labelled as such.
- Redis: not available on the current free setup. App-level substitute
  in place: Cache-Control (private/no-store authed, SWR public/static),
  DB-backed shared rate limiting, bounded pagination. Paid need:
  Upstash Redis (free tier exists but needs an account + env wiring by
  the owner) for shared cache/locks if traffic outgrows DB buckets.
- Job queue: no queue service. Existing substitute: cron routes
  (`app/api/cron/*`) + EmailOutbox retries + webhook delivery table.
  Paid need: a real queue (e.g. Upstash QStash / Inngest) for
  at-least-once jobs with backoff beyond daily cron granularity.

## Observability
- Structured JSON logs via `lib/observability.ts` `logEvent()`
  (redacts secret keys, emails, bearer/sk_/whsec_ values). Visible in
  Vercel → Logs; drain to a provider on a paid plan for retention.
- `GET /api/health` returns build hash + per-instance latency
  p50/p95 (labelled scope), uptime, memory, circuit-breaker state.
  This is NOT platform-wide p95. Paid need for real APM/OpenTelemetry
  traces + alerting: e.g. Sentry / Axiom / Vercel Observability Plus.
- OpenTelemetry SDK is deliberately not bundled: without a collector
  endpoint it adds cold-start cost and exports nowhere. Add it when a
  collector account exists.

## Compression
`compress:true` in next.config (gzip from Next) and Vercel's edge
serves Brotli to browsers that accept it. No app code needed; verify
with `curl -H 'Accept-Encoding: br' -I <url>` → `content-encoding: br`
on the live deployment (cannot verify locally).
