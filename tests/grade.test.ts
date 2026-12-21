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

  test("refuses an unfinished pick", () => {
    expect(() => gradeDraft([{ overall: 1, teamId: "AAA", prospectId: null }], teams, prospects, [])).toThrow();
  });
});
