import type { LineRecord, ProgramId } from "@nightshift/contracts";
import { describe, expect, it } from "vitest";
import {
  createFixtures,
  makeDispatch,
  makeLineRecord,
  makeLineVerification,
} from "../testing/factories.js";
import {
  acceptAtDoor,
  appendQueueEntry,
  capReached,
  chargeDispatchUsage,
  composeBatch,
  DEFAULT_LINE_MONTHLY_USD,
  discardAtDoor,
  discardedAtDoor,
  dispatchChargeDue,
  dispatchChargeKey,
  doorEntryOf,
  enterLine,
  isRequeued,
  LINE_COMPOSITION_SECONDS,
  LINE_IDLE_SECONDS,
  LINE_RESOLVER_ATTEMPTS,
  lineHasWork,
  lineHeldByRefusal,
  lineQueueOwed,
  MAX_LINE_BATCH_ENTRIES,
  meterProjectUsage,
  occupiesComputeSlot,
  parkBatch,
  previousMonthOf,
  programHolds,
  putAtDoor,
  recordAttempt,
  recordRevertAttempt,
  releaseRefusedPush,
  requestPush,
  requestRevert,
  requeueParked,
  resolvePush,
  seedLanded,
  settleBatch,
  takeBatch,
  waitingAtDoor,
} from "./line.js";

const f = createFixtures();
const P1 = f.ids.next("prog") as ProgramId;
const P2 = f.ids.next("prog") as ProgramId;
const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);
const AT = "2026-10-27T10:00:00.000Z";
const LATER = "2026-10-27T11:00:00.000Z";

const empty = (): LineRecord => makeLineRecord(f);
const queued = (): LineRecord =>
  appendQueueEntry(
    appendQueueEntry(empty(), { program: P1, upTo: A }, AT),
    { program: P2, upTo: B },
    AT,
  );

const compositionBody = (batchId: string, extra: Record<string, unknown> = {}) => ({
  batchId,
  commit: C,
  parent: A,
  ranges: [{ program: P1, upTo: A }],
  verification: makeLineVerification(f),
  ...extra,
});

describe("dispatchChargeKey", () => {
  it("is the same across generations of one dispatch and differs between dispatches", () => {
    expect(dispatchChargeKey("b", "agent_1")).toBe(dispatchChargeKey("b", "agent_1"));
    expect(dispatchChargeKey("b", "agent_1")).not.toBe(dispatchChargeKey("b", "agent_2"));
    expect(dispatchChargeKey("b", "agent_1")).not.toBe(dispatchChargeKey("c", "agent_1"));
  });
});

describe("the constants", () => {
  it("are the settled ones", () => {
    expect(DEFAULT_LINE_MONTHLY_USD).toBe(25);
    expect(LINE_COMPOSITION_SECONDS).toBe(3600);
    expect(LINE_RESOLVER_ATTEMPTS).toBe(3);
  });
});

describe("appendQueueEntry", () => {
  it("is idempotent by program and head", () => {
    const once = appendQueueEntry(empty(), { program: P1, upTo: A }, AT);
    expect(appendQueueEntry(once, { program: P1, upTo: A }, LATER)).toBe(once);
    expect(once.queue).toEqual([{ program: P1, upTo: A, enqueuedAt: AT }]);
    expect(appendQueueEntry(once, { program: P1, upTo: B }, LATER).queue).toHaveLength(2);
    expect(appendQueueEntry(once, { program: P2, upTo: A }, LATER).queue).toHaveLength(2);
  });

  it("does not re-add a range already batched", () => {
    const { record } = takeBatch(queued(), 1, { batchId: "batch-1" }, AT);
    expect(appendQueueEntry(record, { program: P1, upTo: A }, LATER)).toBe(record);
  });

  it("does not re-add a range already composed", () => {
    const { record } = takeBatch(queued(), 1, { batchId: "batch-1" }, AT);
    const composed = composeBatch(record, compositionBody("batch-1") as never, "comp-1", AT);
    if (!composed.ok) throw new Error("expected a composition");
    const pushing = requestPush(
      composed.record,
      { head: C, expectedPredecessor: A, bundleKey: "k" },
      1,
      AT,
    );
    if (!pushing.ok) throw new Error("expected a push");
    expect(appendQueueEntry(pushing.record, { program: P1, upTo: A }, LATER)).toBe(pushing.record);
    expect(appendQueueEntry(pushing.record, { program: P1, upTo: C }, LATER).queue).toHaveLength(1);
    const pushed = resolvePush(pushing.record, C, "published", undefined, LATER);
    if (!pushed.ok) throw new Error("expected resolved");
    expect(appendQueueEntry(pushed.record, { program: P1, upTo: A }, LATER)).toBe(pushed.record);
  });
});

describe("takeBatch", () => {
  it("moves the whole queue into one batch for the generation", () => {
    const { record, batch } = takeBatch(queued(), 2, { batchId: "batch-1" }, AT);
    expect(batch).toBeUndefined();
    expect(record.queue).toEqual([]);
    expect(record.batch).toMatchObject({
      batchId: "batch-1",
      generation: 2,
      takenAt: AT,
    });
    expect(record.batch?.entries.map((entry) => entry.upTo)).toEqual([A, B]);
  });

  it("gives no batch when the queue is empty", () => {
    const taken = takeBatch(empty(), 1, { batchId: "batch-1" }, AT);
    expect(taken.batch).toBeUndefined();
    expect(taken.record.batch).toBeUndefined();
  });

  it("hands back a batch already held, re-bound to a newer generation, and leaves the queue", () => {
    const first = takeBatch(queued(), 1, { batchId: "batch-1" }, AT).record;
    const more = appendQueueEntry(first, { program: P1, upTo: C }, AT);
    const same = takeBatch(more, 1, { batchId: "batch-2" }, LATER);
    expect(same.batch?.batchId).toBe("batch-1");
    const newer = takeBatch(more, 2, { batchId: "batch-2" }, LATER);
    expect(newer.batch).toMatchObject({ batchId: "batch-1", generation: 2 });
    expect(newer.record.queue).toHaveLength(1);
  });
});

describe("composeBatch and parkBatch", () => {
  const batched = () => takeBatch(queued(), 1, { batchId: "batch-1" }, AT).record;

  it("composes, clears the batch and records the composition", () => {
    const result = composeBatch(batched(), compositionBody("batch-1") as never, "comp-1", LATER);
    if (!result.ok) throw new Error("expected ok");
    expect(result.record.batch).toBeUndefined();
    expect(result.record.compositions).toHaveLength(1);
    expect(result.record.compositions[0]).toMatchObject({
      compositionId: "comp-1",
      commit: C,
      composedAt: LATER,
    });
    expect(lineHasWork(result.record)).toBe(false);
  });

  it("parks, clears the batch and records why", () => {
    const result = parkBatch(
      batched(),
      {
        batchId: "batch-1",
        ranges: [{ program: P1, upTo: A }],
        reason: "conflict",
      } as never,
      "comp-2",
      LATER,
    );
    if (!result.ok) throw new Error("expected ok");
    expect(result.record.batch).toBeUndefined();
    expect(result.record.parked).toMatchObject([
      { compositionId: "comp-2", reason: "conflict", parkedAt: LATER },
    ]);
  });

  it("refuses a stale batchId, whatever the record holds", () => {
    expect(composeBatch(batched(), compositionBody("batch-0") as never, "c", AT)).toMatchObject({
      ok: false,
      reason: "stale_batch",
    });
    expect(
      parkBatch(batched(), { batchId: "batch-0", ranges: [], reason: "x" } as never, "c", AT),
    ).toMatchObject({ ok: false, reason: "stale_batch" });
    // And once it is settled, the same id is stale.
    const settled = composeBatch(batched(), compositionBody("batch-1") as never, "c", AT);
    if (!settled.ok) throw new Error("expected ok");
    expect(
      composeBatch(settled.record, compositionBody("batch-1") as never, "c2", AT),
    ).toMatchObject({
      ok: false,
      reason: "stale_batch",
    });
  });

  it("refuses resolver attempts above the limit, and accepts the limit", () => {
    const over = { decision: "gave_up", attempts: LINE_RESOLVER_ATTEMPTS + 1 };
    expect(
      composeBatch(batched(), compositionBody("batch-1", { resolver: over }) as never, "c", AT),
    ).toMatchObject({ ok: false, reason: "resolver_attempts" });
    expect(
      parkBatch(
        batched(),
        {
          batchId: "batch-1",
          ranges: [{ program: P1, upTo: A }],
          reason: "x",
          resolver: over,
        } as never,
        "c",
        AT,
      ),
    ).toMatchObject({ ok: false, reason: "resolver_attempts" });
    const at = { decision: "resolved", attempts: LINE_RESOLVER_ATTEMPTS };
    expect(
      composeBatch(batched(), compositionBody("batch-1", { resolver: at }) as never, "c", AT).ok,
    ).toBe(true);
  });

  it("keeps the newest fifty compositions and the newest fifty parked", () => {
    let record = empty();
    for (let i = 0; i < 55; i += 1) {
      const sha = i.toString(16).padStart(40, "0");
      record = appendQueueEntry(record, { program: P1, upTo: sha as never }, AT);
      record = takeBatch(record, 1, { batchId: `b${i}` }, AT).record;
      const composed = composeBatch(record, compositionBody(`b${i}`) as never, `comp-${i}`, AT);
      if (!composed.ok) throw new Error("expected ok");
      record = composed.record;
    }
    expect(record.compositions).toHaveLength(50);
    expect(record.compositions[0]?.compositionId).toBe("comp-5");
    expect(record.compositions.at(-1)?.compositionId).toBe("comp-54");
    for (let i = 0; i < 52; i += 1) {
      record = appendQueueEntry(
        record,
        {
          program: P2,
          upTo: (1000 + i).toString(16).padStart(40, "0") as never,
        },
        AT,
      );
      record = takeBatch(record, 1, { batchId: `p${i}` }, AT).record;
      const parked = parkBatch(
        record,
        {
          batchId: `p${i}`,
          ranges: [{ program: P2, upTo: A }],
          reason: "r",
        } as never,
        `park-${i}`,
        AT,
      );
      if (!parked.ok) throw new Error("expected ok");
      record = parked.record;
    }
    expect(record.parked).toHaveLength(50);
    expect(record.parked[0]?.compositionId).toBe("park-2");
  });
});

