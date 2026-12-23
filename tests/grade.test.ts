import { describe, expect, test } from "vitest";
import { gradeDraft, type GradeProspect, type GradeTeam } from "@/lib/grades/grade";

const teams: GradeTeam[] = [
  { id: "AAA", needs: ["QB", "WR", "CB"] },
  { id: "BBB", needs: ["QB", "WR", "CB"] },
  { id: "CCC", needs: ["QB", "WR", "CB"] }, // makes no pick in these tests
];

const prospects: GradeProspect[] = [
  { id: "qb1", boardRank: 1, position: "QB" },
  { id: "wr2", boardRank: 2, position: "WR" },
  { id: "rb3", boardRank: 3, position: "RB" },
  { id: "rb150", boardRank: 150, position: "RB" },
];

const pick = (overall: number, teamId: string, prospectId: string) => ({ overall, teamId, prospectId });
const gradeOf = (grades: ReturnType<typeof gradeDraft>, teamId: string) => grades.find((g) => g.teamId === teamId)!;

describe("gradeDraft", () => {
  test("leaves out teams with no picks", () => {
    const grades = gradeDraft([pick(1, "AAA", "qb1"), pick(2, "BBB", "wr2")], teams, prospects, []);
    expect(grades.map((g) => g.teamId).sort()).toEqual(["AAA", "BBB"]);
  });

  test("a player who fell is worth more than the pick used", () => {
    const grades = gradeDraft([pick(10, "AAA", "qb1"), pick(2, "BBB", "rb150")], teams, prospects, []);
    expect(gradeOf(grades, "AAA").value).toBeGreaterThan(1);
    expect(gradeOf(grades, "BBB").value).toBeLessThan(1);
    expect(grades[0].teamId).toBe("AAA");
  });

  test("filling the first need beats filling the second", () => {
    // Same rank and pick values apart from position, so only the needs differ.
    const samePlayers: GradeProspect[] = [
      { id: "a", boardRank: 1, position: "QB" },
      { id: "b", boardRank: 1, position: "WR" },
    ];
    const grades = gradeDraft([pick(1, "AAA", "a"), pick(1, "BBB", "b")], teams, samePlayers, []);
    expect(gradeOf(grades, "AAA").score).toBeGreaterThan(gradeOf(grades, "BBB").score);
    expect(gradeOf(grades, "BBB")).toMatchObject({ needsFilled: 1, needsCounted: 1 });
  });

  test("an accepted trade adds to one side and takes from the other", () => {
    const trade = { userTeamId: "AAA", cpuTeamId: "BBB", cpuReceives: 100, cpuGives: 110 };
    const grades = gradeDraft([pick(1, "AAA", "qb1"), pick(2, "BBB", "wr2")], teams, prospects, [trade]);
    expect(gradeOf(grades, "AAA").tradeNet).toBeCloseTo(10);
    expect(gradeOf(grades, "BBB").tradeNet).toBeCloseTo(-10);
  });

  test("equal drafts get the same score and letter", () => {
    const grades = gradeDraft([pick(1, "AAA", "qb1"), pick(1, "BBB", "qb1")], teams, prospects, []);
    expect(grades[0]).toMatchObject({ score: grades[1].score, letter: grades[1].letter });
  });

  // 1001 = the 2028 round 1 pick of the team at index 0, 1002 = index 1 (futureNumber in future-picks.ts).
  const futureRows = [
    { overall: 1001, teamId: "BBB", originalTeamId: "AAA" }, // AAA sold it to BBB
    { overall: 1002, teamId: "BBB", originalTeamId: "BBB" },
  ];
  const twoPicks = [pick(1, "AAA", "qb1"), pick(2, "BBB", "wr2")];

  test("a team that sold its future shows a loss, the buyer a gain", () => {
    const grades = gradeDraft(twoPicks, teams, prospects, [], futureRows);
    const sold = gradeOf(grades, "AAA");
    const bought = gradeOf(grades, "BBB");
    expect(sold.futuresCount).toBe(-1);
    expect(sold.futuresValue).toBeLessThan(0);
    expect(bought.futuresCount).toBe(1);
    // What one side loses the other gains.
    expect(bought.futuresValue).toBeCloseTo(-sold.futuresValue);
  });

  test("without futures the difference is zero", () => {
    const grades = gradeDraft(twoPicks, teams, prospects, []);
    expect(gradeOf(grades, "AAA")).toMatchObject({ futuresCount: 0, futuresValue: 0 });
  });

  test("2027 off-board picks are not futures", () => {
    // Pick 150 is a 2027 round 5 pick, so it must not count even though AAA started with it.
    const grades = gradeDraft(twoPicks, teams, prospects, [], [{ overall: 150, teamId: "BBB", originalTeamId: "AAA" }]);
    expect(gradeOf(grades, "AAA")).toMatchObject({ futuresCount: 0, futuresValue: 0 });
    expect(gradeOf(grades, "BBB")).toMatchObject({ futuresCount: 0, futuresValue: 0 });
  });

  test("futures never change a score or a letter (D58)", () => {
    const scoresOf = (grades: ReturnType<typeof gradeDraft>) => grades.map((g) => [g.teamId, g.score, g.letter]);
    const without = gradeDraft(twoPicks, teams, prospects, []);
    const withFutures = gradeDraft(twoPicks, teams, prospects, [], futureRows);
    expect(scoresOf(withFutures)).toEqual(scoresOf(without));
  });

  test("refuses an unfinished pick", () => {
    expect(() => gradeDraft([{ overall: 1, teamId: "AAA", prospectId: null }], teams, prospects, [])).toThrow();
  });
});
