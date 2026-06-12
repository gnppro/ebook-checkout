# PRD: Dynamic AI+Human eBook Checkout with Stripe

## Document Metadata

| Field            | Value                                                                |
|------------------|----------------------------------------------------------------------|
| **Document Type**| Product Requirements Document (PRD)                                  |
| **Version**      | 1.0.0                                                                |
| **Status**       | Draft                                                                |
| **Created**      | 2026-06-11                                                           |
| **Tech Stack**   | React · NestJS · Stripe · Tailwind · shadcn/ui · TypeORM · PostgreSQL|
| **Scope**        | Checkout flow + PDF personalization pipeline                         |

---

## Table of Contents

1. [Overview](#1-overview)
2. [Goals & Non-Goals](#2-goals--non-goals)
3. [User Stories](#3-user-stories)
4. [Functional Requirements](#4-functional-requirements)
5. [Architecture Overview](#5-architecture-overview)
6. [Data Models](#6-data-models)
7. [API Contracts](#7-api-contracts)
8. [Frontend Specification](#8-frontend-specification)
9. [Backend Specification](#9-backend-specification)
10. [PDF Personalization Pipeline](#10-pdf-personalization-pipeline)
11. [Email & Notifications](#11-email--notifications)
12. [Security & Compliance](#12-security--compliance)
13. [Error Handling & Edge Cases](#13-error-handling--edge-cases)
14. [Out of Scope](#14-out-of-scope)
15. [Open Questions](#15-open-questions)
16. [Task Breakdown](#16-task-breakdown)

---

## 1. Overview

6 epics:

- E-01: Project Setup & Infrastructure — Repo scaffolding, DB schema/migrations, S3/R2 storage configuration.
- E-02: eBook & Checkout API — Ebooks endpoint, checkout session with Stripe PaymentIntent, webhook handler, order retrieval and download redirect.
- E-03: PDF Personalization — pdf-lib variable injection into the master PDF template, Bull queue processor that orchestrates the full generation pipeline.
- E-04: Email Notifications — EmailService with Handlebars templates for the receipt email and the download-ready email.
- E-05: Frontend — Checkout Wizard — The 3-step wizard (story form, order review, Stripe payment), plus the order confirmation and tracking page.
- E-06: QA, Security & Launch Readiness — Playwright E2E test suite, security hardening (rate limiting, webhook signature verification, OWASP review), and production deployment with Sentry monitoring.

### 1.1 Product Summary

An end-to-end checkout experience that lets a buyer purchase a **dynamic eBook** — content co-created by AI and human authors — and personalize specific narrative details (character names, setting, dedication, etc.) before receiving a **customized PDF** delivered via email.

The buyer does **not** need to create an account. The flow is:

```
Landing / Product Page
  → Story Customization Form
    → Order Summary + Stripe Payment
      → PDF Personalization Job (background)
        → Email with download link + receipt
```

### 1.2 Core Value Proposition

- The base eBook story is **pre-generated** by the AI+human authoring team.
- The buyer fills in **story variables** (e.g., protagonist name, city, pet name) before checkout.
- After successful payment the system **injects those variables into the master PDF** and delivers a truly personalized copy.
- Zero friction: **guest checkout only**, no account required.

---

## 2. Goals & Non-Goals

### 2.1 Goals

- [ ] Provide a smooth, mobile-first 3-step checkout wizard.
- [ ] Validate story customization data with Zod schemas before the buyer reaches payment.
- [ ] Process payments securely via Stripe Payment Intents.
- [ ] Generate a buyer-specific PDF within **60 seconds** of payment confirmation.
- [ ] Send a **receipt email** and a **secure, time-limited download link** automatically.
- [ ] Support guest checkout exclusively (no auth/registration wall).
- [ ] Expose an order-tracking page accessible via the link in the confirmation email.

### 2.2 Non-Goals

- User authentication or account management.
- Subscription billing or recurring payments.
- Multiple eBook SKUs in a single order (one book per checkout session).
- Admin CMS for editing eBook templates (treated as a separate system).
- Refund / dispute UI (handled manually via Stripe Dashboard).

---

## 3. User Stories

### Buyer

| ID    | As a…  | I want to…                                                                 | So that…                                                        |
|-------|--------|----------------------------------------------------------------------------|-----------------------------------------------------------------|
| US-01 | buyer  | preview what details I can personalize before I pay                        | I understand what I'm getting                                    |
| US-02 | buyer  | fill in story variables in a clear, validated form                         | I don't make mistakes that ruin my personalized book             |
| US-03 | buyer  | see an order summary with my personalized preview before confirming        | I'm confident in my purchase                                     |
| US-04 | buyer  | pay securely with my credit/debit card without creating an account         | the purchase is frictionless                                     |
| US-05 | buyer  | receive a receipt email instantly after payment                            | I have a record of my purchase                                   |
| US-06 | buyer  | receive an email with a download link once my PDF is ready                 | I can read my personalized eBook                                 |
| US-07 | buyer  | check my order status via a tracking page                                  | I know whether my PDF is still processing                        |
| US-08 | buyer  | download my PDF multiple times within a validity window                    | I don't lose my book if my device crashes                        |

### System / Operator

| ID    | As a…     | I want to…                                                           | So that…                                          |
|-------|-----------|----------------------------------------------------------------------|---------------------------------------------------|
| US-09 | operator  | receive a webhook from Stripe on successful payment                  | the PDF generation job is reliably triggered       |
| US-10 | operator  | have failed PDF jobs retried automatically                           | buyers don't need to contact support               |
| US-11 | operator  | store order records with payment intent IDs                          | I can audit purchases and support buyers           |

---

## 4. Functional Requirements

### 4.1 Checkout Wizard — 3 Steps

#### Step 1 — Story Customization Form
- Display a **form with the story's variable fields** (defined per eBook template).
- Each field has a label, placeholder, validation rules (required, min/max length, allowed characters).
- A **live preview panel** (desktop sidebar / mobile accordion) shows an excerpt of the story with the buyer's values interpolated.
- Validation runs on blur and on "Continue" click using **Zod** schemas surfaced via **React Hook Form**.

#### Step 2 — Order Review
- Show: book cover thumbnail, title, list of personalization values entered, price, taxes (if applicable).
- Allow the buyer to go back and edit Step 1.
- Buyer enters their **email address** (used for receipt + download link delivery).
- "Proceed to Payment" CTA.

#### Step 3 — Stripe Payment
- Embed **Stripe Elements** (`PaymentElement`) in the page.
- Display total amount and a terms-of-service acknowledgment checkbox.
- On successful payment confirmation, redirect to `/order/[orderToken]/confirmation`.

### 4.2 Order Confirmation Page
- Show: order summary, buyer email, status badge ("Processing your book…" / "Ready for Download").
- Polling mechanism (every 5 s) to update status without a full page reload.
- Once PDF is ready: show a "Download your eBook" button (resolves to the signed URL).

### 4.3 Order Tracking Page (`/order/[orderToken]`)
- Accessible via the email link.
- Identical to confirmation page; reachable at any time within the download validity window.
- If the token has expired: show "This link has expired. Contact support."

### 4.4 PDF Personalization
- After Stripe webhook confirms payment, a **background job** is enqueued.
- The job loads the master PDF template, replaces all `{{variable_name}}` placeholders with the buyer's submitted values, and saves the output to object storage.
- A **signed URL** (valid 7 days, configurable) is generated and stored against the order.
- The buyer may download the file up to **10 times** within the validity window.

### 4.5 Email Notifications
- **Receipt Email** — triggered immediately after payment confirmation.
  - Contains: order ID, items purchased, amount charged, last 4 digits of card (from Stripe), date.
- **Download Ready Email** — triggered once PDF generation completes.
  - Contains: personalized greeting, download CTA button (signed URL), order tracking link, expiry notice.
- Both emails are sent to the buyer's email address captured in Step 2.

---

## 5. Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                        FRONTEND (React)                     │
│                                                             │
│  ┌──────────┐  ┌─────────────┐  ┌──────────────────────┐   │
│  │  Step 1  │→ │   Step 2    │→ │  Step 3 (Stripe Elm.) │   │
│  │ Story    │  │ Order       │  │  Payment              │   │
│  │ Form     │  │ Summary     │  │                       │   │
│  └──────────┘  └─────────────┘  └──────────────────────┘   │
│                                          │                  │
│         ┌────────────────────────────────┘                  │
│         ↓                                                   │
│  ┌─────────────────┐   ┌──────────────────────────┐        │
│  │  Confirmation   │   │  Order Tracking Page      │        │
│  │  /order/[token] │   │  /order/[token]           │        │
│  └─────────────────┘   └──────────────────────────┘        │
└─────────────────────────────────────────────────────────────┘
          │  REST/HTTPS                         │ polling
          ↓                                     ↓
┌─────────────────────────────────────────────────────────────┐
│                     BACKEND (NestJS)                        │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  CheckoutModule                                      │   │
│  │  POST /checkout/session  →  creates PaymentIntent   │   │
│  │  POST /checkout/confirm  →  saves order draft       │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  WebhookModule                                       │   │
│  │  POST /webhooks/stripe  →  verifies signature       │   │
│  │                         →  enqueues PDF job         │   │
│  │                         →  triggers receipt email   │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  PDFModule (Bull queue)                              │   │
│  │  Worker: load template → inject vars → upload S3    │   │
│  │         → generate signed URL → update order        │   │
│  │         → trigger download-ready email              │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  OrderModule                                         │   │
│  │  GET /orders/:token  →  returns order + status      │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  EmailModule (nodemailer / Resend / SES)             │   │
│  └─────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
          │                    │                    │
          ↓                    ↓                    ↓
      Stripe API         PostgreSQL +           S3 / R2
                          Redis (Bull)        Object Storage
```

---

## 6. Data Models

### 6.1 `Order`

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

### 6.2 `Ebook`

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
  label: string;                 // shown to buyer
  placeholder: string;
  type: 'text' | 'name' | 'city' | 'date';
  required: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;              // regex string
}
```

### 6.3 `CheckoutSession` (transient, Redis)

```typescript
interface CheckoutSession {
  sessionId: string;             // ties frontend wizard state to backend
  ebookId: string;
  storyVariables: Record<string, string>;
  buyerEmail?: string;
  paymentIntentId?: string;
  expiresAt: number;             // Unix timestamp (TTL: 1 hour)
}
```

---

## 7. API Contracts

### 7.1 `POST /checkout/session`

Creates a Stripe `PaymentIntent` and persists a checkout session.

**Request Body:**
```json
{
  "ebookId": "ebook_abc123",
  "storyVariables": {
    "protagonistName": "María",
    "city": "Oaxaca",
    "dedicationTo": "mi abuela"
  },
  "buyerEmail": "buyer@example.com"
}
```

**Response `201`:**
```json
{
  "sessionId": "sess_xyz789",
  "clientSecret": "pi_3Px...secret_...",
  "orderToken": "a7f3k9...",
  "amountTotal": 999,
  "currency": "usd"
}
```

**Validation errors `400`:**
```json
{
  "statusCode": 400,
  "message": "Validation failed",
  "errors": [
    { "field": "storyVariables.protagonistName", "message": "Name is required" }
  ]
}
```

---

### 7.2 `GET /orders/:orderToken`

Returns the current state of an order. Used by the confirmation page for polling.

**Response `200`:**
```json
{
  "orderToken": "a7f3k9...",
  "status": "pdf_ready",
  "ebookTitle": "La Ciudad de los Sueños",
  "coverImageUrl": "https://cdn.example.com/cover.jpg",
  "amountTotal": 999,
  "currency": "usd",
  "buyerEmail": "b****@example.com",
  "downloadUrl": "https://cdn.example.com/signed/...",
  "downloadExpiresAt": "2026-06-18T12:00:00Z",
  "downloadCount": 0,
  "maxDownloads": 10,
  "createdAt": "2026-06-11T12:00:00Z"
}
```

**Response `404`:** Order token not found or expired.

---

### 7.3 `POST /webhooks/stripe`

Receives Stripe webhook events. Stripe signature is verified via `stripe-signature` header.

**Handled events:**
| Event | Action |
|-------|--------|
| `payment_intent.succeeded` | Mark order `PAYMENT_CONFIRMED`, enqueue PDF job, send receipt email |
| `payment_intent.payment_failed` | Mark order `PENDING_PAYMENT`, optionally notify buyer |
| `charge.refunded` | Mark order `REFUNDED` (future scope) |

---

### 7.4 `GET /download/:orderToken`

Validates download eligibility, increments `downloadCount`, redirects to the signed URL.

**Conditions checked:**
- Order status is `pdf_ready`
- `downloadCount < maxDownloads`
- `pdfSignedUrlExpiresAt > now`

**Response `302`:** Redirect to signed S3/R2 URL.  
**Response `403`:** Download limit reached or expired.  
**Response `404`:** Order not found.

---

## 8. Frontend Specification

### 8.1 Technology

| Concern            | Library / Pattern                       |
|--------------------|-----------------------------------------|
| Framework          | React 18+                               |
| Styling            | Tailwind CSS v4                         |
| UI Components      | shadcn/ui                               |
| Form management    | React Hook Form v7                      |
| Validation         | Zod v3                                  |
| Payment UI         | `@stripe/react-stripe-js`              |
| HTTP client        | `fetch` / `axios`                       |
| State              | React Context + `useState` (no Redux)  |
| Routing            | React Router v6                         |

### 8.2 Route Map

```
/                          →  Product landing / buy page
/checkout                  →  Checkout wizard (steps 1-3)
/order/:orderToken         →  Confirmation + tracking page
/order/:orderToken/expired →  Expired link page
```

### 8.3 Checkout Wizard State Machine

```
IDLE
 └─ fillForm      → CUSTOMIZING
                      └─ submitForm   → REVIEWING
                                          └─ goBack    → CUSTOMIZING
                                          └─ toPay     → PAYING
                                                            └─ success → CONFIRMING
                                                            └─ failure → PAYING (error shown)
```

### 8.4 Step 1 — Story Customization Form

**Component:** `<StoryCustomizationForm />`

- Fields rendered dynamically from `Ebook.variables`.
- Each field maps to a shadcn `<Input>` or `<Textarea>` with a `<FormLabel>` and `<FormMessage>`.
- Zod schema is **generated at runtime** from the `EbookVariable[]` config fetched from the API.
- Desktop: 2-column layout (form left, live preview right).
- Mobile: form first, collapsible preview below.

**Zod schema generation (example):**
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

### 8.5 Step 2 — Order Review

**Component:** `<OrderReview />`

- Displays eBook cover, title, and a summary card of all filled variables.
- `<Input type="email">` for buyer email, validated with `z.string().email()`.
- "Edit Story Details" link navigates back to Step 1 (preserving form state).
- "Proceed to Payment" calls `POST /checkout/session` and stores `clientSecret` + `orderToken`.

### 8.6 Step 3 — Stripe Payment

**Component:** `<StripePaymentStep />`

- Wrapped in `<Elements stripe={stripePromise} options={{ clientSecret }}>`.
- Renders `<PaymentElement />` for card input.
- On submit: calls `stripe.confirmPayment()` with `return_url` pointing to `/order/:orderToken`.
- Error messages displayed inline below the payment form via shadcn `<Alert variant="destructive">`.
- Loading state: shadcn `<Button disabled>` with spinner icon.

### 8.7 Confirmation / Tracking Page

**Component:** `<OrderTrackingPage />`

- Fetches `GET /orders/:orderToken` on mount.
- Polls every 5 seconds while `status === 'pdf_processing'`.
- Status badges:

| Status             | Badge Color | Message                            |
|--------------------|-------------|------------------------------------|
| `payment_confirmed`| Blue        | "Payment received — preparing PDF" |
| `pdf_processing`   | Yellow      | "Personalizing your eBook…"        |
| `pdf_ready`        | Green       | "Your eBook is ready!"             |
| `pdf_failed`       | Red         | "Something went wrong — contact support" |

- When `pdf_ready`: display a prominent `<Button>` linking to `/download/:orderToken`.
- Display download count remaining: "You can download this file X more times."

---

## 9. Backend Specification

### 9.1 Module Structure (NestJS)

```
src/
├── app.module.ts
├── checkout/
│   ├── checkout.module.ts
│   ├── checkout.controller.ts      # POST /checkout/session
│   ├── checkout.service.ts
│   └── dto/
│       ├── create-checkout-session.dto.ts
│       └── checkout-session-response.dto.ts
├── orders/
│   ├── orders.module.ts
│   ├── orders.controller.ts        # GET /orders/:token, GET /download/:token
│   ├── orders.service.ts
│   └── entities/
│       └── order.entity.ts
├── webhooks/
│   ├── webhooks.module.ts
│   ├── webhooks.controller.ts      # POST /webhooks/stripe
│   └── webhooks.service.ts
├── pdf/
│   ├── pdf.module.ts
│   ├── pdf.processor.ts            # Bull queue worker
│   ├── pdf.service.ts              # template load, var injection, upload
│   └── pdf-variables.service.ts   # placeholder replacement logic
├── email/
│   ├── email.module.ts
│   ├── email.service.ts
│   └── templates/
│       ├── receipt.hbs
│       └── download-ready.hbs
├── ebooks/
│   ├── ebooks.module.ts
│   ├── ebooks.service.ts
│   └── entities/
│       └── ebook.entity.ts
└── common/
    ├── guards/
    ├── interceptors/
    └── filters/
        └── http-exception.filter.ts
```

### 9.2 Checkout Service Logic

```
1. Validate request body with class-validator DTOs.
2. Load Ebook entity by ebookId; 404 if not found or inactive.
3. Validate storyVariables against the Ebook's variable schema.
4. Call stripe.paymentIntents.create({ amount, currency, metadata: { ebookId, sessionId } }).
5. Persist a CheckoutSession to Redis (TTL 1 hour).
6. Generate orderToken (crypto.randomBytes(16).toString('hex')).
7. Create Order record in DB with status PENDING_PAYMENT.
8. Return { clientSecret, orderToken, sessionId, amountTotal, currency }.
```

### 9.3 Webhook Handler

```
1. Extract raw body (must use express.raw() middleware for this route).
2. Verify Stripe signature: stripe.webhooks.constructEvent(body, sig, secret).
3. On payment_intent.succeeded:
   a. Find Order by stripePaymentIntentId.
   b. Update status → PAYMENT_CONFIRMED.
   c. Enqueue Bull job: pdf-generation queue, payload: { orderId }.
   d. Call emailService.sendReceipt(order).
4. On payment_intent.payment_failed:
   a. Update Order status → PENDING_PAYMENT.
   b. (Optional) Send failure notification email.
5. Always return 200 to Stripe immediately to acknowledge receipt.
```

### 9.4 PDF Processor (Bull Worker)

```
@Process('generate-pdf')
async handle(job: Job<{ orderId: string }>) {
  1. Load Order + Ebook from DB.
  2. Update Order status → PDF_PROCESSING.
  3. Download master PDF template from S3 (stream).
  4. Inject storyVariables into PDF (see Section 10).
  5. Upload personalized PDF to S3 with key: pdfs/{orderId}/{orderToken}.pdf
  6. Generate signed URL (7-day expiry via S3 presignedGetObject / R2 equivalent).
  7. Update Order: pdfKey, pdfSignedUrl, pdfSignedUrlExpiresAt, status → PDF_READY.
  8. Call emailService.sendDownloadReady(order).
}
```

**Retry policy:**
- `attempts: 3`
- `backoff: { type: 'exponential', delay: 5000 }`
- On exhausted retries: set status → PDF_FAILED, alert via email/Slack.

---

## 10. PDF Personalization Pipeline

### 10.1 Template Format

The master PDF is produced by the authoring team with **form fields or text annotations** using placeholder tokens in the format `{{variable_key}}`.

Example placeholders in the master PDF:
- `{{protagonistName}}`
- `{{city}}`
- `{{dedicationTo}}`
- `{{purchaseDate}}`  ← system-injected

### 10.2 Variable Injection Strategy

**Recommended library:** `pdf-lib` (TypeScript-native, no native binary deps).

```typescript
import { PDFDocument } from 'pdf-lib';

async function injectVariables(
  templateBuffer: Buffer,
  variables: Record<string, string>
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.load(templateBuffer);
  const form = pdfDoc.getForm();

  for (const [key, value] of Object.entries(variables)) {
    try {
      const field = form.getTextField(key);
      field.setText(value);
      field.enableReadOnly();
    } catch {
      // Field not found — skip gracefully, log warning
    }
  }

  form.flatten(); // merge fields into static content
  return Buffer.from(await pdfDoc.save());
}
```

> **Note:** If the authoring team prefers plain text placeholder replacement (no form fields), use `pdf-lib`'s page content stream manipulation or fall back to `pdftk` + FDF approach. Confirm template format with the authoring team before implementation.

### 10.3 System-Injected Variables

These are automatically added by the backend regardless of buyer input:

| Variable Key         | Value                                  |
|----------------------|----------------------------------------|
| `{{purchaseDate}}`   | ISO date of payment confirmation       |
| `{{orderId}}`        | Truncated order ID (last 8 chars)      |
| `{{buyerEmail}}`     | Buyer's email (for personalized cover) |

---

## 11. Email & Notifications

### 11.1 Receipt Email

**Subject:** `Your order #{{orderId}} — {{ebookTitle}}`

**Content:**
- Greeting: "Thank you for your purchase!"
- Order details table: book title, amount, date, last 4 card digits.
- Note: "We are personalizing your eBook — you'll receive a second email with your download link shortly."
- Order tracking link: `https://app.example.com/order/{{orderToken}}`

### 11.2 Download Ready Email

**Subject:** `Your personalized eBook is ready — {{ebookTitle}}`

**Content:**
- Greeting: "Your story is ready, {{protagonistName}}!" (uses first story variable if available)
- Large CTA button: "Download My eBook" → `/download/{{orderToken}}`
- Note: "This link is valid for 7 days and can be used up to 10 times."
- Tracking page link for reference.

### 11.3 Email Service Configuration

- **Provider:** Resend (recommended) or AWS SES / Nodemailer + SMTP.
- **From address:** `books@yourdomain.com` (must be DKIM/SPF verified).
- **Templates:** Handlebars `.hbs` files compiled server-side.
- **Rate limiting:** Not applicable (transactional, 1 email per trigger).

---

## 12. Security & Compliance

### 12.1 Payment Security

- All payment data is handled exclusively by Stripe Elements — **no card numbers touch the backend**.
- Stripe webhook signature verification is **mandatory** on every event.
- `STRIPE_WEBHOOK_SECRET` is stored in environment variables, never committed.

### 12.2 Download Link Security

- Download tokens are cryptographically random (128-bit entropy).
- Signed S3/R2 URLs expire in **7 days**.
- Download count enforced server-side; cannot be bypassed by URL sharing alone (count tracked per order, not per IP).

### 12.3 Input Sanitization

- All story variable values are **HTML-escaped** before PDF injection to prevent injection attacks.
- `buyerEmail` is validated as a valid RFC 5322 email address.
- Story variables are stored as raw strings; any rendering to HTML (e.g., preview) must use `textContent` not `innerHTML`.

### 12.4 GDPR / Data Minimization

- Only `buyerEmail` and story variable values are collected — no name, address, or phone unless they are a story variable.
- Order records are **soft-deleted after 90 days** (configurable).
- Buyers may email to request deletion of their data.

### 12.5 Environment Variables Required

```env
# Stripe
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PUBLISHABLE_KEY=pk_live_...   # Frontend

# Database
DATABASE_URL=postgresql://...

# Redis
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

---

## 13. Error Handling & Edge Cases

| Scenario | Behavior |
|----------|----------|
| Payment succeeded but webhook delayed | Polling endpoint returns `pending_payment`; buyer sees "waiting for confirmation" state |
| PDF generation fails after 3 retries | Order set to `pdf_failed`; buyer receives support email with order token |
| Buyer tries to download after link expires | `/download/:token` returns 403 with "link expired" message + support contact |
| Buyer exceeds max downloads | Same 403 flow as above with "download limit reached" message |
| Duplicate webhook delivery from Stripe | Idempotency check on `stripePaymentIntentId`; second event is a no-op |
| Buyer navigates away mid-payment | PaymentIntent remains `requires_payment_method`; no order is confirmed; Stripe cancels after 24 h |
| Invalid/tampered `orderToken` in URL | `GET /orders/:token` returns 404; frontend shows generic "order not found" page |
| PDF template missing from S3 | Job fails immediately; logged as critical error; ops alert fired |
| Story variable contains special PDF characters | Sanitized via `pdf-lib` safe setText; edge-case characters (e.g., emoji) tested during QA |

---

## 14. Out of Scope

- Multi-book cart / bundle purchases.
- Discount codes and coupon management.
- Physical shipping or print-on-demand.
- User account registration, login, or purchase history dashboard.
- Admin UI for eBook template management.
- Analytics and funnel tracking (separate concern).
- Apple Pay / Google Pay (can be added to Stripe Elements with minimal config — not in v1).
- Localized pricing / multi-currency (single currency in v1).

---

## 15. Open Questions

| # | Question | Owner | Due |
|---|----------|-------|-----|
| Q1 | What PDF library does the authoring team use to produce master templates? (Affects injection strategy: form fields vs. text streams) | Authoring Team | Sprint 1 |
| Q2 | Is `pdf-lib` sufficient, or do we need a headless-browser approach (Puppeteer) for complex layouts? | Tech Lead | Sprint 1 |
| Q3 | Which email provider will be used? (Resend recommended for DX; SES for cost at scale) | Engineering / Product | Sprint 1 |
| Q4 | What is the VAT / tax handling requirement? (Stripe Tax, manual rate, or none for digital goods in target markets?) | Legal / Finance | Sprint 1 |
| Q5 | Should the download link be a `/download/:token` redirect (controlled) or a direct S3 signed URL in the email? | Security / Product | Sprint 2 |
| Q6 | Are there multiple eBook SKUs at launch, or a single product? (Affects whether `/checkout` is eBook-specific or generic) | Product | Sprint 1 |
| Q7 | What is the SLA for PDF generation? (Target: <60 s; confirm if acceptable for v1) | Engineering / Product | Sprint 1 |

---

## 16. Task Breakdown

> This section is structured for compatibility with **Task Master MCP** and **Software Design Document (SDD)** workflows. Each task includes an ID, title, description, acceptance criteria, dependencies, and estimated effort.

---

### Epic E-01: Project Setup & Infrastructure

---

#### T-01: Initialize Frontend Repository

- **Description:** Scaffold a React + Vite project with Tailwind CSS v4, shadcn/ui, React Router v6, React Hook Form, and Zod. Configure path aliases, ESLint, Prettier, and environment variable handling.
- **Acceptance Criteria:**
  - `npm run dev` starts the app without errors.
  - Tailwind and shadcn base components render correctly.
  - Environment variable `VITE_STRIPE_PUBLISHABLE_KEY` is accessible.
- **Dependencies:** None
- **Effort:** S (2-4 h)

---

#### T-02: Initialize Backend Repository

- **Description:** Scaffold a NestJS project. Configure TypeORM with PostgreSQL, Bull with Redis, class-validator, and the Stripe SDK. Set up environment config with `@nestjs/config`.
- **Acceptance Criteria:**
  - `npm run start:dev` starts without errors.
  - `GET /health` returns `{ status: 'ok' }`.
  - Database connection established; migrations folder initialized.
- **Dependencies:** None
- **Effort:** S (2-4 h)

---

#### T-03: Database Schema & Migrations

- **Description:** Create TypeORM entities and initial migrations for `ebook` and `order` tables as defined in Section 6.
- **Acceptance Criteria:**
  - Docker Compose for a local PostgreSQL database
  - `npm run migration:run` creates both tables without errors.
  - Seed script inserts one sample Ebook record.
- **Dependencies:** T-02
- **Effort:** S (3-5 h)

---

#### T-04: S3 / R2 Storage Configuration

- **Description:** Configure AWS SDK (or Cloudflare R2 client) in NestJS. Create a `StorageService` with `upload(key, buffer)` and `getSignedUrl(key, expirySeconds)` methods.
- **Acceptance Criteria:**
  - Unit tests pass for upload and presigned URL generation (mocked S3).
  - Integration test uploads a sample file to the staging bucket.
- **Dependencies:** T-02
- **Effort:** S (3-5 h)

---

### Epic E-02: eBook & Checkout API

---

#### T-05: Ebooks API Endpoint

- **Description:** Implement `GET /ebooks/:slugOrId` that returns the Ebook entity including its `variables` array. This powers the frontend's dynamic form generation.
- **Acceptance Criteria:**
  - Returns 200 with full Ebook object for an active ebook.
  - Returns 404 for unknown or inactive ebooks.
  - Response matches the `Ebook` interface from Section 6.2.
- **Dependencies:** T-03
- **Effort:** XS (1-2 h)

---

#### T-06: Checkout Session Endpoint

- **Description:** Implement `POST /checkout/session` as specified in Section 7.1. Creates a Stripe PaymentIntent and persists an Order + CheckoutSession.
- **Acceptance Criteria:**
  - Returns `clientSecret` and `orderToken` on success.
  - Returns 400 with field-level errors if `storyVariables` fail validation.
  - Returns 404 if `ebookId` is invalid.
  - Stripe PaymentIntent is visible in the Stripe Dashboard (test mode).
- **Dependencies:** T-03, T-05
- **Effort:** M (6-8 h)

---

#### T-07: Stripe Webhook Handler

- **Description:** Implement `POST /webhooks/stripe` as specified in Section 9.3. Handle `payment_intent.succeeded` and `payment_intent.payment_failed`.
- **Acceptance Criteria:**
  - Stripe signature verification rejects tampered events with 400.
  - `payment_intent.succeeded` transitions Order to `PAYMENT_CONFIRMED`.
  - PDF generation job is enqueued (verify via Bull Dashboard or logs).
  - Duplicate events are idempotent (no duplicate job enqueued).
  - Stripe CLI `stripe trigger payment_intent.succeeded` completes end-to-end.
- **Dependencies:** T-06
- **Effort:** M (5-8 h)

---

#### T-08: Order Retrieval Endpoint

- **Description:** Implement `GET /orders/:orderToken` and `GET /download/:orderToken` as specified in Sections 7.2 and 7.4.
- **Acceptance Criteria:**
  - `GET /orders/:orderToken` returns masked email and correct status.
  - `GET /download/:orderToken` increments `downloadCount` and redirects.
  - Returns 403 when limit or expiry is exceeded.
  - Returns 404 for unknown tokens.
- **Dependencies:** T-06
- **Effort:** S (3-5 h)

---

### Epic E-03: PDF Personalization

---

#### T-09: PDF Template Integration

- **Description:** Implement `PdfService.injectVariables()` using `pdf-lib` as described in Section 10.2. The method loads a PDF buffer, fills all matching form fields with buyer values, flattens the form, and returns the processed buffer.
- **Acceptance Criteria:**
  - Unit test: given a sample PDF with form fields `protagonistName` and `city`, output PDF contains correct text.
  - Unknown field keys are skipped without throwing.
  - System variables (`purchaseDate`, `orderId`) are injected correctly.
  - Output PDF is a valid PDF (validated by `pdf-lib` load round-trip).
- **Dependencies:** T-04
- **Effort:** M (6-10 h)

---

#### T-10: Bull PDF Generation Processor

- **Description:** Implement the Bull queue processor (`@Process('generate-pdf')`) as described in Section 9.4. Orchestrates template download → injection → upload → DB update → email trigger.
- **Acceptance Criteria:**
  - End-to-end: enqueuing a job with a valid `orderId` results in `pdf_ready` status and a populated `pdfSignedUrl`.
  - Order status progresses: `PAYMENT_CONFIRMED` → `PDF_PROCESSING` → `PDF_READY`.
  - On simulated failure (corrupt template), status transitions to `PDF_FAILED` after 3 retries.
  - Download email is triggered after successful generation.
- **Dependencies:** T-07, T-09
- **Effort:** M (6-10 h)

---

### Epic E-04: Email Notifications

---

#### T-11: Email Service & Templates

- **Description:** Implement `EmailService` with `sendReceipt(order)` and `sendDownloadReady(order)` methods. Create Handlebars templates for both emails as specified in Section 11.
- **Acceptance Criteria:**
  - Both emails render correctly in Litmus / Email on Acid preview.
  - Receipt email is sent within 5 seconds of `payment_intent.succeeded` webhook processing.
  - Download email is sent within 10 seconds of PDF generation completion.
  - Email links (`/order/:token`, `/download/:token`) resolve correctly in staging.
- **Dependencies:** T-08, T-10
- **Effort:** M (5-8 h)

---

### Epic E-05: Frontend — Checkout Wizard

---

#### T-12: Dynamic Story Customization Form (Step 1)

- **Description:** Build `<StoryCustomizationForm />` as described in Section 8.4. Fetch Ebook data, generate Zod schema dynamically, render fields with React Hook Form + shadcn inputs, and implement live preview.
- **Acceptance Criteria:**
  - All fields from the Ebook's `variables` array are rendered.
  - Form does not proceed to Step 2 if any required field is empty or invalid.
  - Validation messages appear on blur and on submit attempt.
  - Live preview updates in real time as the buyer types.
  - Responsive: works on 375 px (mobile) and 1280 px (desktop) viewports.
- **Dependencies:** T-05
- **Effort:** L (10-14 h)

---

#### T-13: Order Review Step (Step 2)

- **Description:** Build `<OrderReview />` as described in Section 8.5. Display personalization summary, email field, and "Proceed to Payment" button.
- **Acceptance Criteria:**
  - Displays all story variable values entered in Step 1.
  - Email field validates as a proper email address.
  - "Edit Story Details" preserves all previously entered form values.
  - "Proceed to Payment" calls `POST /checkout/session` and transitions to Step 3 on success.
  - API error (e.g., network failure) shows an inline error message.
- **Dependencies:** T-06, T-12
- **Effort:** M (5-8 h)

---

#### T-14: Stripe Payment Step (Step 3)

- **Description:** Build `<StripePaymentStep />` as described in Section 8.6. Integrate Stripe Elements `<PaymentElement />` and handle `stripe.confirmPayment()`.
- **Acceptance Criteria:**
  - Stripe `PaymentElement` renders the card input correctly.
  - Successful test payment redirects to `/order/:orderToken`.
  - Failed payment (e.g., card declined) shows Stripe's error message inline.
  - Loading state prevents double-submit.
  - Amount displayed matches the value from `POST /checkout/session`.
- **Dependencies:** T-06, T-13
- **Effort:** M (6-8 h)

---

#### T-15: Order Confirmation & Tracking Page

- **Description:** Build `<OrderTrackingPage />` as described in Section 8.7. Polls `GET /orders/:token` and updates status badges and download button.
- **Acceptance Criteria:**
  - Status badge updates automatically when PDF becomes ready (polling test: mock status transitions).
  - "Download My eBook" button links to `/download/:orderToken` and only appears when `status === 'pdf_ready'`.
  - Polling stops once status reaches a terminal state (`pdf_ready` or `pdf_failed`).
  - Page renders correctly when accessed via the email link (no wizard state required).
  - Shows remaining download count and expiry date.
- **Dependencies:** T-08, T-14
- **Effort:** M (6-8 h)

---

### Epic E-06: QA, Security & Launch Readiness

---

#### T-16: End-to-End Test Suite

- **Description:** Write Playwright E2E tests covering the happy path and key error scenarios.
- **Test Cases:**
  - Happy path: fill form → review → pay (Stripe test card) → confirmation → PDF ready → download.
  - Validation: empty required field blocks form progression.
  - Payment failure: declined card shows error, buyer can retry.
  - Expired download link returns 403 with helpful message.
- **Dependencies:** T-15
- **Effort:** L (10-14 h)

---

#### T-17: Security Audit & Hardening

- **Description:** Review implementation against Section 12 requirements. Add rate limiting on `/checkout/session` (max 10 req/min/IP). Verify HTTPS enforcement. Add Stripe idempotency keys.
- **Acceptance Criteria:**
  - Penetration test checklist completed (OWASP Top 10 relevant items).
  - Webhook endpoint rejects tampered signatures 100% of the time in tests.
  - Rate limiter blocks >10 checkout session requests per minute from the same IP.
  - All environment variables confirmed absent from client bundle.
- **Dependencies:** T-07, T-08
- **Effort:** M (5-8 h)

---

#### T-18: Production Deployment & Monitoring

- **Description:** Configure production environment variables, set up Stripe live-mode webhooks, configure S3 bucket policies, and set up error monitoring (Sentry) and uptime checks.
- **Acceptance Criteria:**
  - Live Stripe key active; test cards no longer work.
  - S3 bucket is private; only presigned URLs grant access.
  - Sentry captures unhandled exceptions and Bull job failures.
  - End-to-end smoke test with a real card passes in production.
- **Dependencies:** T-16, T-17
- **Effort:** M (6-8 h)

---

## Appendix A: Stripe Test Cards

| Scenario              | Card Number          | Result                  |
|-----------------------|----------------------|-------------------------|
| Successful payment    | `4242 4242 4242 4242` | Payment succeeds        |
| Card declined         | `4000 0000 0000 0002` | Generic decline         |
| Insufficient funds    | `4000 0000 0000 9995` | Insufficient funds      |
| 3D Secure required    | `4000 0027 6000 3184` | Requires authentication |

Use any future expiry date, any 3-digit CVC, and any postal code.

---

## Appendix B: Glossary

| Term | Definition |
|------|------------|
| **eBook template** | The master PDF produced by the authoring team containing `{{variable}}` placeholders |
| **Story variables** | The buyer-provided values that personalize the story (e.g., character name, city) |
| **Order token** | A URL-safe random string identifying an order; included in all buyer-facing URLs |
| **PaymentIntent** | Stripe's object representing a payment lifecycle; created before the buyer enters card details |
| **Signed URL** | A time-limited, cryptographically authenticated URL granting temporary access to a private S3 object |
| **Guest checkout** | A purchase flow that does not require creating or logging into an account |