describe("requestPush and resolvePush", () => {
  const request = {
    head: C,
    expectedPredecessor: A,
    bundleKey: "proj/line/x/1/p.pack",
  };

  it("records a pending push for the generation, and the same head again is the same push", () => {
    const first = requestPush(empty(), request, 2, AT);
    if (!first.ok) throw new Error("expected ok");
    expect(first.record.push).toMatchObject({
      ...request,
      generation: 2,
      status: "pending",
      requestedAt: AT,
    });
    expect(lineHasWork(first.record)).toBe(true);
    const again = requestPush(first.record, request, 2, LATER);
    expect(again).toEqual({ ok: true, record: first.record });
  });

  it("refuses a second head while one is pending", () => {
    const first = requestPush(empty(), request, 2, AT);
    if (!first.ok) throw new Error("expected ok");
    expect(requestPush(first.record, { ...request, head: B }, 2, LATER)).toMatchObject({
      ok: false,
      reason: "push_pending",
    });
  });

  it("resolves published: the head moves and the composition is marked pushed", () => {
    const batched = takeBatch(queued(), 1, { batchId: "b" }, AT).record;
    const composed = composeBatch(batched, compositionBody("b") as never, "comp-1", AT);
    if (!composed.ok) throw new Error("expected ok");
    const pushed = requestPush(composed.record, request, 1, AT);
    if (!pushed.ok) throw new Error("expected ok");
    const resolved = resolvePush(pushed.record, C, "published", undefined, LATER);
    if (!resolved.ok) throw new Error("expected ok");
    expect(resolved.record.head).toBe(C);
    expect(resolved.record.push).toMatchObject({
      status: "published",
      resolvedAt: LATER,
    });
    expect(resolved.record.compositions[0]?.pushed).toEqual({ at: LATER });
    expect(lineHasWork(resolved.record)).toBe(false);
    // A resolved push does not hold the next one.
    expect(requestPush(resolved.record, { ...request, head: B }, 1, LATER).ok).toBe(true);
  });

  it("resolves a refusal without moving the head, keeping the detail", () => {
    const pushed = requestPush({ ...empty(), head: A }, request, 1, AT);
    if (!pushed.ok) throw new Error("expected ok");
    const resolved = resolvePush(pushed.record, C, "conflict", "the line moved", LATER);
    if (!resolved.ok) throw new Error("expected ok");
    expect(resolved.record.head).toBe(A);
    expect(resolved.record.push).toMatchObject({
      status: "conflict",
      detail: "the line moved",
    });
  });

  it("refuses to resolve a push that is not the line's", () => {
    expect(resolvePush(empty(), C, "published", undefined, AT)).toMatchObject({
      ok: false,
      reason: "no_such_push",
    });
    const pushed = requestPush(empty(), request, 1, AT);
    if (!pushed.ok) throw new Error("expected ok");
    expect(resolvePush(pushed.record, B, "published", undefined, AT)).toMatchObject({ ok: false });
  });
});

describe("a refused push holds the line", () => {
  const request = { head: C, expectedPredecessor: A, bundleKey: "k" };
  const held = (status: "protected" | "forbidden" = "protected"): LineRecord => {
    const batched = takeBatch(queued(), 1, { batchId: "b" }, AT).record;
    const composed = composeBatch(batched, compositionBody("b") as never, "comp-1", AT);
    if (!composed.ok) throw new Error("expected ok");
    const pushed = requestPush({ ...composed.record, head: A }, request, 1, AT);
    if (!pushed.ok) throw new Error("expected ok");
    const resolved = resolvePush(pushed.record, C, status, "GitHub said no", LATER);
    if (!resolved.ok) throw new Error("expected ok");
    return resolved.record;
  };

  it.each(["protected", "forbidden"] as const)("%s leaves the queue and records why", (status) => {
    const record = held(status);
    expect(record.queue).toEqual([]);
    expect(record.waiting).toMatchObject({ reason: "line_refused", since: LATER });
    expect(record.waiting?.detail).toContain(record.branch);
    expect(record.waiting?.detail).toContain("bypass");
    expect(record.waiting?.detail).toContain("GitHub said no");
    expect(lineHasWork(record)).toBe(false);
  });

  it("is not work even with queued and held entries", () => {
    const record = held();
    const more = appendQueueEntry(
      { ...record, push: record.push, waiting: record.waiting },
      { program: P2, upTo: B },
      LATER,
    );
    expect(lineHasWork(more)).toBe(true); // a new landing releases the hold
    const withQueue = { ...record, queue: queued().queue, held: queued().queue };
    expect(lineHasWork(withQueue)).toBe(false);
  });

  it("is tried once more by a new queue entry, and a second refusal holds again", () => {
    const retried = appendQueueEntry(held(), { program: P2, upTo: B }, LATER);
    expect(retried.push?.status).toBe("pending");
    expect(retried.queue).toHaveLength(1);
    const again = resolvePush(retried, C, "protected", "still no", LATER);
    if (!again.ok) throw new Error("expected ok");
    expect(again.record.push?.status).toBe("protected");
    expect(again.record.queue).toEqual(retried.queue);
    expect(lineHasWork(again.record)).toBe(false);
    expect(again.record.waiting?.since).toBe(LATER);
  });

  it("is tried once by the retry path, and an entry already composed is not queued again", () => {
    const record = held();
    const entry = record.compositions[0]?.ranges[0];
    if (entry === undefined) throw new Error("expected a range");
    expect(appendQueueEntry(record, { program: entry.program, upTo: entry.upTo }, LATER)).toBe(
      record,
    );
    const released = releaseRefusedPush(record, LATER);
    expect(released.push?.status).toBe("pending");
    expect(releaseRefusedPush(released, LATER)).toBe(released);
  });

  it("clears the waiting reason when the retried push publishes", () => {
    const released = releaseRefusedPush(held(), LATER);
    const done = resolvePush(released, C, "published", undefined, LATER);
    if (!done.ok) throw new Error("expected ok");
    expect(done.record.waiting).toBeUndefined();
    expect(done.record.head).toBe(C);
  });

  it.each(["conflict", "error"] as const)(
    "clears the hold and requeues when the released push settles %s",
    (status) => {
      const released = releaseRefusedPush(held(), LATER);
      expect(released.waiting?.reason).toBe("line_refused");
      const done = resolvePush(released, C, status, "the line moved", LATER);
      if (!done.ok) throw new Error("expected ok");
      expect(done.record.waiting).toBeUndefined();
      expect(done.record.queue).not.toEqual([]);
      expect(lineHeldByRefusal(done.record)).toBe(false);
      expect(lineHasWork(done.record)).toBe(true);
    },
  );
});

describe("the project's self-started usage", () => {
  const input = (month: string, deltaUsd: number, capUsd = 25) => ({
    projectId: f.scope.projectId,
    month,
    deltaUsd,
    capUsd,
  });

  it("adds a delta and notes when the cap is first reached", () => {
    const first = meterProjectUsage(undefined, input("2026-10", 10), AT);
    expect(first).toMatchObject({
      meteredUsd: 10,
      capUsd: 25,
      month: "2026-10",
    });
    expect(first.reachedAt).toBeUndefined();
    const second = meterProjectUsage(first, input("2026-10", 15), LATER);
    expect(second.meteredUsd).toBe(25);
    expect(second.reachedAt).toBe(LATER);
    const third = meterProjectUsage(second, input("2026-10", 1), "2026-10-28T00:00:00.000Z");
    expect(third.reachedAt).toBe(LATER);
    expect(third.meteredUsd).toBe(26);
  });

  it("resets the spend when the month rolls over", () => {
    const october = meterProjectUsage(undefined, input("2026-10", 30), AT);
    expect(capReached(october, "2026-10", 25)).toBe(true);
    const november = meterProjectUsage(october, input("2026-11", 2), "2026-11-01T00:00:00.000Z");
    expect(november).toMatchObject({ month: "2026-11", meteredUsd: 2 });
    expect(november.reachedAt).toBeUndefined();
    expect(capReached(november, "2026-11", 25)).toBe(false);
  });

  it("reaches the cap exactly at the cap, and never for another month's row or none", () => {
    expect(capReached(undefined, "2026-10", 25)).toBe(false);
    const row = meterProjectUsage(undefined, input("2026-10", 24.99), AT);
    expect(capReached(row, "2026-10", 25)).toBe(false);
    expect(capReached(meterProjectUsage(row, input("2026-10", 0.01), AT), "2026-10", 25)).toBe(
      true,
    );
    expect(capReached(row, "2026-11", 1)).toBe(false);
  });

  it("never lets a negative delta pay the spend back", () => {
    const row = meterProjectUsage(undefined, input("2026-10", 5), AT);
    expect(meterProjectUsage(row, input("2026-10", -3), AT).meteredUsd).toBe(5);
  });
});

