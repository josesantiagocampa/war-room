import { errorResponse } from "@/lib/api/errors";
import { reportError } from "@/lib/api/report-error";
import { createMock, createMockSchema } from "@/lib/mocks";

export async function POST(request: Request) {
  // request.json() throws on text that is not JSON; that is a bad body too, not a server fault.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "BAD_BODY", "request body must be valid JSON");
  }

  // safeParse returns { success, data | error } instead of throwing.
  const parsed = createMockSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorResponse(400, "BAD_BODY", issue.message, issue.path.map(String).join("."));
  }

  try {
    const result = await createMock(parsed.data);
    if (!result.ok) return errorResponse(400, "BAD_BODY", result.message, result.field);
    return Response.json({ id: result.id }, { status: 201 });
  } catch (error) {
    // The full error goes to the server log; the visitor never sees it.
    console.error("could not create mock", error);
    await reportError(error);
    // 503 = our side, probably temporary (same choice as app/api/health/route.ts).
    return errorResponse(503, "UNAVAILABLE", "could not create the mock right now, please try again");
  }
}
