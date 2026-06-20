// Sentry initialisation for the browser. Loaded automatically by Next.js as
// the client instrumentation hook. No-ops when the public DSN is unset.
import * as Sentry from '@sentry/nextjs';

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NODE_ENV ?? 'development',
  enabled: !!process.env.NEXT_PUBLIC_SENTRY_DSN,
  // The buyer's email and story variables are PII — never send them.
  sendDefaultPii: false,
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 0,
  // Drop the default browser PII (URLs with tokens, input values).
  beforeSend(event) {
    if (event.request?.cookies) {
      delete event.request.cookies;
    }
    if (event.user) {
      event.user = { id: event.user.id };
    }
    return event;
  },
});

// Required for navigation instrumentation in the App Router.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
