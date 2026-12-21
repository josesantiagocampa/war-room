import { describe, expect, test } from "vitest";
import { createMockSchema, pickSchema, prospectRejection } from "@/lib/mocks";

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

describe("pickSchema", () => {
  const validPick = { overall: 8, prospectId: "jeremiah-smith" };

  test("accepts a valid body", () => {
    expect(pickSchema.safeParse(validPick).success).toBe(true);
  });

  test("rejects an overall that is not a whole number of 1 or more", () => {
    for (const overall of [0, -3, 2.5, "8"]) {
      const result = pickSchema.safeParse({ ...validPick, overall });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual(["overall"]);
    }
  });

  test("rejects a missing, empty or non-text prospectId", () => {
    for (const prospectId of [undefined, "", 12]) {
      const result = pickSchema.safeParse({ ...validPick, prospectId });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual(["prospectId"]);
    }
  });
});

describe("prospectRejection", () => {
  const notAvailable = { status: 404, code: "NOT_FOUND", field: "prospectId" };

  test("allows an active prospect", () => {
    expect(prospectRejection({ active: true })).toBeNull();
  });

  test("answers 404 when no prospect has that id", () => {
    expect(prospectRejection(null)).toMatchObject(notAvailable);
  });

  test("answers 404 for an inactive prospect", () => {
    expect(prospectRejection({ active: false })).toMatchObject(notAvailable);
  });
});
