import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ProspectRow } from "@/lib/grades/recap";
import {
  getRoundNotes,
  MIN_RUN,
  roundFacts,
  roundText,
  savedRoundNotes,
  writeRoundNote,
  type RoundPickRow,
  type RoundTradeRow,
} from "@/lib/grades/round-notes";

// Nothing here calls the real model or a database (see llm-client.test.ts for how `vi.hoisted` works).
// The facts tests below are pure and use none of these fakes.
const fake = vi.hoisted(() => ({
  ask: vi.fn(),
  findMock: vi.fn(),
  findProspects: vi.fn(),
  findNotes: vi.fn(),
  saveNotes: vi.fn(),
}));
vi.mock("@/lib/llm/client", () => ({ askClaude: fake.ask }));
vi.mock("@/lib/db", () => ({
  prisma: {
    mock: { findUnique: fake.findMock },
    prospect: { findMany: fake.findProspects },
    roundNote: { findMany: fake.findNotes, createMany: fake.saveNotes },
  },
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake.ask.mockResolvedValue({ commentary: "  model words  " });
  fake.findProspects.mockResolvedValue(Array.from({ length: 100 }, (_, i) => prospect(i + 1)));
  fake.findNotes.mockResolvedValue([]);
  fake.saveNotes.mockResolvedValue({ count: 1 });
});

// Player "pN" has board rank N and the given position.
const prospect = (boardRank: number, position: ProspectRow["position"] = "QB"): ProspectRow => ({
  id: `p${boardRank}`,
  name: `Player ${boardRank}`,
  position,
  boardRank,
});
const pick = (overall: number, boardRank: number, round: number, teamId = "AAA"): RoundPickRow => ({
  overall,
  round,
  teamId,
  prospectId: `p${boardRank}`,
});
const trade = (atOverall: number, cpuReceives = 100, cpuGives = 90): RoundTradeRow => ({
  atOverall,
  userTeamId: "NYJ",
  cpuTeamId: "DAL",
  cpuReceives,
  cpuGives,
});

const prospects = Array.from({ length: 100 }, (_, i) => prospect(i + 1));

describe("roundFacts", () => {
  test("counts only the picks of that round", () => {
    // pick 5 (round 1) is a steal of 25 spots; pick 40 (round 2) is a steal of 35 spots.
    const picks = [pick(30, 5, 1), pick(40, 5, 2)];
    const round1 = roundFacts(1, picks, [...prospects], [], []);
    expect(round1.pickCount).toBe(1);
    expect(round1.steals.map((s) => s.overall)).toEqual([30]);
    expect(roundFacts(2, picks, [...prospects], [], []).steals.map((s) => s.overall)).toEqual([40]);
  });

  test("a position runs only once it has been taken MIN_RUN times, and the biggest run comes first", () => {
    const ps = [
      ...[1, 2, 3, 4].map((rank) => prospect(rank, "WR")),
      ...[5, 6, 7].map((rank) => prospect(rank, "QB")),
      ...[8, 9].map((rank) => prospect(rank, "CB")),
    ];
    const picks = ps.map((p, i) => pick(i + 1, p.boardRank, 1));
    expect(MIN_RUN).toBe(3);
    expect(roundFacts(1, picks, ps, [], []).positions).toEqual([
      { position: "WR", count: 4 },
      { position: "QB", count: 3 },
    ]);
  });

  test("lists at most the two biggest runs", () => {
    const ps = [
      ...[1, 2, 3, 4, 5].map((rank) => prospect(rank, "WR")),
      ...[6, 7, 8, 9].map((rank) => prospect(rank, "QB")),
      ...[10, 11, 12].map((rank) => prospect(rank, "CB")),
    ];
    const picks = ps.map((p, i) => pick(i + 1, p.boardRank, 1));
    expect(roundFacts(1, picks, ps, [], []).positions.map((p) => p.position)).toEqual(["WR", "QB"]);
  });

  test("a trade belongs to the round of the pick that was on the clock", () => {
    const picks = [pick(10, 10, 1), pick(40, 40, 2)];
    const trades = [trade(10, 300, 310), trade(40, 50, 40), trade(41)]; // the last was in no round of this mock
    const round1 = roundFacts(1, picks, prospects, trades, []);
    expect(round1.tradeCount).toBe(1);
    expect(round1.bigTrades.map((t) => t.userSent)).toEqual([300]);
    expect(roundFacts(2, picks, prospects, trades, []).tradeCount).toBe(1);
  });

  test("lists your picks of the round in draft order, and nobody else's", () => {
    const picks = [pick(20, 20, 1, "NYJ"), pick(5, 5, 1, "AAA"), pick(10, 10, 1, "NYJ")];
    const { yours } = roundFacts(1, picks, prospects, [], ["NYJ"]);
    expect(yours.map((p) => p.overall)).toEqual([10, 20]);
  });

  test("a pick with no player yet is skipped", () => {
    const facts = roundFacts(1, [{ overall: 1, round: 1, teamId: "NYJ", prospectId: null }], prospects, [], ["NYJ"]);
    expect(facts.yours).toEqual([]);
    expect(facts.positions).toEqual([]);
  });
});

describe("roundText", () => {
  test("puts what the model may repeat in the text", () => {
    const ps = [...[1, 2, 3].map((rank) => prospect(rank, "WR")), prospect(60, "QB")];
    const picks = [pick(1, 1, 1, "NYJ"), pick(2, 2, 1), pick(3, 3, 1), pick(20, 60, 1)];
    const text = roundText(roundFacts(1, picks, ps, [trade(1, 241, 230.5)], ["NYJ"]));
    expect(text).toContain("Round 1 of the draft is complete (4 picks).");
    expect(text).toContain("Positions taken most often: WR 3 times.");
    expect(text).toContain("pick 20, AAA took Player 60 (QB, ranked 60 on the board), 40 spots earlier than ranked");
    expect(text).toContain("Trades made during this round: 1. Biggest: NYJ and DAL (NYJ sent 241.0 chart points, DAL sent 230.5)");
    expect(text).toContain("Picks by your teams this round: pick 1, NYJ took Player 1 (WR, ranked 1 on the board).");
  });

  test("says so when a list is empty", () => {
    const text = roundText(roundFacts(1, [pick(1, 1, 1)], prospects, [], []));
    expect(text).toContain(`none, no position went ${MIN_RUN} or more times`);
    expect(text).toContain("none, nobody fell 10 or more spots");
    expect(text).toContain("none, nobody went 10 or more spots early");
    expect(text).toContain("Trades made during this round: 0.");
    expect(text).not.toContain("Biggest:");
    expect(text).toContain("Picks by your teams this round: none.");
  });
});

// What `writeRoundNote` handed to the model.
const sent = () => fake.ask.mock.calls[0][0] as { prompt: string; purpose: string; maxTokens: number; endOfDraft: boolean };

describe("writeRoundNote", () => {
  test("returns what the model wrote, trimmed, and asks as an end-of-draft call", async () => {
    const facts = roundFacts(1, [pick(1, 1, 1)], prospects, [], []);
    expect(await writeRoundNote("mock-1", facts)).toBe("model words");
    expect(sent().purpose).toBe("round_note");
    expect(sent().endOfDraft).toBe(true);
    expect(sent().maxTokens).toBe(250);
    expect(sent().prompt).toBe(roundText(facts));
  });

  test("gives null when the model gave nothing usable (the fallback is an empty text)", async () => {
    fake.ask.mockResolvedValue({ commentary: "" });
    expect(await writeRoundNote("mock-1", roundFacts(1, [pick(1, 1, 1)], prospects, [], []))).toBeNull();
  });
});

// A mock of `rounds` rounds with two picks a round. Round r holds picks 2r-1 and 2r; `open` lists rounds whose picks have no player yet.
const mockRow = (rounds: number, open: number[] = [], notes: { round: number; text: string }[] = []) => ({
  rounds,
  userTeams: ["NYJ"],
  roundNotes: notes,
  trades: [],
  mockPicks: Array.from({ length: rounds * 2 }, (_, i) => {
    const round = Math.floor(i / 2) + 1;
    return { overall: i + 1, round, teamId: "AAA", prospectId: open.includes(round) ? null : `p${i + 1}` };
  }),
});

describe("getRoundNotes", () => {
  test("is null when there is no such mock", async () => {
    fake.findMock.mockResolvedValue(null);
    expect(await getRoundNotes("nope")).toBeNull();
  });

  test("writes the missing note of a finished round and saves it with duplicates skipped", async () => {
    fake.findMock.mockResolvedValue(mockRow(3, [2, 3]));
    expect(await getRoundNotes("mock-1")).toEqual([{ round: 1, text: "model words" }]);
    expect(fake.ask).toHaveBeenCalledTimes(1);
    expect(fake.saveNotes).toHaveBeenCalledWith({
      data: [{ mockId: "mock-1", round: 1, text: "model words" }],
      skipDuplicates: true,
    });
  });

  test("never writes the last round, which the recap covers", async () => {
    fake.findMock.mockResolvedValue(mockRow(1));
    expect(await getRoundNotes("mock-1")).toEqual([]);
    expect(fake.ask).not.toHaveBeenCalled();
  });

  test("waits for every pick of a round to have a player", async () => {
    fake.findMock.mockResolvedValue(mockRow(3, [1]));
    // round 1 is still open, round 2 is complete
    expect((await getRoundNotes("mock-1"))?.map((note) => note.round)).toEqual([2]);
    expect(fake.ask).toHaveBeenCalledTimes(1);
  });

  test("does not ask again for a round that already has a note, and returns both in order", async () => {
    fake.findMock.mockResolvedValue(mockRow(3, [3], [{ round: 1, text: "saved words" }]));
    expect(await getRoundNotes("mock-1")).toEqual([
      { round: 1, text: "saved words" },
      { round: 2, text: "model words" },
    ]);
    expect(fake.ask).toHaveBeenCalledTimes(1);
  });

  test("makes no call and no save when every finished round already has its note", async () => {
    fake.findMock.mockResolvedValue(mockRow(3, [3], [{ round: 2, text: "b" }, { round: 1, text: "a" }]));
    expect(await getRoundNotes("mock-1")).toEqual([
      { round: 1, text: "a" },
      { round: 2, text: "b" },
    ]);
    expect(fake.ask).not.toHaveBeenCalled();
    expect(fake.saveNotes).not.toHaveBeenCalled();
  });

  test("saves nothing when the model gave nothing, so the next load tries again", async () => {
    fake.ask.mockResolvedValue({ commentary: "" });
    fake.findMock.mockResolvedValue(mockRow(2));
    expect(await getRoundNotes("mock-1")).toEqual([]);
    expect(fake.saveNotes).not.toHaveBeenCalled();
  });

  test("still returns the note when saving it fails", async () => {
    fake.saveNotes.mockRejectedValue(new Error("database down"));
    fake.findMock.mockResolvedValue(mockRow(2));
    expect(await getRoundNotes("mock-1")).toEqual([{ round: 1, text: "model words" }]);
  });

  test("two missing rounds are both written", async () => {
    fake.findMock.mockResolvedValue(mockRow(3));
    expect((await getRoundNotes("mock-1"))?.map((note) => note.round)).toEqual([1, 2]);
    expect(fake.ask).toHaveBeenCalledTimes(2);
  });
});

describe("savedRoundNotes", () => {
  test("returns the saved notes without any model call", async () => {
    fake.findNotes.mockResolvedValue([{ round: 1, text: "saved words" }]);
    expect(await savedRoundNotes("mock-1")).toEqual([{ round: 1, text: "saved words" }]);
    expect(fake.ask).not.toHaveBeenCalled();
  });

  test("returns nothing, and does not throw, when the database cannot be read", async () => {
    fake.findNotes.mockRejectedValue(new Error("database down"));
    expect(await savedRoundNotes("mock-1")).toEqual([]);
  });
});
