import { describe, expect, it } from "vitest";
import { StartProgramRequestSchema } from "./start.js";

describe("StartProgramRequestSchema", () => {
  it("accepts an empty request and a full one", () => {
    expect(StartProgramRequestSchema.safeParse({}).success).toBe(true);
    expect(
      StartProgramRequestSchema.safeParse({
        version: 2,
        confirmIrreversible: ["dec_1"],
        tier: "better",
        expectedHead: "a".repeat(40),
        idempotencyKey: "k1",
      }).success,
    ).toBe(true);
  });

  it("refuses an invalid tier", () => {
    expect(StartProgramRequestSchema.safeParse({ tier: "great" }).success).toBe(false);
  });

  it("refuses an invalid expectedHead", () => {
    expect(StartProgramRequestSchema.safeParse({ expectedHead: "abc123" }).success).toBe(false);
    expect(StartProgramRequestSchema.safeParse({ expectedHead: "A".repeat(40) }).success).toBe(
      false,
    );
  });

  it("refuses a non-positive version and unknown fields", () => {
    expect(StartProgramRequestSchema.safeParse({ version: 0 }).success).toBe(false);
    expect(StartProgramRequestSchema.safeParse({ extra: 1 }).success).toBe(false);
  });
});