describe("charging a dispatch to the project's usage", () => {
  const charge = (dispatchUsd: number, baselineUsd = 0, month = "2026-10") => ({
    projectId: f.scope.projectId,
    month,
    capUsd: 25,
    key: "b#1",
    dispatchUsd,
    baselineUsd,
  });

  it("charges the dispatch's cumulative spend once, however often it is repeated", () => {
    const first = chargeDispatchUsage(undefined, charge(2), AT);
    expect(first).toMatchObject({ meteredUsd: 2, charged: { "b#1": 2 } });
    const again = chargeDispatchUsage(first, charge(2), LATER);
    expect(again.meteredUsd).toBe(2);
    const more = chargeDispatchUsage(again, charge(3.5), LATER);
    expect(more).toMatchObject({ meteredUsd: 3.5, charged: { "b#1": 3.5 } });
    expect(chargeDispatchUsage(more, charge(1), LATER).meteredUsd).toBe(3.5);
  });

  it("knows when a charge is due", () => {
    const row = chargeDispatchUsage(undefined, charge(2), AT);
    const key = { month: "2026-10", key: "b#1", baselineUsd: 0 };
    expect(dispatchChargeDue(row, { ...key, dispatchUsd: 2 })).toBe(false);
    expect(dispatchChargeDue(row, { ...key, dispatchUsd: 2.1 })).toBe(true);
    expect(dispatchChargeDue(undefined, { ...key, dispatchUsd: 0.1 })).toBe(true);
    expect(dispatchChargeDue(undefined, { ...key, dispatchUsd: 0 })).toBe(false);
  });

  it("starts a new month's row from the baseline, and leaves other dispatches' entries", () => {
    const october = chargeDispatchUsage(undefined, charge(4), AT);
    const november = chargeDispatchUsage(october, charge(5, 4, "2026-11"), LATER);
    expect(november).toMatchObject({
      month: "2026-11",
      meteredUsd: 1,
      charged: { "b#1": 5 },
    });
    const other = chargeDispatchUsage(november, { ...charge(2, 0, "2026-11"), key: "b#2" }, LATER);
    expect(other).toMatchObject({
      meteredUsd: 3,
      charged: { "b#1": 5, "b#2": 2 },
    });
  });

  it("parses rows from before the field and notes the cap", () => {
    const legacy = meterProjectUsage(
      undefined,
      {
        projectId: f.scope.projectId,
        month: "2026-10",
        deltaUsd: 1,
        capUsd: 25,
      },
      AT,
    );
    expect(legacy.charged).toBeUndefined();
    const row = chargeDispatchUsage(legacy, charge(30), LATER);
    expect(row.meteredUsd).toBe(31);
    expect(row.reachedAt).toBe(LATER);
  });

  it("names the month before", () => {
    expect(previousMonthOf("2026-11")).toBe("2026-10");
    expect(previousMonthOf("2026-01")).toBe("2025-12");
  });
});

describe("lineQueueOwed", () => {
  const dispatchWith = (publication: Record<string, unknown>) =>
    makeDispatch(f, { publication: { intents: [], ...publication } });

  it("is owed when asked for and the published head is not the one last queued", () => {
    expect(lineQueueOwed(dispatchWith({ lineOwed: true, head: A }))).toBe(true);
    expect(lineQueueOwed(dispatchWith({ lineOwed: true, head: B, lineQueuedUpTo: A }))).toBe(true);
  });

  it("is not owed once queued, when not asked for, or before anything is published", () => {
    expect(lineQueueOwed(dispatchWith({ lineOwed: true, head: A, lineQueuedUpTo: A }))).toBe(false);
    expect(lineQueueOwed(dispatchWith({ head: A }))).toBe(false);
    expect(lineQueueOwed(dispatchWith({ lineOwed: false, head: A }))).toBe(false);
    expect(lineQueueOwed(dispatchWith({ lineOwed: true }))).toBe(false);
  });
});

describe("lineHasWork", () => {
  it("holds for a queue, a batch or a pending push, and for nothing else", () => {
    expect(lineHasWork(empty())).toBe(false);
    expect(lineHasWork(queued())).toBe(true);
    expect(lineHasWork(takeBatch(queued(), 1, { batchId: "b" }, AT).record)).toBe(true);
    const pending = requestPush(
      empty(),
      { head: C, expectedPredecessor: A, bundleKey: "k" },
      1,
      AT,
    );
    if (!pending.ok) throw new Error("expected ok");
    expect(lineHasWork(pending.record)).toBe(true);
    const done = resolvePush(pending.record, C, "published", undefined, LATER);
    if (!done.ok) throw new Error("expected ok");
    expect(lineHasWork(done.record)).toBe(false);
    const blocked = resolvePush(pending.record, C, "protected", "branch protection", LATER);
    if (!blocked.ok) throw new Error("expected ok");
    expect(lineHasWork(blocked.record)).toBe(false);
  });
});

describe("occupiesComputeSlot", () => {
  it.each([
    ["requested", false],
    ["provisioning", true],
    ["ready", true],
    ["running", true],
    ["stopping", true],
    ["stopped", false],
    ["failed", false],
  ] as const)("%s occupies a slot: %s", (status, occupies) => {
    expect(occupiesComputeSlot(status)).toBe(occupies);
  });
});

describe("takeBatch cap", () => {
  it("takes at most MAX_LINE_BATCH_ENTRIES of the oldest entries and leaves the rest queued", () => {
    let record = empty();
    for (let i = 0; i < MAX_LINE_BATCH_ENTRIES + 5; i += 1) {
      record = appendQueueEntry(
        record,
        { program: P1, upTo: i.toString(16).padStart(40, "0") as never },
        AT,
      );
    }
    const taken = takeBatch(record, 1, { batchId: "batch-1" }, AT);
    expect(taken.record.batch?.entries).toEqual(record.queue.slice(0, MAX_LINE_BATCH_ENTRIES));
    expect(taken.record.queue).toEqual(record.queue.slice(MAX_LINE_BATCH_ENTRIES));
    expect(taken.record.queue).toHaveLength(5);
  });
});

describe("settleBatch", () => {
  const batched = () => takeBatch(queued(), 1, { batchId: "batch-1" }, AT).record;
  const { batchId: _id, ...composition } = compositionBody("batch-1");
  const push = { head: C, expectedPredecessor: A, bundleKey: "k" };
  const parkedBody = { ranges: [{ program: P2, upTo: B }], reason: "conflict" };

  it("records the composition and every parked entry in one change and clears the batch", () => {
    const result = settleBatch(
      batched(),
      {
        batchId: "batch-1",
        composition,
        push,
        parked: [parkedBody, parkedBody],
      } as never,
      { compositionId: "comp-1", parkedIds: ["park-1", "park-2"] },
      1,
      LATER,
    );
    if (!result.ok) throw new Error("expected ok");
    expect(result.record.batch).toBeUndefined();
    expect(result.record.compositions).toMatchObject([
      { compositionId: "comp-1", composedAt: LATER },
    ]);
    expect(result.record.parked.map((p) => p.compositionId)).toEqual(["park-1", "park-2"]);
    expect(result.record.updatedAt).toBe(LATER);
  });

  it("settles with neither, clearing the batch", () => {
    const result = settleBatch(
      batched(),
      { batchId: "batch-1", parked: [] } as never,
      { parkedIds: [] },
      1,
      LATER,
    );
    if (!result.ok) throw new Error("expected ok");
    expect(result.record.batch).toBeUndefined();
    expect(result.record.compositions).toEqual([]);
    expect(result.record.parked).toEqual([]);
  });

  it("refuses a stale batch and resolver attempts above the limit", () => {
    expect(
      settleBatch(batched(), { batchId: "batch-0", parked: [] } as never, { parkedIds: [] }, 1, AT),
    ).toMatchObject({ ok: false, reason: "stale_batch" });
    const over = { decision: "gave_up", attempts: LINE_RESOLVER_ATTEMPTS + 1 };
    expect(
      settleBatch(
        batched(),
        {
          batchId: "batch-1",
          composition: { ...composition, resolver: over },
          push,
          parked: [],
        } as never,
        { compositionId: "c", parkedIds: [] },
        1,
        AT,
      ),
    ).toMatchObject({ ok: false, reason: "resolver_attempts" });
    expect(
      settleBatch(
        batched(),
        {
          batchId: "batch-1",
          parked: [{ ...parkedBody, resolver: over }],
        } as never,
        { parkedIds: ["p"] },
        1,
        AT,
      ),
    ).toMatchObject({ ok: false, reason: "resolver_attempts" });
  });

  const settled = () => {
    const result = settleBatch(
      batched(),
      { batchId: "batch-1", composition, push, parked: [] } as never,
      { compositionId: "comp-1", parkedIds: [] },
      3,
      LATER,
    );
    if (!result.ok) throw new Error("expected ok");
    return result.record;
  };

  it("carries the push with the composition, so it survives the owner dying", () => {
    const record = settled();
    expect(record.batch).toBeUndefined();
    expect(record.compositions).toMatchObject([{ commit: C }]);
    expect(record.push).toEqual({
      ...push,
      generation: 3,
      status: "pending",
      requestedAt: LATER,
    });
    expect(lineHasWork(record)).toBe(true);
  });

  it("refuses to settle while a different push is pending, and accepts the same head", () => {
    const other = requestPush(
      batched(),
      { head: B, expectedPredecessor: A, bundleKey: "o" },
      1,
      AT,
    );
    if (!other.ok) throw new Error("expected ok");
    const body = { batchId: "batch-1", composition, push, parked: [] } as never;
    expect(
      settleBatch(other.record, body, { compositionId: "c", parkedIds: [] }, 1, AT),
    ).toMatchObject({ ok: false, reason: "push_pending" });
    const same = requestPush(batched(), push, 1, AT);
    if (!same.ok) throw new Error("expected ok");
    expect(
      settleBatch(same.record, body, { compositionId: "c", parkedIds: [] }, 1, LATER),
    ).toMatchObject({ ok: true });
  });

  it("requeues the ranges of a failed push, and accepts them again", () => {
    const record = settled();
    const taken = { program: P1, upTo: A };
    expect(appendQueueEntry(record, taken, LATER).queue).toEqual([]);
    const failed = resolvePush(record, C, "conflict", "moved", LATER);
    if (!failed.ok) throw new Error("expected ok");
    expect(failed.record.queue).toEqual([{ ...taken, enqueuedAt: LATER }]);
    expect(appendQueueEntry(failed.record, taken, LATER).queue).toHaveLength(1);
    const again = resolvePush(failed.record, C, "error", undefined, LATER);
    if (!again.ok) throw new Error("expected ok");
    expect(again.record.queue).toHaveLength(1);
  });

  it("requeues a failed push ahead of a head queued while it was pending, at its composedAt", () => {
    const record = settled();
    const newer = { program: P1, upTo: B };
    const withNewer = appendQueueEntry(record, newer, "2030-01-01T00:00:00.000Z");
    expect(withNewer.queue).toHaveLength(1);
    const failed = resolvePush(withNewer, C, "conflict", "moved", "2031-01-01T00:00:00.000Z");
    if (!failed.ok) throw new Error("expected ok");
    expect(failed.record.queue).toEqual([
      { program: P1, upTo: A, enqueuedAt: LATER },
      { ...newer, enqueuedAt: "2030-01-01T00:00:00.000Z" },
    ]);
  });

  it("does not requeue when the push published", () => {
    const published = resolvePush(settled(), C, "published", undefined, LATER);
    if (!published.ok) throw new Error("expected ok");
    expect(published.record.queue).toEqual([]);
  });
});

