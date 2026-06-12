<context>
# Overview

**Dynamic AI+Human eBook Checkout with Stripe** is an end-to-end checkout experience that lets a buyer purchase a **dynamic eBook** — content co-created by AI and human authors — and personalize specific narrative details (character names, setting, dedication, etc.) before receiving a **customized PDF** delivered via email.

**Problem it solves:** Personalized books traditionally require manual production or account-heavy storefronts. This product delivers a truly personalized PDF automatically, within ~60 seconds of payment, with zero friction (guest checkout only — no account required).

**Who it's for:** Buyers who want to gift or own a personalized story (e.g., a children's book starring their child, a dedication to a loved one).

**Core value proposition:**
- The base eBook story is **pre-generated** by the AI+human authoring team.
- The buyer fills in **story variables** (e.g., protagonist name, city, pet name) before checkout.
- After successful payment the system **injects those variables into the master PDF** and delivers a personalized copy via email.
- Zero friction: **guest checkout only**, no account required.

**High-level flow:**

```
Landing / Product Page
  → Story Customization Form
    → Order Summary + Stripe Payment
      → PDF Personalization Job (background)
        → Email with download link + receipt
```

**Tech stack:** React · NestJS · Stripe · Tailwind CSS v4 · shadcn/ui · TypeORM · PostgreSQL · Redis (Bull) · S3/R2 object storage.

**Explicit non-goals (out of scope for v1):**
- User authentication, account management, or purchase history dashboards.
- Subscription billing or recurring payments.
- Multi-book cart / bundles (one book per checkout session).
- Discount codes / coupons.
- Admin CMS for editing eBook templates (separate system).
- Refund/dispute UI (handled manually via Stripe Dashboard).
- Apple Pay / Google Pay, localized pricing / multi-currency, analytics.

# Core Features

## 1. Three-Step Checkout Wizard (mobile-first)

**Step 1 — Story Customization Form**
- Form fields rendered dynamically from the eBook template's `variables` config (label, placeholder, validation rules: required, min/max length, allowed characters/pattern).
- **Live preview panel** (desktop sidebar / mobile accordion) shows a story excerpt with the buyer's values interpolated in real time.
- Validation on blur and on "Continue" using **Zod schemas generated at runtime** from the `EbookVariable[]` config, surfaced via **React Hook Form v7**.

**Step 2 — Order Review**
- Shows book cover thumbnail, title, list of personalization values, price, taxes (if applicable).
- Buyer enters their **email address** (used for receipt + download link delivery), validated with `z.string().email()`.
- "Edit Story Details" returns to Step 1 preserving all form state.
- "Proceed to Payment" calls `POST /checkout/session` and stores `clientSecret` + `orderToken`.

**Step 3 — Stripe Payment**
- Embedded **Stripe Elements** (`<PaymentElement />`) via `@stripe/react-stripe-js`, wrapped in `<Elements stripe={stripePromise} options={{ clientSecret }}>`.
- Total amount displayed plus a terms-of-service acknowledgment checkbox.
- On submit: `stripe.confirmPayment()` with `return_url` → `/order/:orderToken`.
- Inline error display (shadcn `<Alert variant="destructive">`); loading state prevents double-submit.

**Wizard state machine:**

```
IDLE → CUSTOMIZING → REVIEWING → PAYING → CONFIRMING
            ↑            │          │
            └── goBack ───┘          └─ failure → PAYING (error shown)
```

## 2. Order Confirmation & Tracking Page (`/order/:orderToken`)

- Shows order summary, buyer email (masked), and a status badge.
- **Polls `GET /orders/:orderToken` every 5 seconds** while processing; stops at terminal states (`pdf_ready` / `pdf_failed`).
- Status badges: `payment_confirmed` (blue, "Payment received — preparing PDF"), `pdf_processing` (yellow, "Personalizing your eBook…"), `pdf_ready` (green, "Your eBook is ready!"), `pdf_failed` (red, "Something went wrong — contact support").
- When ready: prominent "Download My eBook" button → `/download/:orderToken`; shows remaining download count and expiry date.
- Reachable any time within the validity window via the email link; expired tokens show "This link has expired. Contact support."

