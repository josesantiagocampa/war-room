import { describe, expect, test } from "vitest";
import type { Position } from "@/generated/prisma/enums";
import {
  choosePick,
  DEFAULT_PICK_SETTINGS,
  deadlinePick,
  type Candidate,
  type PickSettings,
  type PickTeam,
} from "@/lib/draft/pick";
import { createRng } from "@/lib/draft/rng";

function prospect(boardRank: number, position: Position = "WR"): Candidate {
  return { id: `p${boardRank}`, boardRank, position, active: true };
}

const noNeeds: PickTeam = { persona: "BEST_AVAILABLE", needs: [] };
const needsCb: PickTeam = { persona: "NEEDS_DRIVEN", needs: ["CB"] };
const zero = () => 0;

// Temperature 0 switches the noise off, so the score is only rank times multiplier.
const chalk: PickSettings = { ...DEFAULT_PICK_SETTINGS, temperature: 0 };

describe("choosePick", () => {
  test("a prospect is taken by his deadline even when another is boosted past him", () => {
    const settings: PickSettings = {
      ...chalk,
      needMultiplier: { ...chalk.needMultiplier, NEEDS_DRIVEN: 10 },
    };
    const pool = [prospect(1, "WR"), prospect(4, "CB")];
    const due = deadlinePick(1, settings);

    expect(due).toBe(4);
    expect(choosePick(pool, needsCb, due - 1, zero, settings).id).toBe("p4");
    expect(choosePick(pool, needsCb, due, zero, settings).id).toBe("p1");
  });

  test("a QB is never forced by the cap", () => {
    const pool = [prospect(2, "QB"), prospect(3, "WR")];
    // Both are far past their deadlines at pick 50; only the WR can be forced.
    expect(choosePick(pool, noNeeds, 50, zero, chalk).id).toBe("p3");
  });

  test("no prospect is picked twice over a whole draft", () => {
    const positions: Position[] = ["WR", "CB", "DL", "QB", "EDGE"];
    let pool = Array.from({ length: 20 }, (_, i) => prospect(i + 1, positions[i % 5]));
    const picked: string[] = [];

    for (let overall = 1; overall <= 20; overall++) {
      const rng = createRng(7, overall);
      const choice = choosePick(pool, needsCb, overall, rng);
      picked.push(choice.id);
      pool = pool.filter((p) => p.id !== choice.id);
    }

    expect(new Set(picked).size).toBe(20);
    expect(pool).toHaveLength(0);
  });

  test("a need lifts a prospect past a slightly better one, and loses it when the need is gone", () => {
    const pool = [prospect(3, "WR"), prospect(4, "CB")];
    expect(choosePick(pool, needsCb, 1, zero, chalk).id).toBe("p4");
    expect(choosePick(pool, { persona: "NEEDS_DRIVEN", needs: [] }, 1, zero, chalk).id).toBe("p3");
  });

  test("the persona sets how strongly a need counts", () => {
    const pool = [prospect(3, "WR"), prospect(4, "CB")];
    const bestAvailable: PickTeam = { persona: "BEST_AVAILABLE", needs: ["CB"] };
    expect(choosePick(pool, needsCb, 1, zero, chalk).id).toBe("p4");
    expect(choosePick(pool, bestAvailable, 1, zero, chalk).id).toBe("p3");
  });

  test("a QB the team does not need is discounted, and a needed QB is boosted", () => {
    const pool = [prospect(2, "QB"), prospect(3, "WR")];
    const needsQb: PickTeam = { persona: "NEEDS_DRIVEN", needs: ["QB"] };
    expect(choosePick(pool, noNeeds, 1, zero, chalk).id).toBe("p3");
    expect(choosePick(pool, needsQb, 1, zero, chalk).id).toBe("p2");
  });

  test("chalk always takes the best prospect, chaos does not", () => {
    const pool = Array.from({ length: 10 }, (_, i) => prospect(i + 1));
    const chaos: PickSettings = { ...DEFAULT_PICK_SETTINGS, temperature: 1, noiseScale: 5 };
    const chalkPicks = new Set<string>();
    const chaosPicks = new Set<string>();

    for (let seed = 1; seed <= 200; seed++) {
      chalkPicks.add(choosePick(pool, noNeeds, 1, createRng(seed, 1), chalk).id);
      chaosPicks.add(choosePick(pool, noNeeds, 1, createRng(seed, 1), chaos).id);
    }

    expect([...chalkPicks]).toEqual(["p1"]);
    expect(chaosPicks.size).toBeGreaterThan(1);
  });

  test("same seed and same pool give the same pick, whatever order the pool is in", () => {
    const settings: PickSettings = { ...DEFAULT_PICK_SETTINGS, temperature: 1, noiseScale: 1 };
    const pool = Array.from({ length: 10 }, (_, i) => prospect(i + 1));
    const reversed = [...pool].reverse();

    for (let seed = 1; seed <= 50; seed++) {
      const a = choosePick(pool, noNeeds, 5, createRng(seed, 5), settings);
      const b = choosePick(reversed, noNeeds, 5, createRng(seed, 5), settings);
      expect(a.id).toBe(b.id);
    }
  });

  test("does not change the pool it is given", () => {
    const pool = [prospect(5), prospect(1), prospect(3)];
    const before = pool.map((p) => p.id);
    choosePick(pool, noNeeds, 50, zero, chalk);
    choosePick(pool, noNeeds, 1, zero, chalk);
    expect(pool.map((p) => p.id)).toEqual(before);
  });

  test("an empty pool throws", () => {
    expect(() => choosePick([], noNeeds, 1, zero)).toThrow();
  });
});