describe("the line's idle wait", () => {
  it("is exported", () => {
    expect(LINE_IDLE_SECONDS).toBe(600);
  });
});

describe("held entries", () => {
  const sha = (n: number) => n.toString(16).padStart(40, "0");
  const manyHeld = Array.from({ length: MAX_LINE_BATCH_ENTRIES + 5 }, (_, i) => ({
    program: P1,
    upTo: sha(i + 1),
    enqueuedAt: AT,
    repairs: 2,
  }));
  const settleHolding = (held: LineRecord["held"], generation = 1) => {
    const base = { ...empty(), queue: held };
    const taken = takeBatch(base, generation, { batchId: "b1" }, AT);
    const result = settleBatch(
      taken.record,
      { batchId: "b1", parked: [], held: held.slice(0, MAX_LINE_BATCH_ENTRIES) } as never,
      { parkedIds: [] },
      generation,
      LATER,
    );
    if (!result.ok) throw new Error("expected ok");
    return result.record;
  };

  it("moves settled held entries into record.held, deduplicated keeping the larger repairs", () => {
    const taken = takeBatch(queued(), 1, { batchId: "b1" }, AT).record;
    const entries = taken.batch?.entries ?? [];
    const first = entries[0];
    if (first === undefined) throw new Error("no entry");
    const result = settleBatch(
      taken,
      {
        batchId: "b1",
        parked: [],
        held: [
          { ...first, repairs: 1 },
          { ...first, repairs: 3 },
          { ...first, repairs: 2 },
        ],
      } as never,
      { parkedIds: [] },
      1,
      LATER,
    );
    if (!result.ok) throw new Error("expected ok");
    expect(result.record.held).toEqual([{ ...first, repairs: 3 }]);
    expect(result.record.batch).toBeUndefined();
  });

  it("refuses held entries that were not in the settled batch", () => {
    const taken = takeBatch(queued(), 1, { batchId: "b1" }, AT).record;
    expect(
      settleBatch(
        taken,
        { batchId: "b1", parked: [], held: [{ program: P1, upTo: C, enqueuedAt: AT }] } as never,
        { parkedIds: [] },
        1,
        LATER,
      ),
    ).toMatchObject({ ok: false, reason: "held_not_in_batch" });
  });

  it("never blocks unrelated queued entries, however many are held", () => {
    const record = settleHolding(manyHeld);
    expect(record.held).toHaveLength(MAX_LINE_BATCH_ENTRIES);
    const withWork = appendQueueEntry(record, { program: P2, upTo: B }, LATER);
    const taken = takeBatch(withWork, 1, { batchId: "b2" }, LATER).record;
    expect(taken.batch?.entries.map((e) => e.upTo)).toEqual([
      ...manyHeld.slice(MAX_LINE_BATCH_ENTRIES).map((e) => e.upTo),
      B,
    ]);
    expect(taken.held).toHaveLength(MAX_LINE_BATCH_ENTRIES);
  });

  it("puts released entries at the queue front with repairs intact", () => {
    const record = appendQueueEntry(
      settleHolding(manyHeld.slice(0, 2)),
      { program: P2, upTo: B },
      LATER,
    );
    const released = takeBatch(record, 1, { batchId: "b2" }, LATER, [
      { program: P1, upTo: sha(2) },
    ]).record;
    expect(released.batch?.entries.map((e) => [e.upTo, e.repairs])).toEqual([
      [sha(2), 2],
      [B, undefined],
    ]);
    expect(released.held.map((e) => e.upTo)).toEqual([sha(1)]);
  });

  it("releases every held entry when a newer generation takes", () => {
    const record = settleHolding(manyHeld.slice(0, 2));
    const taken = takeBatch(record, 2, { batchId: "b2" }, LATER).record;
    expect(taken.held).toEqual([]);
    expect(taken.batch).toMatchObject({ generation: 2 });
    expect(taken.batch?.entries).toEqual(manyHeld.slice(0, 2));
  });

  it("keeps repairs when a rejected push requeues the composition's ranges", () => {
    const batched = takeBatch(queued(), 1, { batchId: "b" }, AT).record;
    const composed = composeBatch(
      batched,
      compositionBody("b", { ranges: [{ program: P1, upTo: A, repairs: 3 }] }) as never,
      "comp-1",
      AT,
    );
    if (!composed.ok) throw new Error("expected ok");
    const pushed = requestPush(
      composed.record,
      { head: C, expectedPredecessor: A, bundleKey: "k" },
      1,
      AT,
    );
    if (!pushed.ok) throw new Error("expected ok");
    const resolved = resolvePush(pushed.record, C, "conflict", "no", LATER);
    if (!resolved.ok) throw new Error("expected ok");
    expect(resolved.record.queue[0]).toMatchObject({ program: P1, upTo: A, repairs: 3 });
  });

  it("keeps the repaired commit through settle, a rejected push, held and a new generation", () => {
    const batched = takeBatch(queued(), 1, { batchId: "b" }, AT).record;
    const composed = composeBatch(
      batched,
      compositionBody("b", {
        ranges: [{ program: P1, upTo: A, repairs: 3, repaired: B }],
      }) as never,
      "comp-1",
      AT,
    );
    if (!composed.ok) throw new Error("expected ok");
    expect(composed.record.compositions[0]?.ranges).toEqual([
      { program: P1, upTo: A, repairs: 3, repaired: B },
    ]);
    const pushed = requestPush(
      composed.record,
      { head: C, expectedPredecessor: A, bundleKey: "k" },
      1,
      AT,
    );
    if (!pushed.ok) throw new Error("expected ok");
    const resolved = resolvePush(pushed.record, C, "conflict", "no", LATER);
    if (!resolved.ok) throw new Error("expected ok");
    expect(resolved.record.queue[0]).toMatchObject({
      program: P1,
      upTo: A,
      repairs: 3,
      repaired: B,
    });

    // Taken again and held behind another repair, it keeps the commit through a generation change.
    const retaken = takeBatch(resolved.record, 1, { batchId: "b2" }, LATER).record;
    const entry = retaken.batch?.entries.find((e) => e.program === P1);
    if (entry === undefined) throw new Error("no entry");
    expect(entry).toMatchObject({ repairs: 3, repaired: B });
    const held = settleBatch(
      retaken,
      { batchId: "b2", parked: [], held: [entry] } as never,
      { parkedIds: [] },
      1,
      LATER,
    );
    if (!held.ok) throw new Error("expected ok");
    expect(held.record.held[0]).toMatchObject({ repaired: B });
    const replaced = takeBatch(held.record, 2, { batchId: "b3" }, LATER).record;
    expect(replaced.batch?.entries.find((e) => e.program === P1)).toMatchObject({
      repairs: 3,
      repaired: B,
    });
  });

  it("stores the repair ref from a composition and from parked bodies", () => {
    const repair = { runId: f.ids.next("run"), jobContractId: f.ids.next("job") };
    const batched = takeBatch(queued(), 1, { batchId: "b" }, AT).record;
    const { batchId: _id, ...composition } = compositionBody("b", { repair });
    const result = settleBatch(
      batched,
      {
        batchId: "b",
        composition,
        push: { head: C, expectedPredecessor: A, bundleKey: "k" },
        parked: [{ ranges: [{ program: P2, upTo: B }], reason: "x", repair }],
      } as never,
      { compositionId: "c1", parkedIds: ["p1"] },
      1,
      LATER,
    );
    if (!result.ok) throw new Error("expected ok");
    expect(result.record.compositions[0]?.repair).toEqual(repair);
    expect(result.record.parked[0]?.repair).toEqual(repair);
  });
});

