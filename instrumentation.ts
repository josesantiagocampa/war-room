import * as Sentry from "@sentry/nextjs";

// Next.js calls `register` once each time a new server instance starts (on Vercel: every cold
// start). It must finish before the instance handles its first request.
export function register() {
  // This file also loads in the edge runtime. We run no edge code, so we set up Node only.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  Sentry.init({
    // D53: the DSN exists only on Vercel. Without it `init` turns the SDK off, so local
    // development, Vitest and the Playwright run in CI send nothing.
    dsn: process.env.SENTRY_DSN,
    // Errors only: no `tracesSampleRate`, so performance tracing stays off.
    // Sentry 11 collects cookies, headers, bodies and local variables unless told not to, so we
    // switch every category off. An error then carries its stack trace and the route, nothing
    // about the person or what they sent. Keep this in step with instrumentation-client.ts.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [], // an empty list means no bodies at all
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
  });
}

// Next.js calls this for every error that escapes a page or a route handler. The errors our
// route handlers catch themselves (the 503 branches) never reach it; step 2 reports those.
export const onRequestError = Sentry.captureRequestError;
