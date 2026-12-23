import { errorResponse } from "@/lib/api/errors";
import { reportError } from "@/lib/api/report-error";
import { tradeSchema } from "@/lib/mock-trade";
import { proposeTrade } from "@/lib/mocks";

// A declined offer is a 200 with `accepted: false`: the request worked, the answer was no.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "BAD_BODY", "request body must be valid JSON");
  }

  const parsed = tradeSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorResponse(400, "BAD_BODY", issue.message, issue.path.map(String).join("."));
  }

  try {
    const result = await proposeTrade(id, parsed.data);
    if (!result.ok) {
      const { status, code, message, field } = result.error;
      return errorResponse(status, code, message, field);
    }
    const { accepted, cpuReceives, cpuGives, gmMessage, counter, picks, offBoardPicks } = result;
    return Response.json({ accepted, cpuReceives, cpuGives, gmMessage, counter, picks, offBoardPicks });
  } catch (error) {
    console.error("could not save trade", error);
    await reportError(error);
    return errorResponse(503, "UNAVAILABLE", "could not save the trade right now, please try again");
  }
}