describe("recordAttempt", () => {
  const held = (): LineRecord => ({
    ...empty(),
    held: [{ program: P1, upTo: A, enqueuedAt: AT, repairs: 1 }],
    heldBy: 1,
  });

  it("raises the held entry's repairs and keeps the words, never lowering the count", () => {
    const first = recordAttempt(
      held(),
      { program: P1, upTo: A, repairs: 2, lastWords: "no" },
      1,
      LATER,
    );
    if (!first.ok) throw new Error("expected ok");
    expect(first.record.held[0]).toMatchObject({ repairs: 2, lastWords: "no" });
    const late = recordAttempt(first.record, { program: P1, upTo: A, repairs: 1 }, 1, LATER);
    if (!late.ok) throw new Error("expected ok");
    expect(late.record.held[0]?.repairs).toBe(2);
  });

  it("refuses a generation that does not hold the entries, and a range not held", () => {
    expect(recordAttempt(held(), { program: P1, upTo: A, repairs: 2 }, 2, LATER)).toMatchObject({
      ok: false,
      reason: "stale_generation",
    });
    expect(recordAttempt(held(), { program: P2, upTo: B, repairs: 2 }, 1, LATER)).toMatchObject({
      ok: false,
      reason: "not_held",
    });
  });
});

describe("requeueParked (P25, D-P25-05)", () => {
  const parked = (): LineRecord =>
    makeLineRecord(f, {
      parked: [
        {
          compositionId: "b1-p0",
          ranges: [{ program: P1, upTo: A, repairs: 3 }],
          reason: "main does not compose onto the line",
          parkedAt: AT,
        },
        {
          compositionId: "b1-p1",
          ranges: [{ program: P2, upTo: B }],
          reason: "main does not compose onto the line",
          parkedAt: AT,
        },
      ],
    });

  it("queues every parked range afresh, with no repairs, and records who sent it back", () => {
    const change = requeueParked(parked(), {}, "user-1", LATER);
    if (!change.ok) throw new Error(change.detail);
    expect(change.record.queue).toEqual([
      { program: P1, upTo: A, enqueuedAt: LATER },
      { program: P2, upTo: B, enqueuedAt: LATER },
    ]);
    expect(change.record.requeued).toEqual([
      { parkedId: "b1-p0", at: LATER, by: "user-1" },
      { parkedId: "b1-p1", at: LATER, by: "user-1" },
    ]);
    // The parked entries stay as they were recorded.
    expect(change.record.parked).toEqual(parked().parked);
    expect(isRequeued(change.record, "b1-p0")).toBe(true);
    expect(lineHasWork(change.record)).toBe(true);
  });

  it("sends back only one program's ranges when asked", () => {
    const change = requeueParked(parked(), { program: P2 }, "user-1", LATER);
    if (!change.ok) throw new Error(change.detail);
    expect(change.record.queue.map((entry) => entry.program)).toEqual([P2]);
    expect(isRequeued(change.record, "b1-p0")).toBe(false);
  });

  it("requeues a parked revert whose parked history entry was evicted, by program and for all", () => {
    const stranded = (): LineRecord => {
      const base = makeLineRecord(f, {
        parked: [
          {
            compositionId: "b1-p1",
            ranges: [{ program: P2, upTo: B }],
            reason: "x",
            parkedAt: AT,
          },
        ],
        reverts: [
          {
            revertId: "rev-gone",
            program: P1,
            kind: "revert",
            by: "ada",
            requestedAt: AT,
            reason: "bad",
            upTo: A,
            status: "parked",
            repairs: 3,
            lastWords: "stuck",
            parked: { at: AT, reason: "3 repairs were spent" },
          },
        ],
      });
      return base;
    };
    const byProgram = requeueParked(stranded(), { program: P1 }, "user-1", LATER);
    if (!byProgram.ok) throw new Error(byProgram.detail);
    const request = byProgram.record.reverts?.[0];
    expect(request?.status).toBe("queued");
    expect(request?.repairs).toBeUndefined();
    expect(request?.lastWords).toBeUndefined();
    expect(request?.parked).toBeUndefined();
    expect(isRequeued(byProgram.record, "b1-p1")).toBe(false);
    const all = requeueParked(stranded(), {}, "user-1", LATER);
    if (!all.ok) throw new Error(all.detail);
    expect(all.record.reverts?.[0]?.status).toBe("queued");
    expect(isRequeued(all.record, "b1-p1")).toBe(true);
    expect(requeueParked(byProgram.record, { program: P1 }, "user-1", LATER)).toMatchObject({
      ok: false,
      reason: "nothing_parked",
    });
  });

  it("does not queue a range twice, and refuses when nothing is left to send back", () => {
    const already = { ...parked(), queue: [{ program: P1, upTo: A, enqueuedAt: AT }] };
    const change = requeueParked(already, {}, "user-1", LATER);
    if (!change.ok) throw new Error(change.detail);
    expect(change.record.queue.map((entry) => entry.program)).toEqual([P1, P2]);
    expect(requeueParked(change.record, {}, "user-1", LATER)).toMatchObject({
      ok: false,
      reason: "nothing_parked",
    });
    expect(requeueParked(empty(), { program: P1 }, "user-1", LATER)).toMatchObject({
      ok: false,
      reason: "nothing_parked",
    });
  });
});

describe("the line's door (S-01)", () => {
  const T1 = "2026-10-27T12:00:00.000Z";
  const T2 = "2026-10-27T13:00:00.000Z";
  const okRecord = (change: ReturnType<typeof acceptAtDoor>): LineRecord => {
    if (!change.ok) throw new Error(change.detail);
    return change.record;
  };
  const held = (): LineRecord => enterLine(empty(), { program: P1, upTo: A }, true, AT);

  it("programHolds needs a line and hold", () => {
    expect(programHolds({ line: {}, lineEntry: "hold" } as never)).toBe(true);
    expect(programHolds({ lineEntry: "hold" } as never)).toBe(false);
    expect(programHolds({ line: {}, lineEntry: "flow" } as never)).toBe(false);
    expect(programHolds({ line: {} } as never)).toBe(false);
  });

  it("flow with no entry queues as today", () => {
    const r = enterLine(empty(), { program: P1, upTo: A }, false, AT);
    expect(r).toEqual(appendQueueEntry(empty(), { program: P1, upTo: A }, AT));
    expect(r.door).toBeUndefined();
  });

  it("hold with no entry adds a door entry and leaves the queue", () => {
    const r = held();
    expect(r.queue).toEqual([]);
    expect(doorEntryOf(r, P1)).toEqual({ program: P1, upTo: A, since: AT, why: "held" });
    expect(waitingAtDoor(r)).toHaveLength(1);
    expect(doorEntryOf(r, P2)).toBeUndefined();
  });

  it("refresh keeps since and moves upTo", () => {
    const r = enterLine(held(), { program: P1, upTo: B }, true, LATER);
    expect(doorEntryOf(r, P1)).toMatchObject({ upTo: B, since: AT });
    expect(r.queue).toEqual([]);
    const p = putAtDoor(held(), { program: P1, upTo: B }, "held", LATER);
    expect(doorEntryOf(p, P1)).toMatchObject({ upTo: B, since: AT });
  });

  it("accepted then entered again queues the new head", () => {
    const accepted = okRecord(acceptAtDoor(held(), P1, "alice", T1));
    expect(accepted.queue.map((q) => q.upTo)).toEqual([A]);
    expect(doorEntryOf(accepted, P1)?.decision).toEqual({ kind: "accepted", by: "alice", at: T1 });
    const r = enterLine(accepted, { program: P1, upTo: B }, true, T2);
    expect(r.queue.map((q) => q.upTo)).toEqual([A, B]);
    expect(doorEntryOf(r, P1)).toMatchObject({ upTo: B });
  });

  it("discarded then entered again queues nothing and stays discarded", () => {
    const d = okRecord(discardAtDoor(held(), P1, "alice", "no", T1));
    expect(d.queue).toEqual([]);
    expect(discardedAtDoor(d)).toHaveLength(1);
    expect(waitingAtDoor(d)).toHaveLength(0);
    const r = enterLine(d, { program: P1, upTo: B }, true, T2);
    expect(r.queue).toEqual([]);
    expect(doorEntryOf(r, P1)).toMatchObject({
      upTo: B,
      decision: { kind: "discarded", reason: "no" },
    });
  });

  it("accepts a discarded entry", () => {
    const d = okRecord(discardAtDoor(held(), P1, "alice", "no", T1));
    const r = okRecord(acceptAtDoor(d, P1, "bob", T2));
    expect(r.queue.map((q) => q.upTo)).toEqual([A]);
    expect(doorEntryOf(r, P1)?.decision?.kind).toBe("accepted");
  });

  it("refuses accept and discard of an absent or wrong-state entry", () => {
    expect(acceptAtDoor(empty(), P1, "a", T1)).toMatchObject({ ok: false, reason: "not_at_door" });
    expect(discardAtDoor(empty(), P1, "a", "x", T1)).toMatchObject({
      ok: false,
      reason: "not_at_door",
    });
    const accepted = okRecord(acceptAtDoor(held(), P1, "a", T1));
    expect(acceptAtDoor(accepted, P1, "a", T2)).toMatchObject({ ok: false, reason: "not_at_door" });
    expect(discardAtDoor(accepted, P1, "a", "x", T2)).toMatchObject({
      ok: false,
      reason: "not_at_door",
    });
    const d = okRecord(discardAtDoor(held(), P1, "a", "x", T1));
    expect(discardAtDoor(d, P1, "a", "y", T2)).toMatchObject({ ok: false, reason: "not_at_door" });
  });

  it("putAtDoor with why reverted replaces an accepted decision", () => {
    const accepted = okRecord(acceptAtDoor(held(), P1, "a", T1));
    const r = putAtDoor(accepted, { program: P1, upTo: B }, "reverted", T2);
    expect(doorEntryOf(r, P1)).toEqual({ program: P1, upTo: B, since: T2, why: "reverted" });
    expect(r.door).toHaveLength(1);
  });

  it("an accepted program entered with the same head queues nothing twice", () => {
    const accepted = okRecord(acceptAtDoor(held(), P1, "a", T1));
    expect(enterLine(accepted, { program: P1, upTo: A }, false, T2).queue).toHaveLength(1);
  });
});

