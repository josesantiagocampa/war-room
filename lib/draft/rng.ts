// Turns the mock's seed and a pick number into one 32-bit starting state.
// The multiply/shift/xor steps are the finalizer from MurmurHash3: flipping one
// input bit flips about half the output bits, so (5, 10) and (10, 5) land far apart.
function mix(seed: number, pick: number): number {
  let h = Math.imul(seed ^ (seed >>> 16), 0x85ebca6b);
  h ^= pick;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) | 0;
}

// mulberry32, started from mix(seed, pick). Every pick gets its own generator, so the
// numbers for pick N never depend on how many numbers earlier picks used (see D35).
// Each call returns a number in [0, 1).
export function createRng(seed: number, pick: number): () => number {
  let state = mix(seed, pick);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
