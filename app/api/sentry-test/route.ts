import { errorResponse } from "@/lib/api/errors";

// TEMPORARY (D53): proves that a server error reaches Sentry. Step 3 deletes this file.
// It does nothing unless SENTRY_TEST_KEY is set, and then only for a request that sends the
// same value as `?key=...`. Anyone else gets the same 404 as for a page that does not exist.
export function GET(request: Request) {
  const key = process.env.SENTRY_TEST_KEY;
  if (!key || new URL(request.url).searchParams.get("key") !== key) {
    return errorResponse(404, "NOT_FOUND", "not found");
  }
  // Not caught on purpose: an error that escapes a route handler goes to `onRequestError`.
  throw new Error("Sentry test error (server)");
}