describe("reverting a program off the line (S-02)", () => {
  const D = "d".repeat(40);
  const E = "e".repeat(40);
  const T1 = "2026-10-27T12:00:00.000Z";
  const T2 = "2026-10-27T13:00:00.000Z";
  const T3 = "2026-10-27T14:00:00.000Z";
  const T4 = "2026-10-27T15:00:00.000Z";

  const ok = (change: ReturnType<typeof requestRevert>): LineRecord => {
    if (!change.ok) throw new Error(`refused: ${change.reason}`);
    return change.record;
  };
  const landedRecord = (extra: Record<string, unknown> = {}): LineRecord =>
    empty().landed === undefined
      ? makeLineRecord(f, { landed: [{ program: P1, upTo: A, at: AT }], ...extra })
      : empty();
  const revertEntry = (revertId: string, extra: Record<string, unknown> = {}) => ({
    revertId,
    program: P1,
    kind: "revert" as const,
    merges: [A],
    by: "ada",
    requestedAt: T1,
    reason: "broke the build",
    ...extra,
  });
  /** Takes the one revert batch and settles it with a composition and its push. */
  const composeRevert = (record: LineRecord, revertId = "rev-1", entry = revertEntry(revertId)) => {
    const taken = takeBatch(record, 1, { batchId: "batch-r" }, T2);
    if (taken.batch === undefined) throw new Error("expected a revert batch");
    const body = {
      batchId: "batch-r",
      composition: {
        commit: D,
        parent: C,
        ranges: [],
        revert: entry,
        verification: makeLineVerification(f),
      },
      push: { head: D, expectedPredecessor: C, bundleKey: "k" },
      parked: [],
    };
    const settled = settleBatch(
      taken.record,
      body as never,
      { compositionId: "comp-r", parkedIds: [] },
      1,
      T2,
    );
    if (!settled.ok) throw new Error(`refused: ${settled.reason}`);
    return settled.record;
  };

  describe("requestRevert", () => {
    it("takes a program on the line (landed), queues a request and removes its queue entries", () => {
      const base = appendQueueEntry(landedRecord(), { program: P1, upTo: B }, T1);
      const next = ok(
        requestRevert(base, { program: P1, by: "ada", reason: "bad", revertId: "rev-1" }, T2),
      );
      expect(next.queue).toEqual([]);
      expect(next.reverts).toEqual([
        {
          revertId: "rev-1",
          program: P1,
          kind: "revert",
          by: "ada",
          requestedAt: T2,
          reason: "bad",
          upTo: B,
          status: "queued",
        },
      ]);
      expect(lineHasWork(next)).toBe(true);
    });

    it("uses landed's upTo when nothing of the program is queued, even after its compositions were evicted", () => {
      const next = ok(
        requestRevert(landedRecord(), { program: P1, by: "ada", reason: "x", revertId: "r" }, T1),
      );
      expect(next.reverts?.[0]?.upTo).toBe(A);
    });

    it("keeps other programs' queue entries", () => {
      const base = appendQueueEntry(landedRecord(), { program: P2, upTo: B }, T1);
      const next = ok(
        requestRevert(base, { program: P1, by: "ada", reason: "x", revertId: "r" }, T2),
      );
      expect(next.queue.map((e) => e.program)).toEqual([P2]);
    });

    it("accepts a kept pushed composition naming the program, but not one with a newer kept revert", () => {
      const pushed = {
        compositionId: "c1",
        commit: C,
        parent: A,
        ranges: [{ program: P1, upTo: B }],
        verification: makeLineVerification(f),
        composedAt: AT,
        pushed: { at: AT },
      };
      const on = makeLineRecord(f, { compositions: [pushed] });
      expect(
        ok(requestRevert(on, { program: P1, by: "a", reason: "x", revertId: "r" }, T1)).reverts?.[0]
          ?.upTo,
      ).toBe(B);
      const off = makeLineRecord(f, {
        compositions: [
          pushed,
          {
            ...pushed,
            compositionId: "c2",
            commit: D,
            parent: C,
            ranges: [],
            revert: revertEntry("old"),
          },
        ],
      });
      const refused = requestRevert(off, { program: P1, by: "a", reason: "x", revertId: "r" }, T1);
      expect(refused).toMatchObject({ ok: false, reason: "nothing_on_line" });
      const back = makeLineRecord(f, {
        compositions: [
          ...off.compositions,
          {
            ...pushed,
            compositionId: "c3",
            commit: E,
            parent: D,
            ranges: [],
            revert: revertEntry("ret", { kind: "return" }),
          },
        ],
      });
      expect(requestRevert(back, { program: P1, by: "a", reason: "x", revertId: "r" }, T1).ok).toBe(
        true,
      );
    });

    it("refuses a program with no landed entry and no pushed composition, and keeps the queue", () => {
      const input = { program: P1, by: "ada", reason: "x", revertId: "r" };
      expect(requestRevert(empty(), input, T1)).toMatchObject({
        ok: false,
        reason: "nothing_on_line",
        detail: expect.stringContaining("no landed work"),
      });
      const queued = appendQueueEntry(empty(), { program: P1, upTo: B }, AT);
      expect(requestRevert(queued, input, T1)).toMatchObject({
        ok: false,
        reason: "nothing_on_line",
      });
      expect(queued.queue).toHaveLength(1);
    });

    it("refuses a program whose only composition's push was refused, and leaves the record as it was", () => {
      const refused = makeLineRecord(f, {
        compositions: [
          {
            compositionId: "c1",
            commit: C,
            parent: A,
            ranges: [{ program: P1, upTo: B }],
            verification: makeLineVerification(f),
            composedAt: AT,
          },
        ],
      });
      const before = JSON.stringify(refused);
      expect(
        requestRevert(refused, { program: P1, by: "ada", reason: "x", revertId: "r" }, T1),
      ).toMatchObject({ ok: false, reason: "nothing_on_line" });
      expect(JSON.stringify(refused)).toBe(before);
    });

    it("accepts a program in landed whose compositions were evicted", () => {
      const next = ok(
        requestRevert(
          landedRecord({ compositions: [] }),
          { program: P1, by: "ada", reason: "x", revertId: "r" },
          T1,
        ),
      );
      expect(next.reverts?.[0]?.upTo).toBe(A);
    });

    it("refuses a second request while one exists, of either kind", () => {
      const once = ok(
        requestRevert(landedRecord(), { program: P1, by: "a", reason: "x", revertId: "r" }, T1),
      );
      expect(
        requestRevert(once, { program: P1, by: "a", reason: "x", revertId: "r2" }, T2),
      ).toMatchObject({
        ok: false,
        reason: "revert_pending",
      });
    });
  });

  describe("takeBatch", () => {
    it("hands the request out first as a batch of its own, and marks it taken", () => {
      const requested = ok(
        requestRevert(landedRecord(), { program: P1, by: "a", reason: "x", revertId: "r" }, T1),
      );
      const withQueue = appendQueueEntry(requested, { program: P2, upTo: B }, T1);
      const taken = takeBatch(withQueue, 1, { batchId: "b1" }, T2);
      expect(taken.batch?.entries).toEqual([]);
      expect(taken.batch?.revert).toMatchObject({ revertId: "r", status: "taken", upTo: A });
      expect(taken.record.reverts?.[0]?.status).toBe("taken");
      expect(taken.record.queue.map((e) => e.program)).toEqual([P2]);
      // The queue waits behind it.
      expect(takeBatch(taken.record, 1, { batchId: "b2" }, T3).batch?.batchId).toBe("b1");
    });

    it("does not hand it out while a repair of its program is held", () => {
      const requested = ok(
        requestRevert(landedRecord(), { program: P1, by: "a", reason: "x", revertId: "r" }, T1),
      );
      const held = { ...requested, held: [{ program: P1, upTo: B, enqueuedAt: AT }], heldBy: 1 };
      expect(takeBatch(held, 1, { batchId: "b1" }, T2).batch).toBeUndefined();
    });

    it("absorbs a held range released by an owner replacement; it is never batched", () => {
      const requested = ok(
        requestRevert(landedRecord(), { program: P1, by: "a", reason: "x", revertId: "r" }, T1),
      );
      const held = {
        ...requested,
        held: [{ program: P1, upTo: B, enqueuedAt: T2, repairs: 1 }],
        heldBy: 1,
      };
      const first = takeBatch(held, 2, { batchId: "b1" }, T3);
      expect(first.batch?.revert?.revertId).toBe("r");
      expect(first.record.queue).toEqual([]);
      expect(first.record.held).toEqual([]);
      expect(first.record.reverts?.[0]?.upTo).toBe(B);
    });

    it("absorbs entries that reach the queue by an explicit release, and with no batch to give", () => {
      const requested = ok(
        requestRevert(landedRecord(), { program: P1, by: "a", reason: "x", revertId: "r" }, T1),
      );
      const taken = takeBatch(requested, 1, { batchId: "b1" }, T2);
      const leaked = { ...taken.record, queue: [{ program: P1, upTo: B, enqueuedAt: T3 }] };
      const next = takeBatch(leaked, 1, { batchId: "b2" }, T4);
      expect(next.record.queue).toEqual([]);
      expect(next.record.reverts?.[0]?.upTo).toBe(B);
      expect(next.batch?.batchId).toBe("b1");
    });

    it("hands a held revert batch back with the request as it now is (repairs charged since)", () => {
      const requested = ok(
        requestRevert(landedRecord(), { program: P1, by: "a", reason: "x", revertId: "r" }, T1),
      );
      const taken = takeBatch(
        requested,
        { runId: "run_a" as never, generation: 1 },
        { batchId: "b1" },
        T2,
      );
      const charged = recordRevertAttempt(
        taken.record,
        { revertId: "r", repairs: 2, lastWords: "no" },
        { runId: "run_a" as never, generation: 1 },
        T3,
      );
      if (!charged.ok) throw new Error(charged.reason);
      const again = takeBatch(
        charged.record,
        { runId: "run_b" as never, generation: 2 },
        { batchId: "b2" },
        T4,
      );
      expect(again.batch?.batchId).toBe("b1");
      expect(again.batch?.generation).toBe(2);
      expect(again.batch?.revert).toMatchObject({ repairs: 2, lastWords: "no", status: "taken" });
    });
  });

  describe("recordRevertAttempt", () => {
    const taken = () =>
      takeBatch(
        ok(requestRevert(landedRecord(), { program: P1, by: "a", reason: "x", revertId: "r" }, T1)),
        1,
        { batchId: "b1" },
        T2,
      ).record;

    it("charges the attempt and never gives budget back", () => {
      const one = recordRevertAttempt(taken(), { revertId: "r", repairs: 2 }, 1, T3);
      if (!one.ok) throw new Error(one.reason);
      const back = recordRevertAttempt(
        one.record,
        { revertId: "r", repairs: 1, lastWords: "w" },
        1,
        T4,
      );
      if (!back.ok) throw new Error(back.reason);
      expect(back.record.reverts?.[0]).toMatchObject({ repairs: 2, lastWords: "w" });
    });

    it("refuses a non-holder and an unknown revertId", () => {
      const owner = { runId: "run_a" as never, generation: 1 };
      const held = takeBatch(
        ok(requestRevert(landedRecord(), { program: P1, by: "a", reason: "x", revertId: "r" }, T1)),
        owner,
        { batchId: "b1" },
        T2,
      ).record;
      expect(
        recordRevertAttempt(
          held,
          { revertId: "r", repairs: 1 },
          { runId: "run_b" as never, generation: 1 },
          T3,
        ),
      ).toMatchObject({ ok: false, reason: "stale_generation" });
      expect(recordRevertAttempt(taken(), { revertId: "zzz", repairs: 1 }, 1, T3)).toMatchObject({
        ok: false,
        reason: "no_such_revert",
      });
    });
  });

  describe("settleBatch", () => {
    it("keeps the request through settle, marked settled with its composition", () => {
      const settled = composeRevert(
        ok(
          requestRevert(
            landedRecord(),
            { program: P1, by: "a", reason: "x", revertId: "rev-1" },
            T1,
          ),
        ),
      );
      expect(settled.batch).toBeUndefined();
      expect(settled.reverts?.[0]).toMatchObject({ status: "settled", compositionId: "comp-r" });
      expect(settled.compositions.at(-1)?.revert?.revertId).toBe("rev-1");
      expect(settled.push).toMatchObject({ head: D, status: "pending" });
    });

    it("refuses a settlement that does not carry the batch's revert", () => {
      const requested = ok(
        requestRevert(landedRecord(), { program: P1, by: "a", reason: "x", revertId: "rev-1" }, T1),
      );
      const taken = takeBatch(requested, 1, { batchId: "b" }, T2).record;
      const body = (revert: unknown) =>
        ({
          batchId: "b",
          composition: {
            commit: D,
            parent: C,
            ranges: [{ program: P1, upTo: A }],
            ...(revert === undefined ? {} : { revert }),
            verification: makeLineVerification(f),
          },
          push: { head: D, expectedPredecessor: C, bundleKey: "k" },
          parked: [],
        }) as never;
      const ids = { compositionId: "c", parkedIds: [] };
      expect(settleBatch(taken, body(undefined), ids, 1, T3)).toMatchObject({
        ok: false,
        reason: "revert_mismatch",
      });
      expect(settleBatch(taken, body(revertEntry("other")), ids, 1, T3)).toMatchObject({
        ok: false,
        reason: "revert_mismatch",
      });
      // And a range batch cannot carry a revert.
      const rangeBatch = takeBatch(queued(), 1, { batchId: "b" }, T2).record;
      expect(settleBatch(rangeBatch, body(revertEntry("x")), ids, 1, T3)).toMatchObject({
        ok: false,
        reason: "revert_mismatch",
      });
    });

    it("parks the request with its reason and repairs kept", () => {
      const requested = ok(
        requestRevert(landedRecord(), { program: P1, by: "a", reason: "x", revertId: "rev-1" }, T1),
      );
      const taken = takeBatch(requested, 1, { batchId: "b" }, T2).record;
      const charged = recordRevertAttempt(taken, { revertId: "rev-1", repairs: 3 }, 1, T2);
      if (!charged.ok) throw new Error(charged.reason);
      const settled = settleBatch(
        charged.record,
        {
          batchId: "b",
          parked: [{ ranges: [], revert: revertEntry("rev-1"), reason: "conflicts" }],
        } as never,
        { parkedIds: ["b-p0"] },
        1,
        T3,
      );
      if (!settled.ok) throw new Error(settled.reason);
      expect(settled.record.reverts?.[0]).toMatchObject({
        status: "parked",
        repairs: 3,
        parked: { reason: "conflicts", at: T3 },
      });
      expect(settled.record.parked[0]?.revert?.revertId).toBe("rev-1");
      expect(lineHasWork(settled.record)).toBe(false);

      // requeueParked sends it back to queued with a fresh budget.
      const requeued = requeueParked(settled.record, {}, "ada", T4);
      if (!requeued.ok) throw new Error(requeued.reason);
      const { reverts } = requeued.record;
      expect(reverts?.[0]).toMatchObject({ status: "queued" });
      expect(reverts?.[0]?.repairs).toBeUndefined();
      expect(reverts?.[0]?.parked).toBeUndefined();
      expect(isRequeued(requeued.record, "b-p0")).toBe(true);
      expect(lineHasWork(requeued.record)).toBe(true);
      // Picked by program, and nothing to send afterwards.
      expect(requeueParked(settled.record, { program: P1 }, "ada", T4).ok).toBe(true);
      expect(requeueParked(requeued.record, {}, "ada", T4)).toMatchObject({
        ok: false,
        reason: "nothing_parked",
      });
    });
  });

  describe("resolvePush", () => {
    const settledRevert = () =>
      composeRevert(
        ok(
          requestRevert(
            landedRecord(),
            { program: P1, by: "ada", reason: "broke it", revertId: "rev-1" },
            T1,
          ),
        ),
      );

    it("publishing a revert removes the request and landed, and puts the program at the door with durable facts", () => {
      const published = resolvePush(settledRevert(), D, "published", undefined, T3);
      if (!published.ok) throw new Error(published.reason);
      const next = published.record;
      expect(next.reverts).toBeUndefined();
      expect(next.landed).toEqual([]);
      expect(doorEntryOf(next, P1)).toMatchObject({
        program: P1,
        upTo: A,
        why: "reverted",
        since: T3,
        revert: {
          compositionId: "comp-r",
          parent: C,
          commit: D,
          merges: [A],
          by: "ada",
          requestedAt: T1,
          reason: "broke the build",
          at: T3,
        },
      });
      expect(doorEntryOf(next, P1)?.decision).toBeUndefined();
    });

    it("a head published between settle and publish lands on the door entry, and queues nothing", () => {
      const settled = settledRevert();
      const during = enterLine(settled, { program: P1, upTo: E }, false, T2);
      expect(during.queue).toEqual([]);
      expect(during.reverts?.[0]?.upTo).toBe(E);
      const published = resolvePush(during, D, "published", undefined, T3);
      if (!published.ok) throw new Error(published.reason);
      expect(doorEntryOf(published.record, P1)?.upTo).toBe(E);
      expect(published.record.queue).toEqual([]);
    });

    it("a rejected push puts the request back to queued, repairs kept and composition cleared", () => {
      const settled = settledRevert();
      const charged = {
        ...settled,
        reverts: settled.reverts?.map((r) => ({ ...r, repairs: 2 })),
      } as LineRecord;
      const rejected = resolvePush(charged, D, "conflict", "moved", T3);
      if (!rejected.ok) throw new Error(rejected.reason);
      expect(rejected.record.reverts?.[0]).toMatchObject({ status: "queued", repairs: 2 });
      expect(rejected.record.reverts?.[0]?.compositionId).toBeUndefined();
      expect(rejected.record.landed).toEqual([{ program: P1, upTo: A, at: AT }]);
      expect(lineHasWork(rejected.record)).toBe(true);
    });

    it("a refused push keeps the request settled", () => {
      const refused = resolvePush(settledRevert(), D, "protected", undefined, T3);
      if (!refused.ok) throw new Error(refused.reason);
      expect(refused.record.reverts?.[0]?.status).toBe("settled");
    });

    it("a range composition publishing lands its program", () => {
      const { record } = takeBatch(queued(), 1, { batchId: "batch-1" }, AT);
      const composed = composeBatch(record, compositionBody("batch-1") as never, "comp-1", AT);
      if (!composed.ok) throw new Error("composed");
      const pushing = requestPush(
        composed.record,
        { head: C, expectedPredecessor: A, bundleKey: "k" },
        1,
        AT,
      );
      if (!pushing.ok) throw new Error("push");
      const published = resolvePush(pushing.record, C, "published", undefined, T1);
      if (!published.ok) throw new Error("resolve");
      expect(published.record.landed).toEqual([{ program: P1, upTo: A, at: T1 }]);
    });
  });

  describe("the return after accept", () => {
    const atDoor = () => {
      const published = resolvePush(
        composeRevert(
          ok(
            requestRevert(
              landedRecord(),
              { program: P1, by: "ada", reason: "x", revertId: "rev-1" },
              T1,
            ),
          ),
        ),
        D,
        "published",
        undefined,
        T3,
      );
      if (!published.ok) throw new Error(published.reason);
      return published.record;
    };

    it("accepting a reverted program queues a return, not a range", () => {
      const accepted = acceptAtDoor(atDoor(), P1, "ada", T4);
      if (!accepted.ok) throw new Error(accepted.reason);
      expect(accepted.record.queue).toEqual([]);
      expect(accepted.record.reverts).toEqual([
        {
          revertId: "comp-r-return",
          program: P1,
          kind: "return",
          by: "ada",
          requestedAt: T4,
          upTo: A,
          undo: { parent: C, commit: D },
          status: "queued",
        },
      ]);
      expect(doorEntryOf(accepted.record, P1)?.decision?.kind).toBe("accepted");
      expect(lineHasWork(accepted.record)).toBe(true);
    });

    it("accepting a held program queues a range as before", () => {
      const held = putAtDoor(empty(), { program: P1, upTo: B }, "held", AT);
      const accepted = ok(acceptAtDoor(held, P1, "ada", T1));
      expect(accepted.queue).toHaveLength(1);
      expect(accepted.reverts).toBeUndefined();
    });

    const returnTaken = () => {
      const accepted = acceptAtDoor(atDoor(), P1, "ada", T4);
      if (!accepted.ok) throw new Error(accepted.reason);
      return takeBatch(accepted.record, 1, { batchId: "b-ret" }, T4);
    };
    const settleReturn = (record: LineRecord) => {
      const entry = revertEntry("comp-r-return", { kind: "return", merges: [D] });
      const settled = settleBatch(
        record,
        {
          batchId: "b-ret",
          composition: {
            commit: E,
            parent: D,
            ranges: [],
            revert: entry,
            verification: makeLineVerification(f),
          },
          push: { head: E, expectedPredecessor: D, bundleKey: "k" },
          parked: [],
        } as never,
        { compositionId: "comp-ret", parkedIds: [] },
        1,
        T4,
      );
      if (!settled.ok) throw new Error(settled.reason);
      return settled.record;
    };

    it("a return lands the program again and marks the door entry returned", () => {
      const taken = returnTaken();
      expect(taken.batch?.revert).toMatchObject({
        kind: "return",
        status: "taken",
        undo: { parent: C, commit: D },
      });
      const settled = settleReturn(taken.record);
      expect(settled.reverts?.[0]).toMatchObject({ status: "settled", composedUpTo: A });
      const published = resolvePush(settled, E, "published", undefined, T4);
      if (!published.ok) throw new Error(published.reason);
      expect(published.record.reverts).toBeUndefined();
      expect(published.record.landed).toEqual([{ program: P1, upTo: A, at: T4 }]);
      expect(doorEntryOf(published.record, P1)?.revert?.returned).toBe(T4);
      expect(published.record.queue).toEqual([]);
    });

    it("a return composed without a range for the program leaves a newer head queued", () => {
      const taken = returnTaken();
      const during = enterLine(taken.record, { program: P1, upTo: B }, false, T4);
      const settled = settleReturn(during);
      expect(settled.reverts?.[0]).toMatchObject({ composedUpTo: A });
      const published = resolvePush(settled, E, "published", undefined, T4);
      if (!published.ok) throw new Error(published.reason);
      expect(published.record.queue).toEqual([{ program: P1, upTo: B, enqueuedAt: T4 }]);
    });

    it("a head published while the return was taken is queued once the return publishes", () => {
      const taken = returnTaken();
      const during = enterLine(taken.record, { program: P1, upTo: B }, false, T4);
      expect(during.queue).toEqual([]);
      expect(during.reverts?.[0]?.upTo).toBe(B);
      const settled = settleReturn(during);
      const published = resolvePush(settled, E, "published", undefined, T4);
      if (!published.ok) throw new Error(published.reason);
      expect(published.record.queue).toEqual([{ program: P1, upTo: B, enqueuedAt: T4 }]);
      expect(published.record.landed).toEqual([{ program: P1, upTo: A, at: T4 }]);
      expect(doorEntryOf(published.record, P1)?.upTo).toBe(B);
    });
  });

  describe("enterLine", () => {
    it("moves only the request's upTo while the program has one, whatever its status", () => {
      const requested = ok(
        requestRevert(landedRecord(), { program: P1, by: "a", reason: "x", revertId: "r" }, T1),
      );
      const next = enterLine(requested, { program: P1, upTo: B }, true, T2);
      expect(next.queue).toEqual([]);
      expect(next.door).toBeUndefined();
      expect(next.reverts?.[0]?.upTo).toBe(B);
      expect(enterLine(next, { program: P1, upTo: B }, true, T3)).toBe(next);
    });
  });
  describe("seedLanded", () => {
    const pushed = (id: string, commit: string, extra: Record<string, unknown>) => ({
      compositionId: id,
      commit,
      parent: A,
      ranges: [],
      verification: makeLineVerification(f),
      composedAt: AT,
      pushed: { at: T1 },
      ...extra,
    });

    it("seeds a record that has none from its pushed compositions, and leaves a seeded one alone", () => {
      const record = makeLineRecord(f, {
        compositions: [
          pushed("c1", C, { ranges: [{ program: P1, upTo: A }] }),
          pushed("c2", D, { ranges: [{ program: P2, upTo: B }] }),
          pushed("c3", E, { ranges: [{ program: P1, upTo: B }], pushed: undefined }),
        ],
      });
      const seeded = seedLanded(record);
      expect(seeded.landed).toEqual([
        { program: P1, upTo: A, at: T1 },
        { program: P2, upTo: B, at: T1 },
      ]);
      expect(seedLanded(seeded)).toBe(seeded);
    });

    it("leaves out a reverted program and puts a returned one back", () => {
      const reverted = [
        pushed("c1", C, { ranges: [{ program: P1, upTo: B }] }),
        pushed("c2", D, { revert: revertEntry("old") }),
      ];
      expect(seedLanded(makeLineRecord(f, { compositions: reverted })).landed).toEqual([]);
      const returned = [
        ...reverted,
        pushed("c3", E, { revert: revertEntry("ret", { kind: "return" }) }),
      ];
      expect(seedLanded(makeLineRecord(f, { compositions: returned })).landed).toEqual([
        { program: P1, upTo: B, at: T1 },
      ]);
    });

    it("keeps a program revertible after its composition is trimmed", () => {
      const record = makeLineRecord(f, {
        compositions: [pushed("c1", C, { ranges: [{ program: P1, upTo: B }] })],
      });
      const trimmed = { ...seedLanded(record), compositions: [] };
      expect(
        ok(requestRevert(trimmed, { program: P1, by: "a", reason: "x", revertId: "r" }, T2))
          .reverts?.[0]?.upTo,
      ).toBe(B);
    });
  });
});
