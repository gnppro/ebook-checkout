# Deployment & Operations Guide

This guide covers provisioning, deploying, smoke-testing, monitoring, and
recovering the ebook-checkout platform in production.

- **Backend** — NestJS API (`apps/api`)
- **Frontend** — Next.js app (`apps/web`)
- **Data** — PostgreSQL (orders/ebooks), Redis (Bull PDF queue + checkout cache)
- **External** — Stripe (payments), S3/R2 (PDF storage), Resend (email), Sentry
  (errors)

All environment variables are documented in
[`.env.production.template`](../.env.production.template).

---

## 1. Provision infrastructure

### 1.1 PostgreSQL

Use a managed service (Neon, Render, RDS, Supabase) or self-host. Create a
database `ebook_checkout` and an application role. Record host, port, user,
password, and database name for the `DATABASE_*` variables.

### 1.2 Redis

Provision managed Redis (Upstash, Render, ElastiCache). Record host/port for
`REDIS_HOST` / `REDIS_PORT`. The Bull queue and checkout-session cache both use
this instance.

### 1.3 Object storage (S3 or Cloudflare R2)

1. Create a **private** bucket (e.g. `ebook-pdfs-prod`).
2. **CORS** — allow `GET` from the frontend origin so the browser can download
   the signed URL:
   ```json
   [
     {
       "AllowedMethods": ["GET"],
       "AllowedOrigins": ["https://yourdomain.com"],
       "AllowedHeaders": ["*"],
       "MaxAgeSeconds": 3000
     }
   ]
   ```
3. **Lifecycle policy** — expire generated PDFs after 30 days to control cost
   (objects are addressed by order token and re-generatable on demand).
4. Create a scoped access key (S3 IAM user, or an R2 API token) with
   put/get/delete on this bucket only → `AWS_ACCESS_KEY_ID` /
   `AWS_SECRET_ACCESS_KEY`. For R2 also set `AWS_S3_ENDPOINT`.

### 1.4 Stripe (live mode)

1. Toggle the dashboard to **live mode**.
2. Copy the live secret key (`sk_live_...`) → `STRIPE_SECRET_KEY` and the live
   publishable key (`pk_live_...`) → `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
3. Webhook endpoint is configured in step 4 (after the API is reachable).

### 1.5 Resend & Sentry

- **Resend** — verify your sending domain, create an API key
  (`RESEND_API_KEY`), and set `EMAIL_FROM` to a verified sender.
- **Sentry** — create two projects (backend + frontend). Copy each DSN into
  `SENTRY_DSN` (API + web SSR) and `NEXT_PUBLIC_SENTRY_DSN` (browser). For
  source-map upload create an auth token → `SENTRY_AUTH_TOKEN`, and set
  `SENTRY_ORG` / `SENTRY_PROJECT`.

---

## 2. Database migrations & seed

Run from `apps/api` with the production `DATABASE_*` vars exported:

```bash
# Apply all pending migrations (schema is managed by TypeORM migrations;
# synchronize is disabled in production — never enable it).
npm run migration:run --workspace api

# Seed the initial ebook(s) and their PDF templates. Idempotent: skips if the
# slug already exists.
npm run seed --workspace api
```

Confirm the seed inserted the ebook and that its `pdfTemplatePath` points at a
template object that exists in your storage bucket.

---

## 3. Configure the Stripe webhook

After the backend is deployed and reachable (step 4):

1. Stripe Dashboard ▸ Developers ▸ Webhooks ▸ **Add endpoint**.
2. URL: `https://api.yourdomain.com/webhooks/stripe`.
3. Subscribe to at least `payment_intent.succeeded` (and
   `payment_intent.payment_failed` for observability).
4. Copy the signing secret (`whsec_...`) → `STRIPE_WEBHOOK_SECRET` and redeploy
   the API so it can verify signatures.

> The API uses the raw request body for signature verification (configured in
> `apps/api/src/main.ts`). Ensure no proxy strips or re-encodes the body.

---

## 4. Deploy the backend (NestJS)

