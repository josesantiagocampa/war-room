import { describe, expect, test } from "vitest";
import { gmMemory, type PastOffer } from "@/lib/llm/gm-memory";

const offer = (changes: Partial<PastOffer> = {}): PastOffer => ({
  accepted: false,
  cpuReceives: 82,
  cpuGives: 100,
  ...changes,
});

describe("gmMemory", () => {
  test("is null when there are no earlier offers", () => {
    expect(gmMemory([])).toBeNull();
  });

  test("describes a declined offer with its share of the value", () => {
    expect(gmMemory([offer()])).toBe(
      "Earlier offers from you in this mock, oldest first: declined (you offered 82% of the value they gave up).",
    );
  });

  test("tells an accepted offer from a declined one", () => {
    const text = gmMemory([offer(), offer({ accepted: true, cpuReceives: 101, cpuGives: 100 })]);
    expect(text).toContain("declined (you offered 82%");
    expect(text).toContain("accepted (you offered 101%");
  });

  test("keeps the order it was given, oldest first", () => {
    const text = gmMemory([offer({ cpuReceives: 60 }), offer({ cpuReceives: 70 })]) ?? "";
    expect(text.indexOf("60%")).toBeLessThan(text.indexOf("70%"));
  });

  test("keeps only the last 3 of a longer history", () => {
    const text = gmMemory([10, 20, 30, 40, 50].map((cpuReceives) => offer({ cpuReceives }))) ?? "";
    expect(text).not.toContain("10%");
    expect(text).not.toContain("20%");
    expect(text).toContain("30%");
    expect(text).toContain("40%");
    expect(text).toContain("50%");
  });

  test("rounds the share to a whole percent", () => {
    expect(gmMemory([offer({ cpuReceives: 91.6, cpuGives: 100 })])).toContain("92%");
  });

  test("a row with no value to compare against names the verdict and no number", () => {
    const text = gmMemory([offer({ cpuGives: 0 })]) ?? "";
    expect(text).toContain("declined.");
    expect(text).not.toMatch(/NaN|Infinity/);
  });
});