## 3. Secure Payments via Stripe Payment Intents

- `POST /checkout/session` creates a Stripe PaymentIntent, persists a transient CheckoutSession (Redis, 1 h TTL), and creates an Order record (`PENDING_PAYMENT`).
- `POST /webhooks/stripe` verifies the Stripe signature on every event, handles `payment_intent.succeeded` (mark `PAYMENT_CONFIRMED`, enqueue PDF job, send receipt email) and `payment_intent.payment_failed`.
- Idempotent webhook processing keyed on `stripePaymentIntentId`.

## 4. PDF Personalization Pipeline (background)

- Bull queue worker triggered by the payment webhook.
- Loads master PDF template from S3/R2, replaces `{{variable_name}}` placeholders (PDF form fields via **pdf-lib**: `setText`, `enableReadOnly`, then `form.flatten()`), uploads the personalized PDF, generates a **signed URL valid 7 days** (configurable), updates the order.
- System-injected variables added automatically: `{{purchaseDate}}`, `{{orderId}}` (last 8 chars), `{{buyerEmail}}`.
- Retry policy: 3 attempts, exponential backoff (5 s base); on exhaustion → `PDF_FAILED` + ops alert.
- Target: personalized PDF ready within **60 seconds** of payment confirmation.

## 5. Email Notifications

- **Receipt Email** (immediately after payment confirmation): order ID, items, amount, last 4 card digits (from Stripe), date, tracking link, note that the download email is coming.
- **Download Ready Email** (after PDF generation): personalized greeting (first story variable if available), large "Download My eBook" CTA → `/download/:orderToken`, expiry/limit notice, tracking link.
- Provider: Resend (recommended) or AWS SES / Nodemailer + SMTP; Handlebars `.hbs` templates compiled server-side; DKIM/SPF-verified from address.

## 6. Controlled Downloads

- `GET /download/:orderToken` validates eligibility (status `pdf_ready`, `downloadCount < maxDownloads`, signed URL not expired), increments `downloadCount`, and 302-redirects to the signed S3/R2 URL.
- Up to **10 downloads** (configurable) within the **7-day** validity window.
- 403 on limit/expiry with helpful message; 404 for unknown tokens.

# User Experience

## Personas

- **Buyer (primary):** A guest purchaser, often on mobile, buying a personalized eBook as a gift. Wants a fast, trustworthy, no-account checkout and reliable delivery.
- **System / Operator:** Needs reliable payment-triggered processing, automatic retries on PDF failures, and auditable order records.

## User Stories

| ID    | As a…    | I want to…                                                            | So that…                                            |
|-------|----------|------------------------------------------------------------------------|------------------------------------------------------|
| US-01 | buyer    | preview what details I can personalize before I pay                    | I understand what I'm getting                        |
| US-02 | buyer    | fill in story variables in a clear, validated form                     | I don't make mistakes that ruin my personalized book |
| US-03 | buyer    | see an order summary with my personalized preview before confirming    | I'm confident in my purchase                         |
| US-04 | buyer    | pay securely with my card without creating an account                  | the purchase is frictionless                         |
| US-05 | buyer    | receive a receipt email instantly after payment                        | I have a record of my purchase                       |
| US-06 | buyer    | receive an email with a download link once my PDF is ready             | I can read my personalized eBook                     |
| US-07 | buyer    | check my order status via a tracking page                              | I know whether my PDF is still processing            |
| US-08 | buyer    | download my PDF multiple times within a validity window                | I don't lose my book if my device crashes            |
| US-09 | operator | receive a webhook from Stripe on successful payment                    | the PDF generation job is reliably triggered         |
| US-10 | operator | have failed PDF jobs retried automatically                             | buyers don't need to contact support                 |
| US-11 | operator | store order records with payment intent IDs                            | I can audit purchases and support buyers             |

