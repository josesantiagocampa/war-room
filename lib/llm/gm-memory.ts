// What a CPU GM remembers about your earlier offers in this mock (D61). Pure: the rows are read
// elsewhere, and the text built here only describes them. The model is told these facts and nothing
// in them can change a verdict, which was decided by code before any of this runs.

export type PastOffer = { accepted: boolean; cpuReceives: number; cpuGives: number };

// The GM looks back this far. More would cost tokens and add little to a one-sentence reply.
export const MEMORY_SIZE = 3;

// One earlier offer in words: the verdict and how much value it brought, as a share of what the GM
// gave up. The share is worked out here so the model repeats a number rather than doing arithmetic.
function describe({ accepted, cpuReceives, cpuGives }: PastOffer): string {
  const verdict = accepted ? "accepted" : "declined";
  // A legal offer always has a CPU side above 0; the guard keeps a bad row from printing NaN or Infinity.
  if (!(cpuGives > 0)) return verdict;
  return `${verdict} (you offered ${Math.round((cpuReceives / cpuGives) * 100)}% of the value they gave up)`;
}

// `past` is oldest first, the order the rows were made in. Returns null when there is nothing to
// remember, so the caller can leave the prompt exactly as it was.
export function gmMemory(past: PastOffer[]): string | null {
  // `slice(-n)` keeps the last n items; with fewer than n it keeps them all, and an empty list stays empty.
  const recent = past.slice(-MEMORY_SIZE);
  if (recent.length === 0) return null;
  return `Earlier offers from you in this mock, oldest first: ${recent.map(describe).join("; ")}.`;
}
