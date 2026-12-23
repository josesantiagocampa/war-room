import { describe, expect, test } from "vitest";
import type { Position } from "@/generated/prisma/enums";
import { advance, type Pick } from "@/lib/draft/advance";
import type { Candidate, PickTeam } from "@/lib/draft/pick";
import { applyTrade, findOffer, tradePool, tradeRejectionToError, tradeSchema } from "@/lib/mock-trade";
import { evaluateTrade } from "@/lib/trades/trades";

// Pick 1 is made. NYJ (the user) is on the clock at 2 and also holds 5.
const rows = [
  { overall: 1, round: 1, teamId: "AAA", prospectId: "p1" },
  { overall: 2, round: 1, teamId: "NYJ", prospectId: null },
  { overall: 3, round: 1, teamId: "AAA", prospectId: null },
  { overall: 4, round: 1, teamId: "AAA", prospectId: null },
  { overall: 5, round: 1, teamId: "NYJ", prospectId: null },
];

// The user moves down: sends pick 2, gets picks 3 and 4.
const moveDown = { userTeamId: "NYJ", cpuTeamId: "AAA", userSends: [2], cpuSends: [3, 4] };

describe("tradeSchema", () => {
  const body = { overall: 2, ...moveDown };

  test("accepts a normal offer", () => {
    expect(tradeSchema.safeParse(body).success).toBe(true);
  });

  test.each([
    ["an empty side", { ...body, userSends: [] }],
    ["six picks on a side", { ...body, cpuSends: [3, 4, 5, 6, 7, 8] }],
    ["a pick number past the last pick", { ...body, userSends: [258] }],
    ["a number between 2027 and the future picks", { ...body, userSends: [1000] }],
    ["a number past the last 2028 pick", { ...body, userSends: [1225] }],
    ["a number past the last 2029 pick", { ...body, userSends: [2225] }],
    ["a year that is not in the game", { ...body, userSends: [3001] }],
    ["a missing team", { ...body, cpuTeamId: "" }],
  ])("rejects %s", (_name, bad) => {
    expect(tradeSchema.safeParse(bad).success).toBe(false);
  });

  test("accepts picks from the later rounds, up to 257", () => {
    expect(tradeSchema.safeParse({ ...body, cpuSends: [102, 257] }).success).toBe(true);
  });

  test("accepts 2028 and 2029 picks", () => {
    expect(tradeSchema.safeParse({ ...body, cpuSends: [1001, 1224, 2001, 2224] }).success).toBe(true);
  });
});

describe("tradePool", () => {
  const offBoard = [
    { overall: 120, teamId: "AAA" },
    { overall: 130, teamId: "AAA" },
  ];
  // NYJ sends pick 5 (round 1) and gets two round-4 picks, which are not on the board.
  const offer = { userTeamId: "NYJ", cpuTeamId: "AAA", userSends: [5], cpuSends: [120, 130] };

  test("adds the off-board picks as unused, after the board", () => {
    const pool = tradePool(rows, offBoard);
    expect(pool).toHaveLength(rows.length + 2);
    expect(pool[rows.length]).toEqual({ overall: 120, teamId: "AAA", prospectId: null });
  });

  test("lets a trade use an off-board pick, which the board alone does not know", () => {
    expect(evaluateTrade(tradePool(rows, offBoard), ["NYJ"], "BEST_AVAILABLE", offer)).toMatchObject({ ok: true });
    expect(evaluateTrade(rows, ["NYJ"], "BEST_AVAILABLE", offer)).toEqual({ ok: false, reason: "pick_unavailable" });
  });

  test("does not change the board it was given", () => {
    tradePool(rows, offBoard);
    expect(rows).toHaveLength(5);
  });

  test("lets a trade use future picks, which sit off the board with the later rounds", () => {
    // 1001 is a 2028 round 1 pick and 1033 a 2028 round 2 pick. NYJ sends pick 5 and gets both.
    const futures = [...offBoard, { overall: 1001, teamId: "AAA" }, { overall: 1033, teamId: "AAA" }];
    const forFutures = { userTeamId: "NYJ", cpuTeamId: "AAA", userSends: [5], cpuSends: [1001, 1033] };
    expect(evaluateTrade(tradePool(rows, futures), ["NYJ"], "BEST_AVAILABLE", forFutures)).toMatchObject({
      ok: true,
    });
  });
});

describe("applyTrade", () => {
  test("swaps the owners of the traded picks and keeps every other field", () => {
    expect(applyTrade(rows, moveDown).map((row) => row.teamId)).toEqual(["AAA", "AAA", "NYJ", "NYJ", "NYJ"]);
    expect(applyTrade(rows, moveDown)[1]).toEqual({ overall: 2, round: 1, teamId: "AAA", prospectId: null });
  });

  test("does not change the rows it was given", () => {
    applyTrade(rows, moveDown);
    expect(rows[1].teamId).toBe("NYJ");
  });
});

describe("advance after a trade", () => {
  const prospects: Candidate[] = [1, 2, 3, 4, 5].map((rank) => ({
    id: `p${rank}`,
    boardRank: rank,
    position: "WR" as Position,
    active: true,
  }));
  const teams: Record<string, PickTeam> = {
    AAA: { persona: "BEST_AVAILABLE", needs: [] },
    NYJ: { persona: "BEST_AVAILABLE", needs: [] },
  };

  test("the CPU makes the pick you traded away, then stops at the pick you received", () => {
    const owner = applyTrade(rows, moveDown).map((row) => row.teamId);
    const saved: Pick[] = [{ overall: 1, prospectId: "p1", team: "AAA" }];
    const draft = advance(saved, prospects, teams, owner, ["NYJ"], 1);

    expect(draft.map((pick) => pick.team)).toEqual(["AAA", "AAA"]);
    expect(draft[1].overall).toBe(2);
  });
});

describe("findOffer", () => {
  const offers = [moveDown];
  const body = { overall: 2, cpuTeamId: "AAA", cpuSends: [4, 3] };

  test("finds the server's offer whatever order the picks arrive in", () => {
    expect(findOffer(offers, body)).toBe(moveDown);
  });

  test.each([
    ["another team", { ...body, cpuTeamId: "BBB" }],
    ["different picks", { ...body, cpuSends: [3, 5] }],
    ["only some of the picks", { ...body, cpuSends: [3] }],
  ])("finds nothing for %s", (_name, changed) => {
    expect(findOffer(offers, changed)).toBeUndefined();
  });
});

describe("tradeRejectionToError", () => {
  test("a broken rule is 400, a pick that is gone is 409", () => {
    expect(tradeRejectionToError("needs_more_picks")).toMatchObject({ status: 400, code: "BAD_BODY" });
    expect(tradeRejectionToError("pick_unavailable")).toMatchObject({ status: 409, code: "CONFLICT" });
  });
});