## Key User Flows

1. **Purchase flow:** Landing page → Step 1 (customize story, live preview) → Step 2 (review + email) → Step 3 (Stripe payment) → redirect to `/order/:orderToken` confirmation → status polls until ready → download.
2. **Email return flow:** Buyer opens download-ready email → clicks CTA → `/download/:orderToken` → PDF download. Or opens tracking link → `/order/:orderToken` page.
3. **Failure flows:** declined card shows inline Stripe error with retry; PDF failure shows red badge with support contact; expired/exhausted download links show a 403 explanation page.

## UI/UX Considerations

- Mobile-first responsive design (works at 375 px and 1280 px viewports).
- Desktop Step 1: 2-column layout (form left, live preview right); mobile: form first, collapsible preview below.
- shadcn/ui components throughout: `<Input>`, `<Textarea>`, `<FormLabel>`, `<FormMessage>`, `<Alert>`, `<Button>` with spinner loading states.
- Frontend route map:

```
/                          →  Product landing / buy page
/checkout                  →  Checkout wizard (steps 1-3)
/order/:orderToken         →  Confirmation + tracking page
/order/:orderToken/expired →  Expired link page
```

- State: React Context + `useState` (no Redux); routing: React Router v6.
</context>
<PRD>
# Technical Architecture

## System Components

```
┌─────────────────────────────────────────────────────────────┐
│                        FRONTEND (React)                     │
│   Step 1 Story Form → Step 2 Order Summary → Step 3 Stripe │
│   Confirmation / Order Tracking page (/order/:token)       │
└─────────────────────────────────────────────────────────────┘
          │  REST/HTTPS                         │ polling (5 s)
          ↓                                     ↓
┌─────────────────────────────────────────────────────────────┐
│                     BACKEND (NestJS)                        │
│  CheckoutModule  POST /checkout/session → PaymentIntent     │
│  WebhookModule   POST /webhooks/stripe  → verify signature, │
│                  enqueue PDF job, trigger receipt email     │
│  PDFModule       Bull worker: template → inject vars →      │
│                  upload S3 → signed URL → update order →    │
│                  download-ready email                       │
│  OrderModule     GET /orders/:token, GET /download/:token   │
│  EmailModule     Resend / SES / Nodemailer + Handlebars     │
│  EbooksModule    GET /ebooks/:slugOrId                      │
└─────────────────────────────────────────────────────────────┘
          │                    │                    │
          ↓                    ↓                    ↓
      Stripe API         PostgreSQL +           S3 / R2
                         Redis (Bull)        Object Storage
```

**NestJS module layout:**

```
src/
├── app.module.ts
├── checkout/        # controller (POST /checkout/session), service, DTOs
├── orders/          # controller (GET /orders/:token, GET /download/:token), order.entity.ts
├── webhooks/        # controller (POST /webhooks/stripe), service
├── pdf/             # pdf.processor.ts (Bull worker), pdf.service.ts, pdf-variables.service.ts
├── email/           # email.service.ts + templates/receipt.hbs, download-ready.hbs
├── ebooks/          # ebooks.service.ts, ebook.entity.ts
└── common/          # guards, interceptors, filters (http-exception.filter.ts)
```

**Frontend stack:** React 18+, Tailwind CSS v4, shadcn/ui, React Hook Form v7, Zod v3, `@stripe/react-stripe-js`, React Router v6, fetch/axios, React Context state.

## Data Models

### `Order` (PostgreSQL via TypeORM)

