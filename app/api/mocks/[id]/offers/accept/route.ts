import { errorResponse } from "@/lib/api/errors";
import { reportError } from "@/lib/api/report-error";
import { acceptOfferSchema } from "@/lib/mock-trade";
import { acceptOffer } from "@/lib/mocks";

// Accepts one CPU offer (D49). The answer has every row of the mock, like POST /trades.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "BAD_BODY", "request body must be valid JSON");
  }

  const parsed = acceptOfferSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return errorResponse(400, "BAD_BODY", issue.message, issue.path.map(String).join("."));
  }

  try {
    const result = await acceptOffer(id, parsed.data);
    if (!result.ok) {
      const { status, code, message, field } = result.error;
      return errorResponse(status, code, message, field);
    }
    return Response.json({ picks: result.picks, offBoardPicks: result.offBoardPicks });
  } catch (error) {
    console.error("could not save the accepted offer", error);
    await reportError(error);
    return errorResponse(503, "UNAVAILABLE", "could not save the trade right now, please try again");
  }
}
