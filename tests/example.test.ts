import { describe, expect, test } from "vitest";
import { add } from "@/lib/example";

describe("add", () => {
  test("adds two numbers", () => {
    const result = add(2, 3);
    expect(result).toBe(5);
  });
});
