import { describe, expect, test } from "vitest";
import { createRng } from "@/lib/draft/rng";

function take(seed: number, pick: number, count: number): number[] {
  const rng = createRng(seed, pick);
  return Array.from({ length: count }, () => rng());
}

describe("createRng", () => {
  test("same seed and pick give the same sequence", () => {
    expect(take(42, 11, 5)).toEqual(take(42, 11, 5));
  });

  test("a different pick or seed gives a different sequence", () => {
    expect(take(42, 11, 5)).not.toEqual(take(42, 12, 5));
    expect(take(42, 11, 5)).not.toEqual(take(43, 11, 5));
  });

  test("(seed, pick) is not interchangeable with (pick, seed)", () => {
    expect(take(5, 10, 5)).not.toEqual(take(10, 5, 5));
  });

  test("every value is in [0, 1)", () => {
    for (const value of take(7, 1, 10_000)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  test("the average of many values is close to 0.5", () => {
    const values = take(7, 1, 10_000);
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.02);
  });

  test("100 seeds x 101 picks all start at different values", () => {
    const firstValues = new Set<number>();
    for (let seed = 1; seed <= 100; seed++) {
      for (let pick = 1; pick <= 101; pick++) {
        firstValues.add(createRng(seed, pick)());
      }
    }
    expect(firstValues.size).toBe(100 * 101);
  });
});
