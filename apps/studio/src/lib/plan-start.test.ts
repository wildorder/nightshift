import {
  COMPUTE_TIERS,
  DEFAULT_COMPUTE_CEILINGS,
  type Decision,
  type ProgramContract,
} from "@nightshift/contracts";
import { estimateUsd, runHoursOf } from "@nightshift/core";
import { describe, expect, it } from "vitest";
import {
  defaultStartTier,
  pendingConfirmations,
  runDisabledReason,
  startCost,
} from "./plan-start.js";

const policy = (maxWallClockSeconds?: number) =>
  ({ costPolicy: { maxWallClockSeconds } }) as unknown as ProgramContract;

describe("defaultStartTier", () => {
  it("is the contract's tier, else good", () => {
    expect(defaultStartTier({ compute: { tier: "best" } } as ProgramContract)).toBe("best");
    expect(defaultStartTier({} as ProgramContract)).toBe("good");
    expect(defaultStartTier(undefined)).toBe("good");
  });
});

describe("startCost", () => {
  it("prices the hours the ceilings allow", () => {
    const ceilings = { maxRunHours: 2, maxUsdPerMonth: 100, maxUsdPerRun: 10 };
    const cost = startCost(
      policy(7200 * 3),
      { read: "found", orgConfig: { compute: ceilings } as never },
      "better",
    );
    expect(cost?.hours).toBe(runHoursOf(21600, ceilings));
    expect(cost?.hours).toBe(2);
    expect(cost?.estimated).toBe(estimateUsd("better", 2));
  });

  it("uses the contract's wall clock under the ceiling, and rises with the tier", () => {
    const small = startCost(policy(3600), { read: "absent" }, "good");
    const big = startCost(policy(3600), { read: "absent" }, "best");
    expect(small?.hours).toBe(1);
    expect(big?.estimated).toBeGreaterThan(small?.estimated ?? 0);
    expect(small?.estimated).toBeCloseTo(estimateUsd("good", 1));
    expect(COMPUTE_TIERS.good).toBeDefined();
  });
});

describe("startCost when the ceilings are unread", () => {
  it("names no cost rather than a default-priced one", () => {
    expect(startCost(policy(3600), { read: "unread" }, "good")).toBeUndefined();
  });

  it("prices with the defaults when the read found no record", () => {
    const cost = startCost(policy(3600), { read: "absent" }, "good");
    expect(cost?.ceilings).toEqual(DEFAULT_COMPUTE_CEILINGS);
  });
});

describe("pendingConfirmations", () => {
  it("keeps only irreversible and compensatable corrections", () => {
    const d = (decisionId: string, reversibility: string) =>
      ({ decisionId, reversibility }) as unknown as Decision;
    const found = pendingConfirmations([d("a", "reversible"), d("b", "irreversible")]);
    expect(found.map((x) => x.decisionId)).toEqual(["b"]);
  });
});

describe("runDisabledReason", () => {
  const base = {
    portAvailable: true,
    state: "awaiting_owner" as const,
    check: { ready: true as const },
    orgConfig: "found" as const,
  };
  it("is undefined only for a ready, undeclined draft with a port", () => {
    expect(runDisabledReason(base)).toBeUndefined();
    expect(runDisabledReason({ ...base, portAvailable: false })).toMatch(/no way/);
    expect(runDisabledReason({ ...base, state: "declined" })).toMatch(/declined/);
    expect(runDisabledReason({ ...base, check: null })).toMatch(/unavailable/);
    expect(runDisabledReason({ ...base, check: undefined })).toMatch(/loading/);
    expect(runDisabledReason({ ...base, orgConfig: "absent" })).toBeUndefined();
    expect(runDisabledReason({ ...base, orgConfig: "loading" })).toMatch(/reading/);
    expect(runDisabledReason({ ...base, orgConfig: "unread" })).toMatch(/cannot be said/);
    expect(
      runDisabledReason({
        ...base,
        check: { ready: false, reasons: [{ kind: "x", message: "m" }] },
      }),
    ).toMatch(/not find/);
  });
});
