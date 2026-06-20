import * as Sentry from '@sentry/node';
import type { Event as SentryEvent, EventHint } from '@sentry/node';

/**
 * Keys that may carry buyer PII or payment data. Their values are redacted
 * from any Sentry event before it leaves the process. Matching is
 * case-insensitive and substring-based (so `buyerEmail`, `customer_email`,
 * etc. are all caught).
 */
const PII_KEY_PATTERNS = [
  'email',
  'name',
  'phone',
  'address',
  'card',
  'cvc',
  'cvv',
  'pan',
  'secret',
  'token',
  'password',
  'authorization',
  'cookie',
];

const REDACTED = '[redacted]';

function isPiiKey(key: string): boolean {
  const lower = key.toLowerCase();
  return PII_KEY_PATTERNS.some((pattern) => lower.includes(pattern));
}

/** Recursively redact PII-looking keys from an arbitrary object graph. */
function scrub(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrub(item, depth + 1));
  }
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    result[key] = isPiiKey(key) ? REDACTED : scrub(val, depth + 1);
  }
  return result;
}

/**
 * Strip PII from an outgoing event: request bodies/headers/query, the user
 * object, and any custom contexts/extra data.
 */
function beforeSend(event: SentryEvent, _hint: EventHint): SentryEvent {
  if (event.request) {
    event.request.data = scrub(event.request.data) as typeof event.request.data;
    event.request.headers = scrub(
      event.request.headers,
    ) as typeof event.request.headers;
    event.request.query_string = undefined;
    event.request.cookies = undefined;
  }
  if (event.user) {
    // Keep the (already-masked) id for correlation; drop email/ip.
    event.user = { id: event.user.id };
  }
  if (event.contexts) {
    event.contexts = scrub(event.contexts) as typeof event.contexts;
  }
  if (event.extra) {
    event.extra = scrub(event.extra) as typeof event.extra;
  }
  return event;
}

let initialized = false;

/**
 * Initialise Sentry for the API. No-ops when SENTRY_DSN is unset, so local
 * and test environments run without an account. Safe to call more than once.
 */
export function initSentry(): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn || initialized) {
    return;
  }
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? 'development',
    release: process.env.APP_VERSION,
    // Never attach request bodies/headers/IP automatically; we add a scrubbed
    // subset ourselves via beforeSend.
    sendDefaultPii: false,
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 0,
    beforeSend,
  });
  initialized = true;
}

export { Sentry };
