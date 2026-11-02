import { describe, expect, test } from "vitest";
import { createMockSchema } from "@/lib/mocks";

const valid = { rounds: 3, temp: 0.5, userTeams: ["NYJ"] };

describe("createMockSchema", () => {
  test("accepts a valid body", () => {
    expect(createMockSchema.safeParse(valid).success).toBe(true);
  });

  test("rejects rounds outside 1 to 3, and rounds that are not whole numbers", () => {
    for (const rounds of [0, 4, 7, 1.5]) {
      const result = createMockSchema.safeParse({ ...valid, rounds });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual(["rounds"]);
    }
  });

  test("rejects temp outside 0 to 1, and accepts both ends", () => {
    for (const temp of [-0.1, 1.5]) {
      const result = createMockSchema.safeParse({ ...valid, temp });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual(["temp"]);
    }
    expect(createMockSchema.safeParse({ ...valid, temp: 0 }).success).toBe(true);
    expect(createMockSchema.safeParse({ ...valid, temp: 1 }).success).toBe(true);
  });

  test("rejects an empty userTeams list", () => {
    const result = createMockSchema.safeParse({ ...valid, userTeams: [] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["userTeams"]);
  });

  test("rejects a missing field", () => {
    const { temp, ...withoutTemp } = valid;
    void temp;
    expect(createMockSchema.safeParse(withoutTemp).success).toBe(false);
  });
});