```typescript
interface Order {
  id: string;                    // UUID v4
  orderToken: string;            // URL-safe random token (32 chars) — exposed to buyer
  buyerEmail: string;
  ebookId: string;               // FK → Ebook template
  storyVariables: Record<string, string>; // buyer's customization inputs
  stripePaymentIntentId: string;
  stripeChargeId?: string;
  amountTotal: number;           // in cents
  currency: string;              // e.g. "usd"
  status: OrderStatus;
  pdfKey?: string;               // S3 object key after generation
  pdfSignedUrl?: string;
  pdfSignedUrlExpiresAt?: Date;
  downloadCount: number;
  maxDownloads: number;          // default: 10
  receiptEmailSentAt?: Date;
  downloadEmailSentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

enum OrderStatus {
  PENDING_PAYMENT   = 'pending_payment',
  PAYMENT_CONFIRMED = 'payment_confirmed',
  PDF_PROCESSING    = 'pdf_processing',
  PDF_READY         = 'pdf_ready',
  PDF_FAILED        = 'pdf_failed',
}
```

### `Ebook` (PostgreSQL via TypeORM)

```typescript
interface Ebook {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverImageUrl: string;
  pdfTemplatePath: string;       // S3 key of master PDF template
  priceInCents: number;
  currency: string;
  variables: EbookVariable[];    // ordered list of customization fields
  isActive: boolean;
  createdAt: Date;
}

interface EbookVariable {
  key: string;                   // matches {{key}} placeholder in PDF
  label: string;
  placeholder: string;
  type: 'text' | 'name' | 'city' | 'date';
  required: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;              // regex string
}
```

### `CheckoutSession` (transient, Redis, TTL 1 hour)

```typescript
interface CheckoutSession {
  sessionId: string;
  ebookId: string;
  storyVariables: Record<string, string>;
  buyerEmail?: string;
  paymentIntentId?: string;
  expiresAt: number;             // Unix timestamp
}
```

## APIs and Integrations

### `GET /ebooks/:slugOrId`
Returns the Ebook entity including its `variables` array (powers dynamic form generation). 200 with full Ebook for active ebooks; 404 for unknown/inactive.

### `POST /checkout/session`
Request: `{ ebookId, storyVariables, buyerEmail }`.
Response 201: `{ sessionId, clientSecret, orderToken, amountTotal, currency }`.
400 with field-level errors on validation failure; 404 for invalid `ebookId`.

Service logic:
1. Validate body with class-validator DTOs.
2. Load Ebook; 404 if missing/inactive.
3. Validate `storyVariables` against the Ebook's variable schema.
4. `stripe.paymentIntents.create({ amount, currency, metadata: { ebookId, sessionId } })`.
5. Persist CheckoutSession to Redis (TTL 1 h).
6. Generate `orderToken` (`crypto.randomBytes(16).toString('hex')`).
7. Create Order with status `PENDING_PAYMENT`.
8. Return `{ clientSecret, orderToken, sessionId, amountTotal, currency }`.

### `POST /webhooks/stripe`
Raw body (`express.raw()` middleware on this route); verify signature via `stripe.webhooks.constructEvent(body, sig, secret)`.

| Event | Action |
|-------|--------|
| `payment_intent.succeeded` | Mark order `PAYMENT_CONFIRMED`, enqueue PDF job, send receipt email |
| `payment_intent.payment_failed` | Mark order `PENDING_PAYMENT`, optionally notify buyer |
| `charge.refunded` | Mark order `REFUNDED` (future scope) |

Always return 200 to Stripe immediately. Duplicate deliveries are idempotent (check on `stripePaymentIntentId`).

### `GET /orders/:orderToken`
Returns order state for polling: status, ebook title/cover, amount, masked buyer email, download URL/expiry/count when ready. 404 for unknown/expired tokens.

### `GET /download/:orderToken`
Checks: status `pdf_ready`, `downloadCount < maxDownloads`, `pdfSignedUrlExpiresAt > now`. Increments `downloadCount`, 302-redirects to signed URL. 403 on limit/expiry; 404 unknown.

### PDF injection (pdf-lib)

```typescript
const pdfDoc = await PDFDocument.load(templateBuffer);
const form = pdfDoc.getForm();
for (const [key, value] of Object.entries(variables)) {
  try {
    const field = form.getTextField(key);
    field.setText(value);
    field.enableReadOnly();
  } catch { /* field not found — skip gracefully, log warning */ }
}
form.flatten();
return Buffer.from(await pdfDoc.save());
```

