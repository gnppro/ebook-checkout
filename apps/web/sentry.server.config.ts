// Sentry initialisation for the Next.js server runtime (Node).
// Loaded from instrumentation.ts. No-ops when SENTRY_DSN is unset.
import * as Sentry from '@sentry/nextjs';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV ?? 'development',
  enabled: !!process.env.SENTRY_DSN,
  // Don't attach request bodies, headers, cookies or IPs automatically.
  sendDefaultPii: false,
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 0,
});
