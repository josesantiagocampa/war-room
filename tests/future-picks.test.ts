import { describe, expect, test } from "vitest";
import { FUTURE_YEARS, futureInfo, futureNumber, pickName } from "@/lib/trades/future-picks";

describe("futureNumber", () => {
  test("numbers 2028 from 1001 and 2029 from 2001, 32 picks a round", () => {
    expect(futureNumber(2028, 1, 0)).toBe(1001);
    expect(futureNumber(2028, 1, 31)).toBe(1032);
    expect(futureNumber(2028, 2, 0)).toBe(1033);
    expect(futureNumber(2028, 7, 31)).toBe(1224);
    expect(futureNumber(2029, 1, 0)).toBe(2001);
    expect(futureNumber(2029, 7, 31)).toBe(2224);
  });

  test("gives every pick of every year its own number", () => {
    const numbers = FUTURE_YEARS.flatMap((year) =>
      [1, 2, 3, 4, 5, 6, 7].flatMap((round) => Array.from({ length: 32 }, (_, team) => futureNumber(year, round, team))),
    );
    expect(numbers).toHaveLength(448);
    expect(new Set(numbers).size).toBe(448);
  });
});

describe("futureInfo", () => {
  test("reads the year and round back out of a number", () => {
    for (const year of FUTURE_YEARS) {
      for (const round of [1, 2, 3, 4, 5, 6, 7]) {
        for (const team of [0, 15, 31]) {
          expect(futureInfo(futureNumber(year, round, team))).toEqual({ year, round });
        }
      }
    }
  });

  test("is null for the 2027 picks and for numbers that are no pick", () => {
    for (const overall of [1, 257, 258, 1000, 1225, 2000, 2225, 3001, 0, -5, 1001.5]) {
      expect(futureInfo(overall)).toBeNull();
    }
  });
});

describe("pickName", () => {
  test("names a 2027 pick by its number and a future pick by its year and round", () => {
    expect(pickName(12)).toBe("pick 12");
    expect(pickName(1001)).toBe("2028 round 1 pick");
    expect(pickName(2224)).toBe("2029 round 7 pick");
  });
});
