import { describe, expect, test } from "vitest";
import { checkPick, rejectionToError, type PickRejection, type PickRow } from "@/lib/mock-pick";

// Picks 1 and 2 are CPU picks, 3 is the user's (NYJ) and is on the clock, 4 is a CPU team's.
const userTeams = ["NYJ"];
const onTheClock: PickRow[] = [
  { overall: 1, teamId: "AAA", prospectId: "p1" },
  { overall: 2, teamId: "BBB", prospectId: "p2" },
  { overall: 3, teamId: "NYJ", prospectId: null },
  { overall: 4, teamId: "CCC", prospectId: null },
];

describe("checkPick", () => {
  test("accepts the pick on the clock, for a user's team and a free prospect", () => {
    expect(checkPick(onTheClock, userTeams, { overall: 3, prospectId: "p3" })).toEqual({ ok: true });
  });

  test("a double click is a wrong turn: the first click already filled pick 3", () => {
    const afterFirstClick = onTheClock.map((pick) => (pick.overall === 3 ? { ...pick, prospectId: "p3" } : pick));
    expect(checkPick(afterFirstClick, userTeams, { overall: 3, prospectId: "p3" })).toEqual({
      ok: false,
      reason: "wrong_turn",
    });
  });

  test("a pick ahead of the current one is a wrong turn", () => {
    expect(checkPick(onTheClock, userTeams, { overall: 4, prospectId: "p3" })).toEqual({
      ok: false,
      reason: "wrong_turn",
    });
  });

  test("any pick after the draft is over is a wrong turn", () => {
    const finished = onTheClock.map((pick) => ({ ...pick, prospectId: pick.prospectId ?? `p${pick.overall}` }));
    expect(checkPick(finished, userTeams, { overall: 4, prospectId: "p9" })).toEqual({
      ok: false,
      reason: "wrong_turn",
    });
  });

  test("a pick on the clock for a CPU team is not the user's to make", () => {
    const cpuOnTheClock = onTheClock.map((pick) => (pick.overall === 3 ? { ...pick, prospectId: "p3" } : pick));
    expect(checkPick(cpuOnTheClock, userTeams, { overall: 4, prospectId: "p4" })).toEqual({
      ok: false,
      reason: "not_your_team",
    });
  });

  test("a prospect already taken in this mock is rejected", () => {
    expect(checkPick(onTheClock, userTeams, { overall: 3, prospectId: "p1" })).toEqual({
      ok: false,
      reason: "prospect_taken",
    });
  });

  test("a wrong turn is reported before the other reasons", () => {
    // Overall 4 is not on the clock, belongs to a CPU team, and the prospect is taken: all three apply.
    expect(checkPick(onTheClock, userTeams, { overall: 4, prospectId: "p1" })).toEqual({
      ok: false,
      reason: "wrong_turn",
    });
  });

  test("finds the current pick even if the rows arrive out of order", () => {
    const shuffled = [onTheClock[3], onTheClock[2], onTheClock[1], onTheClock[0]];
    expect(checkPick(shuffled, userTeams, { overall: 3, prospectId: "p3" })).toEqual({ ok: true });
  });
});

describe("rejectionToError", () => {
  const reasons: PickRejection[] = ["wrong_turn", "not_your_team", "prospect_taken"];

  test("every rejection is a 409 CONFLICT", () => {
    for (const reason of reasons) {
      const { status, code } = rejectionToError(reason);
      expect(status).toBe(409);
      expect(code).toBe("CONFLICT");
    }
  });

  test("each reason gets its own message, so the browser can tell them apart", () => {
    const messages = reasons.map((reason) => rejectionToError(reason).message);
    expect(new Set(messages).size).toBe(reasons.length);
  });
});
