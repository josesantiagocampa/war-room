import { errorResponse } from "@/lib/api/errors";
import { reportError } from "@/lib/api/report-error";

// TEMPORARY (D53): proves that a server error reaches Sentry. Step 3 deletes this file.
// It does nothing unless SENTRY_TEST_KEY is set, and then only for a request that sends the
// same value as `?key=...`. Anyone else gets the same 404 as for a page that does not exist.
//   ?key=...              an error that escapes the handler: goes to `onRequestError`
//   ?key=...&mode=caught  an error the handler catches and answers with a 503, like the real
//                         routes: goes through `reportError`
export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = process.env.SENTRY_TEST_KEY;
  if (!key || url.searchParams.get("key") !== key) {
    return errorResponse(404, "NOT_FOUND", "not found");
  }

  if (url.searchParams.get("mode") === "caught") {
    try {
      throw new Error("Sentry test error (caught)");
    } catch (error) {
      await reportError(error);
      return errorResponse(503, "UNAVAILABLE", "test error reported");
    }
  }

  // Not caught on purpose: an error that escapes a route handler goes to `onRequestError`.
  throw new Error("Sentry test error (server)");
}
