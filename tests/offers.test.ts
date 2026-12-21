import { describe, expect, test } from "vitest";
import type { Candidate, PickTeam } from "@/lib/draft/pick";
import type { PickRow } from "@/lib/mock-pick";
import { cpuOffers, withinReach } from "@/lib/trades/offers";

// NYJ is the user's team and is on the clock at pick 5. Every other team is run by the CPU.
const userTeams = ["NYJ"];

const team = (...needs: PickTeam["needs"]): PickTeam => ({ persona: "BEST_AVAILABLE", needs });

const board = (owners: Record<string, number[]>): PickRow[] =>
  Object.entries({ NYJ: [5], ...owners }).flatMap(([teamId, overalls]) =>
    overalls.map((overall) => ({ overall, teamId, prospectId: null })),
  );

const player = (boardRank: number, position: Candidate["position"] = "CB"): Candidate => ({
  id: `${position}${boardRank}`,
  boardRank,
  position,
  active: true,
});

const hidden = (boardRank: number): Candidate => ({ ...player(boardRank), active: false });

// One CPU team, AAA, that needs a cornerback and picks at 10 and 20.
const offersFor = (prospects: Candidate[], aaaPicks = [10, 20], rows = board({ AAA: aaaPicks })) =>
  cpuOffers(rows, userTeams, { AAA: team("CB") }, prospects);

describe("withinReach", () => {
  test("allows fewer spots at the top of the draft than later", () => {
    expect([withinReach(7, 5), withinReach(8, 5)]).toEqual([true, false]);
    expect([withinReach(15, 10), withinReach(16, 10)]).toEqual([true, false]);
    expect([withinReach(91, 80), withinReach(92, 80)]).toEqual([true, false]);
  });

  test("is false past the end of the value chart", () => {
    expect(withinReach(102, 101)).toBe(false);
  });
});

describe("who calls", () => {
  test("calls when the next cornerback is out of reach at its own pick", () => {
    expect(offersFor([player(6), player(17)])).toEqual([
      {
        userTeamId: "NYJ",
        cpuTeamId: "AAA",
        userSends: [5],
        cpuSends: [10, 20],
        cpuReceives: 428.5,
        cpuGives: expect.closeTo(453.9),
      },
    ]);
  });

  test("waits when the next cornerback will do", () => {
    expect(offersFor([player(6), player(11)])).toEqual([]);
  });

  test("does not count a second cornerback who will also be gone", () => {
    expect(offersFor([player(6), player(7)])).toHaveLength(1);
  });

  test("does not move up for a player who is a reach at the pick on the clock", () => {
    expect(offersFor([player(8)])).toEqual([]);
  });

  test("does not call for a position it does not need", () => {
    expect(offersFor([player(6, "WR")])).toEqual([]);
  });

  test("does not call for a position it has already drafted", () => {
    const rows = [...board({ AAA: [10, 20] }), { overall: 2, teamId: "AAA", prospectId: "CB1" }];
    expect(offersFor([player(1), player(6)], [10, 20], rows)).toEqual([]);
  });

  test("does not move up for a hidden player (D43)", () => {
    expect(offersFor([hidden(6)])).toEqual([]);
  });

  test("counts a drafted player who is now hidden (D43)", () => {
    const rows = [...board({ AAA: [10, 20] }), { overall: 2, teamId: "AAA", prospectId: "CB1" }];
    expect(offersFor([hidden(1), player(6)], [10, 20], rows)).toEqual([]);
  });

  test("never calls on a CPU team's pick", () => {
    const rows = [...board({ AAA: [10, 20] }), { overall: 4, teamId: "BBB", prospectId: null }];
    expect(offersFor([player(6)], [10, 20], rows)).toEqual([]);
  });
});

describe("what is offered", () => {
  test("takes the cheapest package that covers your pick", () => {
    expect(offersFor([player(6)], [10, 20, 30])[0].cpuSends).toEqual([10, 20]);
  });

  test("uses a third pick when two are not enough", () => {
    expect(offersFor([player(6)], [10, 30, 33])[0].cpuSends).toEqual([10, 30, 33]);
  });

  test("makes no offer with only one pick, or with too little value", () => {
    expect(offersFor([player(6)], [10])).toEqual([]);
    expect(offersFor([player(6)], [40, 50])).toEqual([]);
  });

  test("makes no offer when the cheapest package is over 150% of your pick", () => {
    expect(offersFor([player(6)], [7, 8])).toEqual([]);
  });
});

describe("more than three callers", () => {
  const rows = board({ AAA: [10, 20], BBB: [11, 21], CCC: [12, 18], DDD: [13, 19] });
  const ids = (teams: Record<string, PickTeam>, prospects: Candidate[]) =>
    cpuOffers(rows, userTeams, teams, prospects).map((offer) => offer.cpuTeamId);

  test("keeps the three biggest offers for the same player", () => {
    const teams = { AAA: team("CB"), BBB: team("CB"), CCC: team("CB"), DDD: team("CB") };
    expect(ids(teams, [player(6)])).toEqual(["AAA", "CCC", "BBB"]);
  });

  test("puts the team chasing the better player first", () => {
    const teams = { AAA: team("CB"), BBB: team("WR"), CCC: team("CB"), DDD: team("CB") };
    expect(ids(teams, [player(6), player(3, "WR")])).toEqual(["BBB", "AAA", "CCC"]);
  });
});
