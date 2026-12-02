import { describe, expect, it } from "vitest";
import { inheritFromConfig, NightshiftConfigSchema } from "./config.js";
import { AGGREGATE_EXAMPLES } from "./examples.js";
import {
  LineAcceptBodySchema,
  LineBundleUploadUrlBodySchema,
  LineCompositionBodySchema,
  LineConfigSchema,
  LineDiscardBodySchema,
  LineDoorEntrySchema,
  LineParkBodySchema,
  LinePushBodySchema,
  LineRecordSchema,
  LineSettleBodySchema,
  LineVerificationSchema,
  LineViewSchema,
  TakeLineBatchBodySchema,
} from "./line.js";
import { ProgramContractSchema } from "./program-contract.js";

const PROJECT = "proj_01J0000000000000000000000A";
const PROGRAM = "prog_01J0000000000000000000000A";
const VER = "ver_01J0000000000000000000000A";
const A = "a".repeat(40);
const B = "b".repeat(40);
const AT = "2026-10-27T00:00:00.000Z";

const verification = {
  verificationId: VER,
  phase: "line",
  commitSha: B,
  baseSha: A,
  commands: [{ stepId: "test", command: "npm test", exitCode: 0, durationMs: 5 }],
  outcome: "passed",
  startedAt: AT,
  endedAt: AT,
};

const record = {
  schemaVersion: 1,
  projectId: PROJECT,
  branch: "nightshift/develop",
  repositoryUrl: "https://github.com/example/app",
  version: 1,
  queue: [{ program: PROGRAM, upTo: A, enqueuedAt: AT }],
  compositions: [],
  parked: [],
  updatedAt: AT,
};

describe("the line setting", () => {
  const base = NightshiftConfigSchema.parse({
    schemaVersion: 1,
    projectId: PROJECT,
    contextDocs: [],
    verification: [{ id: "test", command: "npm test" }],
    modelPolicy: {
      allowedProviders: ["anthropic"],
      allowedModels: [],
      forbiddenModels: [],
    },
    delegationLimits: { maxDepth: 3, maxConcurrency: 4 },
    costPolicy: {},
  });

  it("accepts a branch, and a positive monthly cap", () => {
    expect(LineConfigSchema.parse({ branch: "nightshift/develop" })).toEqual({
      branch: "nightshift/develop",
    });
    expect(LineConfigSchema.safeParse({ branch: "x", monthlyUsd: 10 }).success).toBe(true);
    expect(LineConfigSchema.safeParse({ branch: "" }).success).toBe(false);
    expect(LineConfigSchema.safeParse({ branch: "x", monthlyUsd: 0 }).success).toBe(false);
    expect(LineConfigSchema.safeParse({ branch: "x", extra: 1 }).success).toBe(false);
  });

  it("is optional on the config, which means off", () => {
    expect(base.line).toBeUndefined();
    const on = NightshiftConfigSchema.parse({
      ...base,
      line: { branch: "nightshift/develop" },
    });
    expect(on.line).toEqual({ branch: "nightshift/develop" });
  });

  it("is inherited into a contract that does not state it, and a stated one wins", () => {
    const on = NightshiftConfigSchema.parse({
      ...base,
      line: { branch: "nightshift/develop", monthlyUsd: 40 },
    });
    const merged = inheritFromConfig({ objective: "x" }, on) as Record<string, unknown>;
    expect(merged.line).toEqual({
      branch: "nightshift/develop",
      monthlyUsd: 40,
    });
    const stated = inheritFromConfig({ line: { branch: "other" } }, on) as Record<string, unknown>;
    expect(stated.line).toEqual({ branch: "other" });
    expect("line" in (inheritFromConfig({ objective: "x" }, base) as object)).toBe(false);
  });

  it("leaves a contract without it parsing exactly as before, and carries it when stated", () => {
    const example = AGGREGATE_EXAMPLES.ProgramContract as Record<string, unknown>;
    const parsed = ProgramContractSchema.parse(example);
    expect("line" in parsed).toBe(false);
    expect(JSON.stringify(parsed)).toBe(JSON.stringify(ProgramContractSchema.parse(parsed)));
    const withLine = ProgramContractSchema.parse({
      ...example,
      line: { branch: "x" },
    });
    expect(withLine.line).toEqual({ branch: "x" });
  });
});

