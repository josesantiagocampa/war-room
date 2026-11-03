// The codes the browser can branch on. This is a union of string literals: the compiler
// rejects any other string, so a typo like "BADBODY" fails at build time, not in the browser.
export type ErrorCode = "BAD_BODY" | "NOT_FOUND" | "UNAVAILABLE" | "CONFLICT";

// D38: every error body has this one shape. `field` only appears when one input is at fault.
export type ApiError = {
  error: { code: ErrorCode; message: string; field?: string };
};

// The HTTP status carries the category (400, 404, ...); the body carries what the UI needs.
// `field` left undefined is dropped by JSON.stringify, so a "not found" body has no `field`.
export function errorResponse(status: number, code: ErrorCode, message: string, field?: string) {
  const body: ApiError = { error: { code, message, field } };
  return Response.json(body, { status });
}
