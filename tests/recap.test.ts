import { beforeEach, describe, expect, test, vi } from "vitest";
import type { TeamGrade } from "@/lib/grades/grade";
import {
  getRecap,
  LIST_SIZE,
  MIN_GAP,
  recapFacts,
  recapText,
  writeRecap,
  type MockPickRow,
  type ProspectRow,
  type TradeRow,
} from "@/lib/grades/recap";

// Nothing here calls the real model or a database (see llm-client.test.ts for how `vi.hoisted` works).
// The facts tests below are pure and use none of these fakes.
const fake = vi.hoisted(() => ({
  ask: vi.fn(),
  findMock: vi.fn(),
  findTrades: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/lib/llm/client", () => ({ askClaude: fake.ask }));
vi.mock("@/lib/db", () => ({
  prisma: { mock: { findUnique: fake.findMock, updateMany: fake.save }, trade: { findMany: fake.findTrades } },
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake.ask.mockResolvedValue({ recap: "  model words  " });
  fake.findMock.mockResolvedValue({ recap: null });
  fake.findTrades.mockResolvedValue([]);
  fake.save.mockResolvedValue({ count: 1 });
});

// Player "pN" has board rank N. Picking him at pick `overall` gives a gap of overall - N.
const prospect = (boardRank: number): ProspectRow => ({
  id: `p${boardRank}`,
  name: `Player ${boardRank}`,
  position: "QB",
  boardRank,
});
const pick = (overall: number, boardRank: number, teamId = "AAA"): MockPickRow => ({
  overall,
  teamId,
  prospectId: `p${boardRank}`,
});

const grade = (teamId: string, letter: string, score: number): TeamGrade => ({
  teamId,
  letter,
  score,
  value: 1,
  needsFilled: 1,
  needsCounted: 1,
  tradeNet: 0,
  futuresCount: 0,
  futuresValue: 0,
});

const trade = (cpuReceives: number, cpuGives: number, userTeamId = "NYJ", cpuTeamId = "DAL"): TradeRow => ({
  userTeamId,
  cpuTeamId,
  cpuReceives,
  cpuGives,
});

const grades = [grade("NYJ", "A", 90), grade("DAL", "B", 60), grade("BUF", "D", 10)];

// Ranks 1 to 100 so every pick below has a prospect.
const prospects = Array.from({ length: 100 }, (_, i) => prospect(i + 1));

describe("recapFacts: steals and reaches", () => {
  test("a player taken later than ranked is a steal, earlier is a reach", () => {
    // rank 5 at pick 30 (25 late), rank 60 at pick 20 (40 early)
    const facts = recapFacts([pick(30, 5), pick(20, 60)], prospects, [], grades, []);
    expect(facts.steals.map((s) => [s.name, s.gap])).toEqual([["Player 5", 25]]);
    expect(facts.reaches.map((r) => [r.name, r.gap])).toEqual([["Player 60", 40]]);
  });

  test("a gap just under the minimum is left out and exactly the minimum is kept", () => {
    const facts = recapFacts(
      [pick(10 + MIN_GAP - 1, 10), pick(50 + MIN_GAP, 50), pick(20, 20 + MIN_GAP - 1), pick(30, 30 + MIN_GAP)],
      prospects,
      [],
      grades,
      [],
    );
    expect(facts.steals.map((s) => s.overall)).toEqual([50 + MIN_GAP]);
    expect(facts.reaches.map((r) => r.overall)).toEqual([30]);
  });

  test("keeps only the biggest few, biggest gap first", () => {
    const picks = [pick(20, 1), pick(40, 2), pick(30, 3), pick(60, 4), pick(50, 5)]; // gaps 19, 38, 27, 56, 45
    const facts = recapFacts(picks, prospects, [], grades, []);
    expect(facts.steals).toHaveLength(LIST_SIZE);
    expect(facts.steals.map((s) => s.gap)).toEqual([56, 45, 38]);
  });

  test("equal gaps go to the earlier pick, whatever order the picks came in", () => {
    const forwards = recapFacts([pick(30, 10), pick(40, 20)], prospects, [], grades, []);
    const backwards = recapFacts([pick(40, 20), pick(30, 10)], prospects, [], grades, []);
    expect(forwards.steals.map((s) => s.overall)).toEqual([30, 40]);
    expect(backwards.steals).toEqual(forwards.steals);
  });

  test("a pick with no player, or a player we do not know, is skipped", () => {
    const facts = recapFacts([{ overall: 30, teamId: "AAA", prospectId: null }, pick(40, 500)], prospects, [], grades, []);
    expect(facts.steals).toEqual([]);
    expect(facts.reaches).toEqual([]);
  });

  test("names the team that holds the pick now", () => {
    const facts = recapFacts([pick(30, 5, "DAL")], prospects, [], grades, []);
    expect(facts.steals[0].teamId).toBe("DAL");
  });
});

describe("recapFacts: trades and grades", () => {
  test("counts every trade and lists the ones that moved the most points", () => {
    const trades = [trade(100, 90), trade(300, 310), trade(50, 40), trade(200, 150), trade(10, 12)];
    const facts = recapFacts([], prospects, trades, grades, []);
    expect(facts.tradeCount).toBe(5);
    expect(facts.bigTrades.map((t) => [t.userSent, t.cpuSent])).toEqual([
      [300, 310],
      [200, 150],
      [100, 90],
    ]);
  });

  test("a draft with no trades has none to list", () => {
    const facts = recapFacts([], prospects, [], grades, []);
    expect(facts.tradeCount).toBe(0);
    expect(facts.bigTrades).toEqual([]);
  });

  test("best is the top of the table and worst is the bottom", () => {
    const facts = recapFacts([], prospects, [], grades, []);
    expect(facts.best).toEqual({ teamId: "NYJ", letter: "A", score: 90 });
    expect(facts.worst).toEqual({ teamId: "BUF", letter: "D", score: 10 });
  });

  test("with one graded team there is a best and no worst; with none there is neither", () => {
    expect(recapFacts([], prospects, [], [grade("NYJ", "A", 90)], []).worst).toBeNull();
    const none = recapFacts([], prospects, [], [], []);
    expect(none.best).toBeNull();
    expect(none.worst).toBeNull();
  });

  test("your teams are the graded ones you play, and a team with no grade is left out", () => {
    const facts = recapFacts([], prospects, [], grades, ["BUF", "NYJ", "KC"]);
    expect(facts.yours.map((g) => g.teamId)).toEqual(["NYJ", "BUF"]); // table order, KC had no picks
  });
});

describe("recapText", () => {
  test("puts the numbers the model may repeat in the text", () => {
    const facts = recapFacts([pick(30, 5, "DAL")], prospects, [trade(241, 230.5)], grades, ["NYJ"]);
    const text = recapText(facts);
    expect(text).toContain("Best grade: NYJ A (score 90). Lowest grade: BUF D (score 10).");
    expect(text).toContain("Your teams: NYJ A (score 90).");
    expect(text).toContain("pick 30, DAL took Player 5 (QB, ranked 5 on the board), 25 spots later than ranked");
    expect(text).toContain("Trades made: 1. Biggest: NYJ and DAL (NYJ sent 241.0 chart points, DAL sent 230.5)");
  });

  test("says so when a list is empty, so the model has nothing to fill in", () => {
    const text = recapText(recapFacts([], prospects, [], [], []));
    expect(text).toContain("Best grade: none. Lowest grade: none.");
    expect(text).toContain("Your teams: none graded.");
    expect(text).toContain(`none, nobody fell ${MIN_GAP} or more spots`);
    expect(text).toContain(`none, nobody went ${MIN_GAP} or more spots early`);
    expect(text).toContain("Trades made: 0.");
    expect(text).not.toContain("Biggest:");
  });
});

// What `writeRecap` handed to the model.
const sent = () =>
  fake.ask.mock.calls[0][0] as { prompt: string; purpose: string; maxTokens: number; endOfDraft: boolean };

describe("writeRecap", () => {
  test("returns what the model wrote, trimmed, and asks as an end-of-draft call", async () => {
    const facts = recapFacts([pick(30, 5)], prospects, [], grades, ["NYJ"]);
    expect(await writeRecap("mock-1", facts)).toBe("model words");
    expect(sent().purpose).toBe("recap");
    expect(sent().endOfDraft).toBe(true);
    expect(sent().maxTokens).toBe(400);
    expect(sent().prompt).toBe(recapText(facts));
  });

  test("gives null when the model gave nothing usable (the fallback is an empty text)", async () => {
    fake.ask.mockResolvedValue({ recap: "" });
    expect(await writeRecap("mock-1", recapFacts([], prospects, [], grades, []))).toBeNull();
  });

  test("gives null for a reply of only spaces", async () => {
    fake.ask.mockResolvedValue({ recap: "   " });
    expect(await writeRecap("mock-1", recapFacts([], prospects, [], grades, []))).toBeNull();
  });
});

describe("getRecap", () => {
  const mock = { id: "mock-1", userTeams: ["NYJ"], mockPicks: [pick(30, 5, "DAL")] };

  test("returns the saved recap without asking the model or reading trades", async () => {
    fake.findMock.mockResolvedValue({ recap: "saved words" });
    expect(await getRecap(mock, grades, prospects)).toBe("saved words");
    expect(fake.ask).not.toHaveBeenCalled();
    expect(fake.findTrades).not.toHaveBeenCalled();
  });

  test("writes the recap the first time and saves it only while none is saved", async () => {
    expect(await getRecap(mock, grades, prospects)).toBe("model words");
    expect(fake.save).toHaveBeenCalledWith({ where: { id: "mock-1", recap: null }, data: { recap: "model words" } });
  });

  test("writes it from the accepted trades of this mock only", async () => {
    fake.findTrades.mockResolvedValue([trade(241, 230.5)]);
    await getRecap(mock, grades, prospects);
    expect(fake.findTrades.mock.calls[0][0].where).toEqual({ mockId: "mock-1", accepted: true });
    expect(sent().prompt).toContain("Trades made: 1.");
  });

  test("saves nothing when the model gave nothing, so a later view tries again", async () => {
    fake.ask.mockResolvedValue({ recap: "" });
    expect(await getRecap(mock, grades, prospects)).toBeNull();
    expect(fake.save).not.toHaveBeenCalled();
  });

  test("still returns the recap when saving it fails", async () => {
    fake.save.mockRejectedValue(new Error("database down"));
    expect(await getRecap(mock, grades, prospects)).toBe("model words");
  });

  test("returns null, and does not throw, when the mock cannot be read", async () => {
    fake.findMock.mockRejectedValue(new Error("database down"));
    expect(await getRecap(mock, grades, prospects)).toBeNull();
    expect(fake.ask).not.toHaveBeenCalled();
  });

  test("returns null, and does not throw, when the trades cannot be read", async () => {
    fake.findTrades.mockRejectedValue(new Error("database down"));
    expect(await getRecap(mock, grades, prospects)).toBeNull();
    expect(fake.ask).not.toHaveBeenCalled();
  });
});
