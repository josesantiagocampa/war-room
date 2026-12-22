import { errorResponse } from "@/lib/api/errors";
import { reportError } from "@/lib/api/report-error";
import { getOffers } from "@/lib/mocks";

// The CPU offers for the pick on the clock (D49). POST rather than GET although it takes no body:
// writing the GMs' messages will spend an AI call, and a GET should change nothing.
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  try {
    const result = await getOffers(id);
    if (!result.ok) {
      const { status, code, message, field } = result.error;
      return errorResponse(status, code, message, field);
    }
    return Response.json({ overall: result.overall, offers: result.offers });
  } catch (error) {
    console.error("could not load trade offers", error);
    await reportError(error);
    return errorResponse(503, "UNAVAILABLE", "could not load trade offers right now, please try again");
  }
}
