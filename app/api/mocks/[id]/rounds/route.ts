import { errorResponse } from "@/lib/api/errors";
import { reportError } from "@/lib/api/report-error";
import { getRoundNotes } from "@/lib/grades/round-notes";

// The notes about the rounds finished so far (D63). POST rather than GET although it takes no body:
// a round that has just finished gets its note written now, which spends an AI call, and a GET should
// change nothing. The server checks which rounds are complete, so asking early is harmless.
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  try {
    const notes = await getRoundNotes(id);
    if (notes === null) return errorResponse(404, "NOT_FOUND", "no mock with that id");
    return Response.json({ notes });
  } catch (error) {
    console.error("could not load the round notes", error);
    await reportError(error);
    return errorResponse(503, "UNAVAILABLE", "could not load the round notes right now, please try again");
  }
}
