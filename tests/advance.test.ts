import { describe, expect, test } from "vitest";
import type { Position } from "@/generated/prisma/enums";
import { advance, type Pick } from "@/lib/draft/advance";
import type { Candidate, PickTeam } from "@/lib/draft/pick";

function prospect(boardRank: number, position: Position = "WR"): Candidate {
  return { id: `p${boardRank}`, boardRank, position };
}

// A tiny draft: 6 prospects, 3 teams, 6 slots. owner[0] owns pick 1, owner[5] owns pick 6.
const prospects = [1, 2, 3, 4, 5, 6].map((rank) => prospect(rank));
const teams: Record<string, PickTeam> = {
  AAA: { persona: "BEST_AVAILABLE", needs: [] },
  BBB: { persona: "BEST_AVAILABLE", needs: [] },
  CCC: { persona: "BEST_AVAILABLE", needs: [] },
};
const owner = ["AAA", "BBB", "CCC", "CCC", "BBB", "AAA"];

// Ranks 100 to 105 sit so close together that the noise decides who goes first, which is
// what a seed test needs (with ranks 1 to 6 the order is always the same, whatever the seed).
const noisy = [100, 101, 102, 103, 104, 105].map((rank) => prospect(rank));

describe("advance", () => {
  test("returns a copy of the draft when the next pick is the user's", () => {
    const draft: Pick[] = [
      { overall: 1, prospectId: "p1", team: "AAA" },
      { overall: 2, prospectId: "p2", team: "BBB" },
    ];

    // The user is CCC, who owns pick 3, so no CPU pick happens.
    const result = advance(draft, prospects, teams, owner, ["CCC"], 1);

    expect(result).toEqual(draft); // same contents
    expect(result).not.toBe(draft); // but a different array
    expect(draft).toHaveLength(2); // and the input was not changed
  });

  test("runs the CPU picks until the user's pick", () => {
    // The user is CCC, who owns pick 3, so picks 1 and 2 are the CPU's.
    const result = advance([], prospects, teams, owner, ["CCC"], 1);

    expect(result).toHaveLength(2);
    expect(result.map((pick) => pick.overall)).toEqual([1, 2]);
    expect(result.map((pick) => pick.team)).toEqual(["AAA", "BBB"]);
  });

  test("makes no CPU pick when the user owns two picks in a row", () => {
    // CCC owns picks 3 and 4. The endpoint has just added the user's pick 3.
    const draft: Pick[] = [
      { overall: 1, prospectId: "p100", team: "AAA" },
      { overall: 2, prospectId: "p101", team: "BBB" },
      { overall: 3, prospectId: "p102", team: "CCC" },
    ];

    const result = advance(draft, noisy, teams, owner, ["CCC"], 1);

    expect(result).toEqual(draft);
  });

  test("a full run fills every slot and never picks a prospect twice", () => {
    const result = advance([], noisy, teams, owner, [], 1);

    expect(result.map((pick) => pick.overall)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.map((pick) => pick.team)).toEqual(owner);
    expect(new Set(result.map((pick) => pick.prospectId)).size).toBe(6);
  });

  test("the same seed gives the same draft, and another seed gives a different one", () => {
    const first = advance([], noisy, teams, owner, [], 1);
    const again = advance([], noisy, teams, owner, [], 1);
    const other = advance([], noisy, teams, owner, [], 2);

    expect(again).toEqual(first);
    expect(other).not.toEqual(first);
  });

  test("stopping and resuming gives the same draft as one full run", () => {
    // Each request starts from nothing but the saved picks and the seed (D35).
    const full = advance([], noisy, teams, owner, [], 5);
    const resumed = advance(full.slice(0, 3), noisy, teams, owner, [], 5);

    expect(resumed).toEqual(full);
  });
});
