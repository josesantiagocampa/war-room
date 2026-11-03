import { errorResponse } from "@/lib/api/errors";
import { advanceMock } from "@/lib/mocks";

// No request body: the mock id in the URL is the whole input, so there is nothing for Zod to check.
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  try {
    const result = await advanceMock(id);
    if (!result.ok) {
      const { status, code, message, field } = result.error;
      return errorResponse(status, code, message, field);
    }
    return Response.json({ picks: result.picks });
  } catch (error) {
    console.error("could not advance mock", error);
    return errorResponse(503, "UNAVAILABLE", "could not advance the draft right now, please try again");
  }
}