Fallback if authoring team uses plain text placeholders instead of form fields: pdf-lib page content stream manipulation or `pdftk` + FDF (confirm template format first).

### Bull PDF worker (`@Process('generate-pdf')`, payload `{ orderId }`)
1. Load Order + Ebook. 2. Status → `PDF_PROCESSING`. 3. Stream master template from S3. 4. Inject variables (buyer + system). 5. Upload to `pdfs/{orderId}/{orderToken}.pdf`. 6. Generate 7-day signed URL. 7. Update Order (`pdfKey`, `pdfSignedUrl`, expiry, status → `PDF_READY`). 8. Send download-ready email.
Retries: `attempts: 3`, exponential backoff 5000 ms; on exhaustion → `PDF_FAILED` + alert.

## Infrastructure Requirements

- **PostgreSQL** (TypeORM migrations; Docker Compose locally).
- **Redis** (Bull queue + transient checkout sessions).
- **S3 or Cloudflare R2** private bucket; access only via presigned URLs. `StorageService` with `upload(key, buffer)` and `getSignedUrl(key, expirySeconds)`.
- **Stripe** account (test + live mode, webhook endpoint configured; Stripe CLI for local testing).
- **Email provider** (Resend recommended; SES/SMTP alternatives) with DKIM/SPF-verified domain.
- **Sentry** for error monitoring (backend exceptions + Bull job failures); uptime checks.

**Required environment variables:**

```env
# Stripe
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PUBLISHABLE_KEY=pk_live_...   # Frontend (VITE_STRIPE_PUBLISHABLE_KEY)

# Database / Redis
DATABASE_URL=postgresql://...
REDIS_URL=redis://...

# Storage
AWS_S3_BUCKET=ebook-assets
AWS_S3_REGION=us-east-1
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...

# Email
RESEND_API_KEY=re_...
EMAIL_FROM=books@yourdomain.com

# App
APP_BASE_URL=https://app.example.com
PDF_DOWNLOAD_VALIDITY_DAYS=7
PDF_MAX_DOWNLOADS=10
```

## Security & Compliance Requirements

- Payment data handled exclusively by Stripe Elements — no card numbers touch the backend.
- Mandatory Stripe webhook signature verification on every event; `STRIPE_WEBHOOK_SECRET` in env, never committed.
- Order tokens cryptographically random (128-bit entropy); signed URLs expire in 7 days; download count enforced server-side.
- Story variable values HTML-escaped before PDF injection; previews render via `textContent`, never `innerHTML`; `buyerEmail` validated per RFC 5322.
- Rate limiting on `/checkout/session`: max 10 req/min/IP.
- GDPR / data minimization: only `buyerEmail` + story variables collected; orders soft-deleted after 90 days (configurable); deletion on request.

## Error Handling & Edge Cases

| Scenario | Behavior |
|----------|----------|
| Payment succeeded but webhook delayed | Polling returns `pending_payment`; buyer sees "waiting for confirmation" state |
| PDF generation fails after 3 retries | Order → `pdf_failed`; buyer receives support email with order token |
| Download after link expiry | `/download/:token` → 403 "link expired" + support contact |
| Max downloads exceeded | 403 "download limit reached" |
| Duplicate Stripe webhook delivery | Idempotency check on `stripePaymentIntentId`; second event is a no-op |
| Buyer abandons mid-payment | PaymentIntent stays `requires_payment_method`; no order confirmed; Stripe cancels after 24 h |
| Invalid/tampered `orderToken` | 404; generic "order not found" page |
| PDF template missing from S3 | Job fails immediately; critical log + ops alert |
| Special PDF characters in variables | Sanitized via pdf-lib safe `setText`; emoji and edge cases covered in QA |

# Development Roadmap

