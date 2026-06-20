import { withSentryConfig } from '@sentry/nextjs';

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'placehold.co',
      },
    ],
    // Seed data uses placehold.co covers, which are served as SVG
    dangerouslyAllowSVG: true,
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },
};

// Sentry build-time wrapper: uploads source maps when SENTRY_AUTH_TOKEN is
// present (CI/prod) and is otherwise a no-op for local builds. Org/project
// come from SENTRY_ORG / SENTRY_PROJECT env vars.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  // Keep CI logs quiet unless explicitly debugging.
  silent: !process.env.CI,
  // Route browser error/perf requests through Next to dodge ad-blockers.
  tunnelRoute: '/monitoring',
  // Only upload source maps when we have credentials.
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  disableLogger: true,
});
