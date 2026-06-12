# Security Audit — OWASP Top 10 (Task 11)

Audit date: 2026-06-12 · Scope: `apps/api` (NestJS backend), `apps/web` (Next.js frontend)

## Hardening measures in place

| Measure | Where |
|---|---|
| Rate limiting (10 req/min/IP on checkout) | `ThrottlerModule` in `app.module.ts`, `@Throttle` + `ThrottlerGuard` on `CheckoutController` |
| Security headers (helmet 8.x) | `main.ts` `app.use(helmet())` |
| CORS restricted to frontend origin | `main.ts` `enableCors({ origin: APP_BASE_URL, credentials: true })` |
| HTTPS enforcement in production | `main.ts` — `trust proxy` + 301 redirect when `x-forwarded-proto` is not https. Terminate TLS at the reverse proxy / load balancer. |
| Sanitized error responses | `common/filters/http-exception.filter.ts` — unhandled errors return generic 500; stack traces only go to server logs |
| Strict DTO validation | Global `ValidationPipe` with `whitelist`, `forbidNonWhitelisted`, `transform` |
| Per-ebook dynamic input validation | `buildZodSchema` (strict object, unknown keys rejected, 500-char hard cap per field) |
| Stripe idempotency keys | `checkout.service.ts` — `idempotencyKey: orderToken` on PaymentIntent creation |
| Webhook signature verification | `webhooks.service.ts` — `stripe.webhooks.constructEvent` with raw body on every event |

## OWASP Top 10 findings

1. **Injection** — Mitigated. All inputs validated via class-validator DTOs plus per-ebook Zod schemas (strict, unknown keys rejected). Database access goes through TypeORM parameterized queries. PDF variables are written with pdf-lib `setText` (no template/script evaluation).
2. **Broken Authentication** — N/A by design. Guest checkout; no accounts or sessions. Order access is via a random 128-bit `orderToken` (crypto.randomBytes(16)), infeasible to brute-force, additionally shielded by rate limiting.
3. **Sensitive Data Exposure** — Mitigated. Card data never touches the backend (Stripe Elements client-side only). Receipts mask emails (`mask-email.ts`). Secrets live in env vars, not code. Error filter prevents internal detail leakage.
4. **XML External Entities** — N/A. No XML parsing anywhere.
5. **Broken Access Control** — Mitigated. `orders.service.ts` enforces order status, `downloadCount >= maxDownloads`, and link expiry (`ForbiddenException`) before issuing a signed URL. S3 objects are uploaded with `ACL: private`; access only via time-limited signed URLs.
6. **Security Misconfiguration** — Mitigated. Helmet headers, CORS restricted to `APP_BASE_URL` only, `forbidNonWhitelisted` rejects unexpected payload fields, HTTPS redirect in production.
7. **XSS** — Mitigated. Frontend is React/Next.js (auto-escaped JSX; no `dangerouslySetInnerHTML` in the codebase). Email templates use Handlebars `{{ }}` (auto-escaping; no `{{{ }}}` triple-stash anywhere).
8. **Insecure Deserialization** — N/A. JSON body parsing only; no object deserialization of untrusted classes.
9. **Components with Known Vulnerabilities** — `npm audit` (2026-06-12): 0 critical, 0 high. 3 moderate, all from one transitive advisory: `uuid` buffer bounds check (GHSA-w5hq-g745-h8pq) via `bull` → `@nestjs/bull`. No fix available upstream; the vulnerable code path (`v3/v5/v6` with caller-supplied `buf`) is not used by bull's job-ID generation (`v4()`), so risk is accepted. Re-check on dependency updates.
10. **Insufficient Logging & Monitoring** — Mitigated. NestJS `Logger` used across services (email, webhooks, PDF processing) and in the global exception filter (method, URL, status, stack). Future: forward to Sentry or similar.

## Deployment notes

- Run the API behind a TLS-terminating reverse proxy (the app trusts `x-forwarded-proto` from one hop).
- Keep the S3/R2 bucket private (no public read policy); the app never returns raw object keys.
- Set `NODE_ENV=production` so the HTTPS redirect is active.