Six epics; all of v1 (MVP) scope. No timelines — scope only.

## Epic E-01: Project Setup & Infrastructure

- **T-01 Initialize Frontend Repository** — Scaffold React + Vite with Tailwind CSS v4, shadcn/ui, React Router v6, React Hook Form, Zod. Path aliases, ESLint, Prettier, env handling. *Accept:* `npm run dev` starts clean; Tailwind/shadcn render; `VITE_STRIPE_PUBLISHABLE_KEY` accessible. (Effort: S)
- **T-02 Initialize Backend Repository** — Scaffold NestJS; TypeORM + PostgreSQL, Bull + Redis, class-validator, Stripe SDK, `@nestjs/config`. *Accept:* `npm run start:dev` clean; `GET /health` → `{ status: 'ok' }`; DB connected; migrations folder initialized. (Effort: S)
- **T-03 Database Schema & Migrations** — TypeORM entities + initial migrations for `ebook` and `order` tables; Docker Compose for local PostgreSQL; seed script inserting one sample Ebook. *Accept:* `npm run migration:run` creates both tables; seed works. (Effort: S)
- **T-04 S3 / R2 Storage Configuration** — `StorageService` with `upload(key, buffer)` and `getSignedUrl(key, expirySeconds)`. *Accept:* unit tests pass (mocked S3); integration test uploads to staging bucket. (Effort: S)

## Epic E-02: eBook & Checkout API

- **T-05 Ebooks API Endpoint** — `GET /ebooks/:slugOrId` returning the Ebook with `variables`. *Accept:* 200 for active; 404 unknown/inactive; matches `Ebook` interface. (Effort: XS)
- **T-06 Checkout Session Endpoint** — `POST /checkout/session` per contract above. *Accept:* returns `clientSecret` + `orderToken`; 400 field-level errors; 404 invalid ebook; PaymentIntent visible in Stripe test dashboard. (Effort: M)
- **T-07 Stripe Webhook Handler** — `POST /webhooks/stripe` for `payment_intent.succeeded` / `payment_failed`. *Accept:* tampered signatures rejected with 400; success → `PAYMENT_CONFIRMED` + PDF job enqueued; duplicates idempotent; `stripe trigger payment_intent.succeeded` works end-to-end. (Effort: M)
- **T-08 Order Retrieval Endpoint** — `GET /orders/:orderToken` and `GET /download/:orderToken`. *Accept:* masked email + correct status; download increments count and redirects; 403 on limit/expiry; 404 unknown. (Effort: S)

## Epic E-03: PDF Personalization

- **T-09 PDF Template Integration** — `PdfService.injectVariables()` with pdf-lib: fill matching form fields, flatten, return buffer. *Accept:* unit test fills `protagonistName`/`city` correctly; unknown keys skipped without throwing; system variables injected; output PDF round-trips through pdf-lib. (Effort: M)
- **T-10 Bull PDF Generation Processor** — `@Process('generate-pdf')` orchestrating download → injection → upload → DB update → email. *Accept:* valid `orderId` ends `pdf_ready` with populated `pdfSignedUrl`; status progresses `PAYMENT_CONFIRMED` → `PDF_PROCESSING` → `PDF_READY`; corrupt template → `PDF_FAILED` after 3 retries; download email triggered. (Effort: M)

## Epic E-04: Email Notifications

- **T-11 Email Service & Templates** — `EmailService.sendReceipt(order)` / `sendDownloadReady(order)` + Handlebars templates (`receipt.hbs`, `download-ready.hbs`). *Accept:* renders correctly in email preview tools; receipt sent within 5 s of webhook processing; download email within 10 s of PDF completion; links resolve in staging. (Effort: M)

## Epic E-05: Frontend — Checkout Wizard

