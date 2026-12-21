import { describe, expect, test } from "vitest";
import type { Position } from "@/generated/prisma/enums";
import { advance, type Pick } from "@/lib/draft/advance";
import { DEFAULT_PICK_SETTINGS, type Candidate, type PickTeam } from "@/lib/draft/pick";

function prospect(boardRank: number, position: Position = "WR"): Candidate {
  return { id: `p${boardRank}`, boardRank, position, active: true };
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

  test("a team's need for a position drops once it has drafted that position", () => {
    // XXX needs a CB and owns picks 1 and 2. Noise is off (temperature 0) so the scores decide.
    // Pick 1: the rank 1 CB (1.5 with the need boost) beats everything, so XXX takes a CB.
    // Pick 2 with the need gone: WR rank 3 scores 1/3, CB rank 4 scores 1/4, so the WR wins.
    // If the need wrongly stayed, CB rank 4 would score 1.5/4 = 0.375 and beat the WR.
    const board = [prospect(1, "CB"), prospect(3, "WR"), prospect(4, "CB")];
    const needy: Record<string, PickTeam> = {
      XXX: { persona: "NEEDS_DRIVEN", needs: ["CB"] },
    };
    const noNoise = { ...DEFAULT_PICK_SETTINGS, temperature: 0 };

    const result = advance([], board, needy, ["XXX", "XXX"], [], 1, noNoise);

    expect(result.map((pick) => pick.prospectId)).toEqual(["p1", "p3"]);
  });

  test("a hidden player is never picked, and still fills the need once drafted (D43)", () => {
    // p1 was drafted before being hidden. p2 is hidden and undrafted, so it must be skipped.
    const board = [
      { ...prospect(1, "CB"), active: false },
      { ...prospect(2, "WR"), active: false },
      prospect(3, "WR"),
      prospect(4, "CB"),
    ];
    const needy: Record<string, PickTeam> = { XXX: { persona: "NEEDS_DRIVEN", needs: ["CB"] } };
    const noNoise = { ...DEFAULT_PICK_SETTINGS, temperature: 0 };
    const draft: Pick[] = [{ overall: 1, prospectId: "p1", team: "XXX" }];

    const result = advance(draft, board, needy, ["XXX", "XXX"], [], 1, noNoise);

    expect(result.map((pick) => pick.prospectId)).toEqual(["p1", "p3"]);
  });

  test("throws when the draft has more picks than slots", () => {
    // Seven saved picks for a six-slot draft. The teams are right, so only the length is wrong.
    const tooLong: Pick[] = [...owner, "AAA"].map((team, i) => ({
      overall: i + 1,
      prospectId: `p${i + 1}`,
      team,
    }));

    expect(() => advance(tooLong, prospects, teams, owner, [], 1)).toThrow(/7 picks for 6 slots/);
  });

  test("throws when a saved pick is by a team that does not own that slot", () => {
    // Pick 1 belongs to AAA, but the saved row says BBB made it.
    const wrongTeam: Pick[] = [{ overall: 1, prospectId: "p1", team: "BBB" }];

    expect(() => advance(wrongTeam, prospects, teams, owner, [], 1)).toThrow(/AAA owns it/);
  });
});