Target: Railway, Render, Fly.io, or a VPS. Steps are platform-agnostic:

```bash
npm ci
npm run build --workspace api      # outputs apps/api/dist
node apps/api/dist/main.js         # or: npm run start:prod --workspace api
```

Checklist:

- Set **all** API variables from `.env.production.template`.
- Expose the port from `PORT` (most PaaS inject this automatically).
- Put the service behind TLS. The app trusts `x-forwarded-proto` and force-
  redirects HTTP→HTTPS when `NODE_ENV=production`.
- Set the health check path to `GET /health` (see §6).

## 5. Deploy the frontend (Next.js / Vercel)

1. Import the repo into Vercel; set the project root to `apps/web`.
2. Configure env vars: `NEXT_PUBLIC_API_BASE_URL`,
   `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN`,
   and (for source maps) `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN`.
3. Deploy. `next.config.js` wraps the build with `withSentryConfig`, which
   uploads source maps only when `SENTRY_AUTH_TOKEN` is present.
4. Point `APP_BASE_URL` (backend) at the deployed frontend origin so CORS and
   email links resolve.

---

## 6. Health checks & monitoring

### Health endpoint

`GET /health` returns:

```json
{
  "status": "ok",
  "timestamp": "2026-06-19T12:00:00.000Z",
  "version": "0.0.1",
  "checks": { "database": "ok", "redis": "ok" }
}
```

- Returns **200** when database and Redis are reachable, **503** otherwise.
- Excluded from rate limiting, safe to poll frequently.

### Uptime monitoring

Configure UptimeRobot (or Sentry Cron) to poll `https://api.yourdomain.com/health`
every 5 minutes. Alert on non-200 or timeout via email/Slack/PagerDuty.

### Error monitoring

Sentry captures backend 5xx/unhandled exceptions (via the global exception
filter) and frontend render/route errors. PII (emails, names, card data) is
scrubbed before events are sent. Verify after deploy by triggering a test error
and confirming it appears with PII redacted.

### Queue monitoring (optional)

To inspect the PDF queue, mount `bull-board` behind admin auth and point it at
the same Redis instance. Watch for jobs stuck in `failed` and for orders left
in `pdf_failed`.

---

## 7. Smoke test the live deploy

1. Visit `https://yourdomain.com/checkout`.
2. Complete a real purchase (live card, or a test card if still in test mode).
3. Verify the **receipt email** arrives.
4. Verify the **download-ready email** arrives within ~60s.
5. Download the PDF and confirm personalization is injected correctly.
6. Confirm the order page reaches "Your eBook is ready!".
7. Check `GET /health` returns 200 and Sentry shows no errors.

Automated coverage of this flow lives in `tests/e2e/` (Playwright). Run against
a staging stack with `npm run test:e2e`.

---

## 8. Rollback & incident response

### Rollback

- **Frontend** — promote the previous Vercel deployment (instant).
- **Backend** — redeploy the previous image/commit/tag.
- **Database** — migrations are forward-only; to revert the last one:
  `npm run migration:revert --workspace api`. Prefer restoring from a backup
  for data issues.

### Incident playbook

| Symptom | Action |
| --- | --- |
| Payments failing | Check Stripe Dashboard ▸ Logs; verify `STRIPE_SECRET_KEY` and webhook secret; confirm `/webhooks/stripe` returns 200. |
| Refund needed | Issue from Stripe Dashboard ▸ Payments. |
| PDFs not generating | Check Redis connectivity and the Bull queue; look for `pdf_failed` orders; inspect worker logs / Sentry. |
| Missing/corrupt PDF | Re-enqueue generation for the order; verify the S3 object and bucket lifecycle policy. |
| Emails not sending | Check Resend dashboard for bounces/suspensions; verify `RESEND_API_KEY` and verified domain. |
| DB outage | `/health` returns 503 and alerts fire; fail over or restore from the latest backup. |

### Backups

Enable automated daily PostgreSQL backups with point-in-time recovery on the
managed provider. Periodically test restoring into a scratch database.
