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
const offersFor = (
  prospects: Candidate[],
  aaaPicks = [10, 20],
  rows = board({ AAA: aaaPicks }),
  offBoard: { overall: number; teamId: string }[] = [],
) => cpuOffers(rows, offBoard, userTeams, { AAA: team("CB") }, prospects);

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

describe("off-board picks (D54)", () => {
  const late = (...overalls: number[]) => overalls.map((overall) => ({ overall, teamId: "AAA" }));

  test("uses only board picks when they are enough", () => {
    expect(offersFor([player(6)], [10, 20], undefined, late(101, 102))[0].cpuSends).toEqual([10, 20]);
  });

  test("tops the package up with off-board picks when board picks are not enough", () => {
    // 10 and 30 are worth 393.8, short of your 428.5; the cheapest way past it adds the two cheaper picks.
    const [offer] = offersFor([player(6)], [10, 30], undefined, late(101, 102, 103));
    expect(offer.cpuSends).toEqual([10, 30, 102, 103]);
    expect(offer.cpuGives).toBeCloseTo(451.7);
  });

  test("can call with one board pick left, when off-board picks make it a package", () => {
    // Your pick 90 is worth 36.9. AAA's pick 95 (35.5) plus pick 120 (19.5) covers it.
    const rows = board({ NYJ: [90], AAA: [95] });
    const offers = cpuOffers(rows, late(120), userTeams, { AAA: team("CB") }, [player(91)]);
    expect(offers.map((offer) => offer.cpuSends)).toEqual([[95, 120]]);
  });

  test("never offers a package of off-board picks alone", () => {
    // 120 and 121 would cover the 36.9 by themselves, but AAA has no board pick left to anchor them.
    const rows = board({ NYJ: [90] });
    expect(cpuOffers(rows, late(120, 121, 122), userTeams, { AAA: team("CB") }, [player(91)])).toEqual([]);
  });
});

describe("future picks (D55)", () => {
  const owned = (...overalls: number[]) => overalls.map((overall) => ({ overall, teamId: "AAA" }));

  test("offers a future pick when the board and the later 2027 rounds are not enough", () => {
    // 10 and 30 are worth 393.8, short of your 428.5. A 2028 round 1 pick (about 188.6) with pick 10
    // makes 460.4, which clears it by less than any three-pick package.
    const [offer] = offersFor([player(6)], [10, 30], undefined, owned(1001));
    expect(offer.cpuSends).toEqual([10, 1001]);
    expect(offer.cpuGives).toBeCloseTo(271.8 + 188.55);
  });

  test("uses the later 2027 rounds before it touches a future", () => {
    const [offer] = offersFor([player(6)], [10, 30], undefined, owned(1001, 101, 102, 103));
    expect(offer.cpuSends).toEqual([10, 30, 102, 103]);
  });

  test("gives the same offer whatever order the off-board picks arrive in", () => {
    const forward = offersFor([player(6)], [10, 30], undefined, owned(101, 102, 1001, 2001));
    const backward = offersFor([player(6)], [10, 30], undefined, owned(2001, 1001, 102, 101));
    expect(backward).toEqual(forward);
  });

  test("never builds a package of futures alone: one board pick has to be in it", () => {
    // Any three of these futures are worth 565.7 and would cover your 428.5 by themselves, and that
    // would be the cheaper package. AAA's board pick 200 has to come along, so it is four picks.
    const rows = board({ AAA: [200] });
    const [offer] = cpuOffers(rows, owned(1001, 1002, 1003), userTeams, { AAA: team("CB") }, [player(6)]);
    expect(offer.cpuSends).toEqual([200, 1001, 1002, 1003]);
  });

  // Listing every subset of 30 picks would never finish; only groups of 2 to 5 are built.
  test("finishes when a team holds 30 picks and none of them is enough", () => {
    const small = owned(...Array.from({ length: 28 }, (_, i) => 230 + i));
    expect(offersFor([player(6)], [200, 210], undefined, small)).toEqual([]);
  });
});

describe("more than three callers", () => {
  const rows = board({ AAA: [10, 20], BBB: [11, 21], CCC: [12, 18], DDD: [13, 19] });
  const ids = (teams: Record<string, PickTeam>, prospects: Candidate[]) =>
    cpuOffers(rows, [], userTeams, teams, prospects).map((offer) => offer.cpuTeamId);

  test("keeps the three biggest offers for the same player", () => {
    const teams = { AAA: team("CB"), BBB: team("CB"), CCC: team("CB"), DDD: team("CB") };
    expect(ids(teams, [player(6)])).toEqual(["AAA", "CCC", "BBB"]);
  });

  test("puts the team chasing the better player first", () => {
    const teams = { AAA: team("CB"), BBB: team("WR"), CCC: team("CB"), DDD: team("CB") };
    expect(ids(teams, [player(6), player(3, "WR")])).toEqual(["BBB", "AAA", "CCC"]);
  });
});