- **T-12 Dynamic Story Customization Form (Step 1)** — `<StoryCustomizationForm />`: fetch Ebook, generate Zod schema at runtime, render RHF + shadcn fields, live preview. *Accept:* all variables rendered; invalid/empty required fields block progression; validation on blur + submit; live preview real-time; responsive 375 px / 1280 px. (Effort: L)
- **T-13 Order Review Step (Step 2)** — `<OrderReview />`: personalization summary, email field, "Proceed to Payment". *Accept:* shows all Step 1 values; email validated; edit preserves state; success transitions to Step 3; API errors shown inline. (Effort: M)
- **T-14 Stripe Payment Step (Step 3)** — `<StripePaymentStep />` with `<PaymentElement />` + `stripe.confirmPayment()`. *Accept:* element renders; test payment redirects to `/order/:orderToken`; declines show inline error; loading prevents double-submit; amount matches session response. (Effort: M)
- **T-15 Order Confirmation & Tracking Page** — `<OrderTrackingPage />` polling `GET /orders/:token`. *Accept:* badge auto-updates on readiness; download button only when `pdf_ready`; polling stops at terminal states; works from email link without wizard state; shows remaining downloads + expiry. (Effort: M)

## Epic E-06: QA, Security & Launch Readiness

- **T-16 End-to-End Test Suite** — Playwright: happy path (form → review → pay test card → confirmation → ready → download); empty required field blocks; declined card retry; expired link 403. (Effort: L)
- **T-17 Security Audit & Hardening** — Review against security requirements; rate limit `/checkout/session` (10 req/min/IP); HTTPS enforcement; Stripe idempotency keys. *Accept:* OWASP Top 10 checklist done; tampered webhooks rejected 100%; rate limiter verified; no secrets in client bundle. (Effort: M)
- **T-18 Production Deployment & Monitoring** — Prod env vars, live Stripe webhooks, S3 bucket policies, Sentry, uptime checks. *Accept:* live keys active; bucket private (presigned-only); Sentry captures exceptions + Bull failures; real-card smoke test passes. (Effort: M)

**Future enhancements (post-v1, not in scope now):** refund handling (`charge.refunded` → `REFUNDED`), multi-SKU carts, discount codes, Apple Pay / Google Pay, multi-currency, admin template CMS, analytics.

# Logical Dependency Chain

Build order is driven by task dependencies; aim to reach a visible, working frontend as early as possible:

1. **Foundations (parallelizable):** T-01 (frontend scaffold) and T-02 (backend scaffold) have no dependencies and can start simultaneously.
2. **Data layer:** T-03 (DB schema + seed) depends on T-02. T-04 (storage service) also depends on T-02 and can run in parallel with T-03.
3. **First visible end-to-end slice:** T-05 (ebooks endpoint, depends on T-03) unblocks T-12 (Step 1 dynamic form) — at this point a buyer can see and fill the real customization form against real data.
4. **Payment path:** T-06 (checkout session, depends on T-03 + T-05) → unblocks T-13 (Step 2 review) and T-14 (Step 3 payment). T-07 (webhook handler) depends on T-06. T-08 (order retrieval + download) depends on T-06.
5. **Fulfillment path:** T-09 (PDF injection, depends on T-04) → T-10 (Bull processor, depends on T-07 + T-09) → T-11 (emails, depends on T-08 + T-10).
6. **Buyer-facing completion:** T-15 (confirmation/tracking page, depends on T-08 + T-14) closes the loop — full purchase-to-download journey usable.
7. **Hardening & launch:** T-16 (E2E tests, depends on T-15), T-17 (security, depends on T-07 + T-08), then T-18 (deployment, depends on T-16 + T-17).

Each task is atomic with explicit acceptance criteria so it can be cut into subtasks, while building incrementally on the previous layer (scaffold → schema → API → payment → fulfillment → UI completion → hardening).

# Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| **PDF template format mismatch** — authoring team may not use PDF form fields, breaking the pdf-lib `getTextField` strategy | Confirm template format before implementing T-09 (Open Question Q1); fallback documented: content-stream manipulation or `pdftk` + FDF (Q2: consider Puppeteer for complex layouts) |
| **Webhook reliability** — delayed or duplicate Stripe webhooks could strand or double-process orders | Idempotency on `stripePaymentIntentId`; polling UI tolerates `pending_payment`; always ACK 200 immediately |
| **PDF generation failures** — corrupt templates, S3 outages | Bull retries (3×, exponential backoff); `PDF_FAILED` terminal state with ops alert; missing-template failures logged critical |
| **60-second generation SLA** — unconfirmed feasibility for complex PDFs | Treated as Open Question Q7; pipeline is async with polling UI, so slower generation degrades gracefully rather than breaking |
| **Download link abuse** — shared URLs | Server-side download count (per order), 7-day signed URL expiry, 128-bit random tokens |
| **Scope creep** — auth, carts, coupons, admin CMS | Explicit non-goals list; one book per checkout; guest-only; admin tooling is a separate system |
| **MVP sequencing** — risk of building backend depth before anything is demonstrable | Dependency chain prioritizes T-05 → T-12 early so a real form is visible as soon as data layer lands |
| **Email deliverability** | DKIM/SPF-verified sender domain; provider choice (Resend vs. SES) is Open Question Q3, decided before T-11 |
| **Tax/VAT uncertainty** | Open Question Q4 (Stripe Tax vs. manual vs. none); checkout displays taxes "if applicable" so the UI accommodates either outcome |

**Open questions to resolve early:**

| # | Question | Owner |
|---|----------|-------|
| Q1 | What PDF library does the authoring team use for master templates? (form fields vs. text streams) | Authoring Team |
| Q2 | Is pdf-lib sufficient, or is a headless-browser approach (Puppeteer) needed for complex layouts? | Tech Lead |
| Q3 | Which email provider? (Resend for DX; SES for cost at scale) | Engineering / Product |
| Q4 | VAT / tax handling? (Stripe Tax, manual rate, or none for digital goods) | Legal / Finance |
| Q5 | Download link: controlled `/download/:token` redirect vs. direct signed URL in email? | Security / Product |
| Q6 | Single eBook SKU at launch or multiple? (affects whether `/checkout` is eBook-specific) | Product |
| Q7 | PDF generation SLA — is <60 s acceptable for v1? | Engineering / Product |

# Appendix

## A. Stripe Test Cards

| Scenario           | Card Number           | Result                  |
|--------------------|-----------------------|-------------------------|
| Successful payment | `4242 4242 4242 4242` | Payment succeeds        |
| Card declined      | `4000 0000 0000 0002` | Generic decline         |
| Insufficient funds | `4000 0000 0000 9995` | Insufficient funds      |
| 3D Secure required | `4000 0027 6000 3184` | Requires authentication |

Use any future expiry date, any 3-digit CVC, and any postal code.

## B. Runtime Zod Schema Generation (reference)

```typescript
function buildZodSchema(variables: EbookVariable[]): z.ZodObject<any> {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const v of variables) {
    let field: z.ZodString = z.string();
    if (v.required) field = field.min(1, `${v.label} is required`);
    if (v.minLength) field = field.min(v.minLength);
    if (v.maxLength) field = field.max(v.maxLength);
    if (v.pattern) field = field.regex(new RegExp(v.pattern));
    shape[v.key] = v.required ? field : field.optional();
  }
  return z.object(shape);
}
```

## C. Glossary

| Term | Definition |
|------|------------|
| **eBook template** | The master PDF produced by the authoring team containing `{{variable}}` placeholders |
| **Story variables** | The buyer-provided values that personalize the story (e.g., character name, city) |
| **Order token** | A URL-safe random string identifying an order; included in all buyer-facing URLs |
| **PaymentIntent** | Stripe's object representing a payment lifecycle; created before the buyer enters card details |
| **Signed URL** | A time-limited, cryptographically authenticated URL granting temporary access to a private S3 object |
| **Guest checkout** | A purchase flow that does not require creating or logging into an account |
</PRD>
