import { reportError } from "@/lib/api/report-error";
import { prisma } from "@/lib/db";

// A GET route handler: visiting /api/health runs this function on the server.
// `SELECT 1` needs no tables, so a reply means the network, credentials and driver all work.
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ ok: true });
  } catch (error) {
    console.error("db currently unavailable", error);
    await reportError(error);
    return Response.json({ ok: false }, { status: 503 });
  }
}
