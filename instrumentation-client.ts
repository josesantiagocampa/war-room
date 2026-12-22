import * as Sentry from "@sentry/nextjs";

// Runs in the browser after the HTML loads and before React hydrates, so errors during hydration
// are caught too. The browser can only read variables that start with NEXT_PUBLIC_, and Next.js
// copies their value into the bundle at build time. A DSN is meant to be public: it only lets
// someone send events to the project, not read them.
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  // Same privacy settings as instrumentation.ts: nothing about the person or what they sent.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    stackFrameVariables: false,
  },
});
