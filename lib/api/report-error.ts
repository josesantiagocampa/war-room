import * as Sentry from "@sentry/nextjs";

// For the `catch` blocks of the API routes (D53). Those blocks answer with a 503 themselves, so the
// error never escapes the route and Next.js's `onRequestError` (instrumentation.ts) never sees it.
// Each block calls this next to its `console.error`. Expected outcomes (400, 404, 409) are normal
// replies, not failures, and are not reported.
export async function reportError(error: unknown) {
  Sentry.captureException(error);
  // Sentry sends the event in the background. A serverless function can be frozen right after it
  // returns its response, which would lose an event still waiting to go out. `flush` waits until
  // the queue is sent, for at most 2 seconds, so a failing request is slower but not silent.
  await Sentry.flush(2000);
}
