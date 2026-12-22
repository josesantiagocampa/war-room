import { errorResponse } from "@/lib/api/errors";
import { reportError } from "@/lib/api/report-error";
import { getMock } from "@/lib/mocks";

// In this version of Next.js `params` is a Promise, so it has to be awaited.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  try {
    const mock = await getMock(id);
    if (!mock) return errorResponse(404, "NOT_FOUND", "no mock with that id");
    // The picks are returned as `picks` with ids only; the browser looks up the players (D38).
    const { mockPicks, ...rest } = mock;
    return Response.json({ ...rest, picks: mockPicks });
  } catch (error) {
    console.error("could not read mock", error);
    await reportError(error);
    return errorResponse(503, "UNAVAILABLE", "could not load the mock right now, please try again");
  }
}
