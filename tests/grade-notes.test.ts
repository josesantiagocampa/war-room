import { beforeEach, describe, expect, test, vi } from "vitest";
import type { TeamGrade } from "@/lib/grades/grade";
import { explainTeams, factsText, getGradeNotes, noteFacts } from "@/lib/grades/notes";

// Nothing here calls the real model or a database (see llm-client.test.ts for how `vi.hoisted` works).
const fake = vi.hoisted(() => ({
  ask: vi.fn(),
  findMock: vi.fn(),
  findTeams: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/lib/llm/client", () => ({ askClaude: fake.ask }));
vi.mock("@/lib/db", () => ({
  prisma: { mock: { findUnique: fake.findMock, updateMany: fake.save }, team: { findMany: fake.findTeams } },
}));

const grade = (teamId: string, changes: Partial<TeamGrade> = {}): TeamGrade => ({
  teamId,
  score: 70,
  letter: "B",
  value: 1.12,
  needsFilled: 2,
  needsCounted: 3,
  tradeNet: 0,
  futuresCount: 0,
  futuresValue: 0,
  ...changes,
});

// NYJ is second of three. Best first, like `gradeDraft` returns them.
const grades = [grade("AAA", { score: 90, letter: "A" }), grade("NYJ"), grade("BBB", { score: 40, letter: "C" })];
const prospects = [
  { id: "p1", name: "Ann Able", position: "QB" as const, boardRank: 3 },
  { id: "p2", name: "Bo Baker", position: "CB" as const, boardRank: 40 },
  { id: "p3", name: "Cy Cole", position: "WR" as const, boardRank: 9 },
];
const mockPicks = [
  { overall: 20, teamId: "NYJ", prospectId: "p2" },
  { overall: 5, teamId: "NYJ", prospectId: "p1" },
  { overall: 6, teamId: "AAA", prospectId: "p3" },
];
const mock = { id: "mock-1", userTeams: ["NYJ"], mockPicks };

const facts = () => noteFacts(grades[1], grades, ["QB", "CB", "WR", "EDGE"], mockPicks, prospects);

// What `explainTeams` handed to the model.
const sent = () => fake.ask.mock.calls[0][0] as { prompt: string; maxTokens: number; purpose: string };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake.ask.mockResolvedValue({ notes: [{ teamId: "NYJ", note: "model words" }] });
  fake.findMock.mockResolvedValue({ gradeNotes: null });
  fake.findTeams.mockResolvedValue([{ id: "NYJ", needs: ["QB", "CB", "WR"] }]);
  fake.save.mockResolvedValue({ count: 1 });
});

describe("noteFacts and factsText", () => {
  test("ranks the team by its place in the table and lists its picks in draft order", () => {
    const f = facts();
    expect(f.rank).toBe(2);
    expect(f.teamCount).toBe(3);
    expect(f.picks.map((pick) => pick.overall)).toEqual([5, 20]);
  });

  test("puts every number the model may use in the text, and no other team's player", () => {
    const text = factsText(facts());
    expect(text).toContain("Grade B, score 70, ranked 2 of 3");
    expect(text).toContain("Value 112%");
    expect(text).toContain("filled 2 of 3");
    expect(text).toContain("pick 5 Ann Able (QB, ranked 3 on the board)");
    expect(text).not.toContain("Cy Cole");
  });

  test("says so when there were no trades and no futures moved", () => {
    expect(factsText(facts())).toContain("no trade points; no change in 2028 and 2029 picks");
  });

  test("shows trade points and futures with their sign", () => {
    const f = noteFacts(grade("NYJ", { tradeNet: 12.34, futuresCount: -2, futuresValue: -9 }), grades, [], mockPicks, prospects);
    expect(factsText(f)).toContain("+12.3 trade points; -2 picks in 2028 and 2029");
  });
});

describe("explainTeams", () => {
  test("returns what the model wrote, asking for room for each team", async () => {
    expect(await explainTeams("mock-1", [facts()])).toEqual({ NYJ: "model words" });
    expect(sent().purpose).toBe("grade_notes");
    expect(sent().maxTokens).toBe(180);
  });

  test("drops a note for a team that was not asked about", async () => {
    fake.ask.mockResolvedValue({
      notes: [
        { teamId: "NYJ", note: "mine" },
        { teamId: "AAA", note: "not asked" },
      ],
    });
    expect(await explainTeams("mock-1", [facts()])).toEqual({ NYJ: "mine" });
  });

  test("gives null when the model gave nothing usable", async () => {
    fake.ask.mockResolvedValue({ notes: [] });
    expect(await explainTeams("mock-1", [facts()])).toBeNull();
  });

  test("makes no call when there is no team to explain", async () => {
    expect(await explainTeams("mock-1", [])).toBeNull();
    expect(fake.ask).not.toHaveBeenCalled();
  });
});

describe("getGradeNotes", () => {
  test("returns saved notes without asking the model", async () => {
    fake.findMock.mockResolvedValue({ gradeNotes: { NYJ: "saved words" } });
    expect(await getGradeNotes(mock, grades, prospects)).toEqual({ NYJ: "saved words" });
    expect(fake.ask).not.toHaveBeenCalled();
  });

  test("writes the notes the first time and saves them only while none are saved", async () => {
    expect(await getGradeNotes(mock, grades, prospects)).toEqual({ NYJ: "model words" });
    const { where, data } = fake.save.mock.calls[0][0];
    expect(where.id).toBe("mock-1");
    expect(where.gradeNotes).toHaveProperty("equals"); // the "is still null" check
    expect(data).toEqual({ gradeNotes: { NYJ: "model words" } });
  });

  test("saves nothing when the model gave nothing, so a later view tries again", async () => {
    fake.ask.mockResolvedValue({ notes: [] });
    expect(await getGradeNotes(mock, grades, prospects)).toEqual({});
    expect(fake.save).not.toHaveBeenCalled();
  });

  test("explains only the user's teams that have a grade", async () => {
    expect(await getGradeNotes({ ...mock, userTeams: ["ZZZ"] }, grades, prospects)).toEqual({});
    expect(fake.ask).not.toHaveBeenCalled();
  });

  test("still returns the notes when saving them fails", async () => {
    fake.save.mockRejectedValue(new Error("database down"));
    expect(await getGradeNotes(mock, grades, prospects)).toEqual({ NYJ: "model words" });
  });

  test("returns nothing, and does not throw, when the database cannot be read", async () => {
    fake.findMock.mockRejectedValue(new Error("database down"));
    expect(await getGradeNotes(mock, grades, prospects)).toEqual({});
  });
});