describe("the line's promote setting", () => {
  it("accepts a target other than the line, in the config schema and the line schema", () => {
    const line = { branch: "nightshift/develop", promote: { to: "main" } };
    expect(LineConfigSchema.parse(line)).toEqual(line);
    expect(LineConfigSchema.safeParse({ branch: "x", promote: { to: "" } }).success).toBe(false);
  });

  it("refuses the line's own branch, naming the fix", () => {
    const result = LineConfigSchema.safeParse({
      branch: "nightshift/develop",
      promote: { to: "nightshift/develop" },
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "line.promote.to is the line's own branch `nightshift/develop`; name the branch the line promotes to, e.g. `main`, or remove promote",
    );
  });
});

describe("the line record", () => {
  it("round-trips a promotion, and parses a record without one", () => {
    expect(LineRecordSchema.parse(record).promotion).toBeUndefined();
    const promotion = {
      to: "main",
      number: 7,
      url: "https://github.com/o/r/pull/7",
      state: "open",
      head: B,
      targetHead: A,
      aheadBy: 3,
      behindBy: 1,
      diverged: { commits: [{ sha: A, subject: "s" }], count: 1, since: AT },
      blocked: {
        reason: "pull_requests_permission",
        detail: "d",
        since: AT,
        at: AT,
      },
      updatedAt: AT,
    };
    const parsed = LineRecordSchema.parse({ ...record, promotion });
    expect(parsed.promotion).toEqual(promotion);
    expect(
      LineRecordSchema.safeParse({
        ...record,
        promotion: { ...promotion, state: "x" },
      }).success,
    ).toBe(false);
  });

  it("parses a queued line, and refuses a stray key", () => {
    expect(LineRecordSchema.safeParse(record).success).toBe(true);
    expect(LineRecordSchema.safeParse({ ...record, stray: 1 }).success).toBe(false);
    expect(LineRecordSchema.safeParse({ ...record, version: 0 }).success).toBe(false);
  });

  it("holds a composition whose verification agrees with its commands", () => {
    const composition = {
      compositionId: "comp-1",
      commit: B,
      parent: A,
      ranges: [{ program: PROGRAM, upTo: A }],
      verification,
      resolver: { decision: "resolved", attempts: 2 },
      composedAt: AT,
    };
    expect(LineRecordSchema.safeParse({ ...record, compositions: [composition] }).success).toBe(
      true,
    );
    const lying = { ...verification, outcome: "failed" };
    expect(LineVerificationSchema.safeParse(lying).success).toBe(false);
    expect(
      LineRecordSchema.safeParse({
        ...record,
        compositions: [{ ...composition, verification: lying }],
      }).success,
    ).toBe(false);
  });

  it("bounds the resolver's attempts at three", () => {
    const body = {
      batchId: "batch-1",
      commit: B,
      parent: A,
      ranges: [{ program: PROGRAM, from: A, upTo: B }],
      verification,
    };
    expect(
      LineCompositionBodySchema.safeParse({
        ...body,
        resolver: { decision: "gave_up", attempts: 3 },
      }).success,
    ).toBe(true);
    expect(
      LineCompositionBodySchema.safeParse({
        ...body,
        resolver: { decision: "gave_up", attempts: 4 },
      }).success,
    ).toBe(false);
  });

  it("settles a batch with a composition, parked entries, both or neither", () => {
    const composition = {
      commit: B,
      parent: A,
      ranges: [{ program: PROGRAM, upTo: B }],
      verification,
    };
    const parked = {
      ranges: [{ program: PROGRAM, upTo: A }],
      reason: "conflict",
    };
    const ok = (body: unknown) => LineSettleBodySchema.safeParse(body).success;
    const push = { head: B, expectedPredecessor: A, bundleKey: "k" };
    expect(ok({ batchId: "b", composition, push, parked: [] })).toBe(true);
    expect(ok({ batchId: "b", composition, parked: [] })).toBe(false);
    expect(ok({ batchId: "b", push, parked: [] })).toBe(false);
    expect(ok({ batchId: "b", composition, push: { ...push, head: A }, parked: [] })).toBe(false);
    expect(
      ok({
        batchId: "b",
        composition,
        push: { ...push, expectedPredecessor: B },
        parked: [],
      }),
    ).toBe(false);
    expect(ok({ batchId: "b", parked: [parked] })).toBe(true);
    expect(ok({ batchId: "b", composition, push, parked: [parked] })).toBe(true);
    expect(ok({ batchId: "b", parked: [] })).toBe(true);
    expect(
      ok({
        batchId: "b",
        composition: { ...composition, ranges: [] },
        push,
        parked: [],
      }),
    ).toBe(false);
    expect(
      ok({
        batchId: "b",
        composition: { ...composition, batchId: "b" },
        push,
        parked: [],
      }),
    ).toBe(false);
    expect(ok({ batchId: "b", parked: [], stray: 1 })).toBe(false);
  });

  it("only ever carries a line verification", () => {
    expect(LineVerificationSchema.safeParse({ ...verification, phase: "queue" }).success).toBe(
      false,
    );
  });
});

describe("the line's request bodies and view", () => {
  it("parses each body", () => {
    expect(TakeLineBatchBodySchema.safeParse({ generation: 2 }).success).toBe(true);
    expect(TakeLineBatchBodySchema.safeParse({ generation: 0 }).success).toBe(false);
    expect(
      LineParkBodySchema.safeParse({
        batchId: "b",
        ranges: [{ program: PROGRAM, upTo: A }],
        reason: "conflict the resolver gave up on",
      }).success,
    ).toBe(true);
    expect(
      LinePushBodySchema.safeParse({
        head: B,
        expectedPredecessor: A,
        bundleKey: "k",
      }).success,
    ).toBe(true);
    expect(LineBundleUploadUrlBodySchema.safeParse({ generation: 1, id: "x" }).success).toBe(true);
  });

  it("views a line with its programs", () => {
    expect(
      LineViewSchema.safeParse({
        record,
        programId: "prog_01J0000000000000000000000B",
        programs: [{ program: PROGRAM, branch: "program/x" }],
      }).success,
    ).toBe(true);
    expect(
      LineViewSchema.safeParse({
        record,
        programId: "prog_01J0000000000000000000000B",
        runId: "run_01J0000000000000000000000A",
        dispatchStatus: "running",
        generation: 2,
        meteredUsd: 0.5,
        programs: [],
      }).success,
    ).toBe(true);
  });
});

describe("the line's door", () => {
  it("lets a contract state lineEntry hold or flow, and refuses another", () => {
    const base = AGGREGATE_EXAMPLES.ProgramContract as Record<string, unknown>;
    expect(ProgramContractSchema.parse({ ...base, lineEntry: "hold" }).lineEntry).toBe("hold");
    expect(ProgramContractSchema.parse({ ...base, lineEntry: "flow" }).lineEntry).toBe("flow");
    expect(ProgramContractSchema.parse(base).lineEntry).toBeUndefined();
    expect(ProgramContractSchema.safeParse({ ...base, lineEntry: "x" }).success).toBe(false);
  });

  const entry = { program: PROGRAM, upTo: A, since: AT, why: "held" as const };
  it("parses a record without a door unchanged, and round-trips one with entries", () => {
    expect(LineRecordSchema.parse(record).door).toBeUndefined();
    const door = [
      entry,
      {
        ...entry,
        why: "reverted" as const,
        decision: {
          kind: "discarded" as const,
          by: "ann",
          at: AT,
          reason: "not wanted",
        },
      },
    ];
    expect(LineRecordSchema.parse({ ...record, door }).door).toEqual(door);
  });

  it("refuses a discarded decision without a reason", () => {
    const decision = { kind: "discarded", by: "ann", at: AT };
    expect(LineDoorEntrySchema.safeParse({ ...entry, decision }).success).toBe(false);
    expect(
      LineDoorEntrySchema.safeParse({
        ...entry,
        decision: { ...decision, kind: "accepted" },
      }).success,
    ).toBe(true);
  });

  it("has bodies for accept and discard", () => {
    expect(LineAcceptBodySchema.parse({ program: PROGRAM })).toEqual({
      program: PROGRAM,
    });
    expect(LineDiscardBodySchema.safeParse({ program: PROGRAM }).success).toBe(false);
    expect(LineDiscardBodySchema.safeParse({ program: PROGRAM, reason: "no" }).success).toBe(true);
  });
});

describe("a legacy line record", () => {
  it("reads with its decisions and agents stripped", () => {
    const parsed = LineRecordSchema.parse({
      ...record,
      decisions: [{ choice: "x" }],
      agents: [],
    });
    expect(parsed).toEqual({ ...record, held: [] });
    expect("decisions" in parsed).toBe(false);
  });
});

describe("held entries and repairs", () => {
  const entry = { program: PROGRAM, upTo: A, enqueuedAt: AT };

  it("parses a record without held, and with held entries carrying repairs", () => {
    expect(LineRecordSchema.parse(record).held).toEqual([]);
    const held = LineRecordSchema.parse({
      ...record,
      held: [{ ...entry, repairs: 3 }],
    });
    expect(held.held[0]?.repairs).toBe(3);
    expect(
      LineRecordSchema.safeParse({
        ...record,
        queue: [{ ...entry, repairs: 4 }],
      }).success,
    ).toBe(false);
  });

  it("accepts release on the take body and held on the settle body", () => {
    expect(
      TakeLineBatchBodySchema.safeParse({
        generation: 1,
        release: [{ program: PROGRAM, upTo: A }],
      }).success,
    ).toBe(true);
    expect(TakeLineBatchBodySchema.safeParse({ generation: 1 }).success).toBe(true);
    expect(
      LineSettleBodySchema.safeParse({
        batchId: "b",
        parked: [],
        held: [entry],
      }).success,
    ).toBe(true);
  });
});
