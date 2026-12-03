/**
 * The project line's rules (Pipkin M1b): the queue of published ranges, the
 * batch an owner takes, what it composes or parks, and the one push in flight;
 * the project's self-started spend against its cap; and the machine's slot.
 *
 * Pure over `LineRecord` and `ProjectSelfStartedUsage`. The
 * stores apply them inside a compare-and-swap `update`, so each is a function
 * of the current record alone and is safe to call again on a lost race. A
 * refusal is a value, not a throw: the routes (J3) map each reason to a status.
 */
import type {
  CalendarMonth,
  CommitSha,
  Dispatch,
  DispatchStatus,
  LineAttemptBody,
  LineBatch,
  LineComposition,
  LineCompositionBody,
  LineDoorEntry,
  LineParkBody,
  LinePushBody,
  LinePushStatus,
  LineQueueEntry,
  LineRange,
  LineRecord,
  LineResolver,
  LineRevertAttemptBody,
  LineRevertEntry,
  LineRevertRequest,
  LineSettleBody,
  LineWaitingReason,
  ProgramContract,
  ProgramId,
  ProjectId,
  ProjectSelfStartedUsage,
  RunId,
} from "@nightshift/contracts";
import { MAX_LINE_COMPOSITIONS, MAX_LINE_PARKED } from "@nightshift/contracts";
import { composedEntryOf, parkedEntryOf, settlementDigest } from "../line/settlement.js";

/** What the plane's own starts may spend on one project's line per month, unless the config says. */
export const DEFAULT_LINE_MONTHLY_USD = 25;
/** The most an owner is given to compose one batch, in seconds. */
export const LINE_COMPOSITION_SECONDS = 3600;
/** How long the owner waits with an empty queue and nothing in flight before it stops, in seconds. */
export const LINE_IDLE_SECONDS = 600;
/** The most attempts the conflict resolver gets at one composition. */
export const LINE_RESOLVER_ATTEMPTS = 3;
/** The most queue entries one batch takes; the rest wait for the next. */
export const MAX_LINE_BATCH_ENTRIES = 25;

/**
 * Who holds a batch. The line principal is its generation alone; a line run is
 * its `runId` and generation together, because a replacement run may carry the
 * same generation number as the run it replaced.
 */
export interface LineOwner {
  readonly runId: RunId;
  readonly generation: number;
}

export type LineOwnerArg = number | LineOwner;

const generationOf = (owner: LineOwnerArg): number =>
  typeof owner === "number" ? owner : owner.generation;

/** Whether a run owner is the holder of `batch`. A generation-only owner is not judged here. */
const holdsBatch = (batch: LineBatch, owner: LineOwnerArg): boolean =>
  typeof owner === "number" ||
  (batch.runId === owner.runId && batch.generation === owner.generation);

const notHolder = (owner: LineOwnerArg, batch: LineBatch | undefined): LineRefusal | undefined =>
  batch === undefined || holdsBatch(batch, owner)
    ? undefined
    : {
        reason: "stale_generation",
        detail: `this call is not from the owner that holds batch ${batch.batchId}`,
      };

export type LineRefusal =
  /** The batch named is not the one the line holds: the owner is stale, or the batch was settled already. */
  | { readonly reason: "stale_batch"; readonly detail: string }
  /** The resolver reports more attempts than it is allowed. */
  | { readonly reason: "resolver_attempts"; readonly detail: string }
  /** A push is already pending for another head. */
  | { readonly reason: "push_pending"; readonly detail: string }
  /** The push named is not the one the line holds. */
  | { readonly reason: "no_such_push"; readonly detail: string }
  /** A held entry was not an entry of the settled batch. */
  | { readonly reason: "held_not_in_batch"; readonly detail: string }
  /** The range an attempt names is not held back by the line. */
  | { readonly reason: "not_held"; readonly detail: string }
  /** The write is from an owner generation the line has moved past. */
  | { readonly reason: "stale_generation"; readonly detail: string }
  /** P25, D-P25-05: there is no parked entry to send back. */
  | { readonly reason: "nothing_parked"; readonly detail: string }
  /** S-01: the program has no entry at the door, or not one in the state the decision needs. */
  | { readonly reason: "not_at_door"; readonly detail: string }
  /** S-02: the program has no work on the line to take off. */
  | { readonly reason: "nothing_on_line"; readonly detail: string }
  /** S-02: the program already has a revert or return request. */
  | { readonly reason: "revert_pending"; readonly detail: string }
  /** S-02: no request of that id is held by the line. */
  | { readonly reason: "no_such_revert"; readonly detail: string }
  /** S-02: a settlement of a revert batch does not carry that batch's revert, or another batch's carries one. */
  | { readonly reason: "revert_mismatch"; readonly detail: string };

export type LineChange =
  | { readonly ok: true; readonly record: LineRecord }
  | ({ readonly ok: false } & LineRefusal);

const refuse = (refusal: LineRefusal): LineChange => ({
  ok: false,
  ...refusal,
});

const sameRange = (
  a: Pick<LineRange, "program" | "upTo">,
  b: Pick<LineRange, "program" | "upTo">,
) => a.program === b.program && a.upTo === b.upTo;

/** The reason a line records while a protected or forbidden push holds it. */
const REFUSED: LineWaitingReason = "line_refused";

/**
 * Whether the line is held by a refused push: the publisher's last word on the
 * push was `protected` or `forbidden`, and the record says so in `waiting`.
 * The held composition's ranges stay out of the queue until the hold is released.
 */
export const lineHeldByRefusal = (record: LineRecord): boolean =>
  record.waiting?.reason === REFUSED &&
  (record.push?.status === "protected" || record.push?.status === "forbidden");

/**
 * Releases a refusal hold once: the held push goes back to pending so the
 * publisher tries it again. `waiting` stays until the push publishes, and a
 * second refusal holds again. A line not held is returned as it is.
 */
export const releaseRefusedPush = (record: LineRecord, at: string): LineRecord => {
  const push = record.push;
  if (push === undefined || !lineHeldByRefusal(record)) return record;
  const { detail: _detail, resolvedAt: _resolvedAt, ...rest } = push;
  return {
    ...record,
    push: { ...rest, status: "pending", requestedAt: at },
    updatedAt: at,
  };
};

/** Whether a range up to `upTo` of `program` is already in the batch or in a composition. */
const alreadyTaken = (record: LineRecord, program: ProgramId, upTo: CommitSha): boolean =>
  (record.batch?.entries ?? []).some((entry) => sameRange(entry, { program, upTo })) ||
  record.compositions.some(
    (composition) =>
      (composition.pushed !== undefined ||
        ((record.push?.status === "pending" || lineHeldByRefusal(record)) &&
          record.push?.head === composition.commit)) &&
      composition.ranges.some((range) => sameRange(range, { program, upTo })),
  );

/** The program's revert or return request, if it has one. */
export const revertOf = (record: LineRecord, program: ProgramId): LineRevertRequest | undefined =>
  (record.reverts ?? []).find((request) => request.program === program);

/** Replaces the requests; an empty list leaves the field out, as a record that never had one. */
const withReverts = (
  record: LineRecord,
  reverts: readonly LineRevertRequest[],
  at: string,
): LineRecord => {
  const { reverts: _previous, ...rest } = record;
  return { ...rest, ...(reverts.length === 0 ? {} : { reverts: [...reverts] }), updatedAt: at };
};

/** Replaces the request of `revertId` with `change(request)`, or drops it when `change` answers nothing. */
const changeRequest = (
  record: LineRecord,
  revertId: string,
  change: (request: LineRevertRequest) => LineRevertRequest | undefined,
  at: string,
): LineRecord => {
  const reverts = (record.reverts ?? []).flatMap((request) => {
    if (request.revertId !== revertId) return [request];
    const next = change(request);
    return next === undefined ? [] : [next];
  });
  return withReverts(record, reverts, at);
};

/** Records that the program's work is on the line up to `upTo`. */
const setLanded = (
  record: LineRecord,
  program: ProgramId,
  upTo: CommitSha,
  at: string,
): LineRecord => ({
  ...record,
  landed: [
    ...(record.landed ?? []).filter((entry) => entry.program !== program),
    { program, upTo, at },
  ],
});

/**
 * A record written before `landed` existed gets it once, from the pushed
 * compositions it still keeps, oldest first: a range or a return puts its
 * program on the line, a revert takes it off. Called before a composition can be
 * trimmed, so the fact that a program landed outlives its composition.
 */
export const seedLanded = (record: LineRecord): LineRecord => {
  if (record.landed !== undefined) return record;
  const landed = new Map<ProgramId, { program: ProgramId; upTo: CommitSha; at: string }>();
  const known = new Map<ProgramId, CommitSha>();
  for (const composition of record.compositions) {
    if (composition.pushed === undefined) continue;
    const at = composition.pushed.at;
    for (const range of composition.ranges) {
      landed.set(range.program, { program: range.program, upTo: range.upTo, at });
      known.set(range.program, range.upTo);
    }
    const revert = composition.revert;
    if (revert?.kind === "revert") landed.delete(revert.program);
    // A return that merged no newer head puts back the head the revert took off.
    const back = revert?.kind === "return" ? known.get(revert.program) : undefined;
    if (revert !== undefined && back !== undefined && !landed.has(revert.program)) {
      landed.set(revert.program, { program: revert.program, upTo: back, at });
    }
  }
  return { ...record, landed: [...landed.values()] };
};

const clearLanded = (record: LineRecord, program: ProgramId): LineRecord => {
  const { landed, ...rest } = record;
  const kept = (landed ?? []).filter((entry) => entry.program !== program);
  return kept.length === 0 && landed === undefined ? record : { ...rest, landed: kept };
};

/** The request a revert batch carries, as the record holds it now (its repairs charged since are seen). */
const freshBatch = (record: LineRecord, batch: LineBatch): LineBatch => {
  if (batch.revert === undefined) return batch;
  const current = (record.reverts ?? []).find(
    (request) => request.revertId === batch.revert?.revertId,
  );
  if (current === undefined) return batch;
  const revert: LineRevertRequest = { ...current, status: "taken" };
  return JSON.stringify(revert) === JSON.stringify(batch.revert) ? batch : { ...batch, revert };
};

/**
 * Queues a published range. The same program and head again is the same entry,
 * and a range already batched or composed is not queued a second time.
 */
export const appendQueueEntry = (
  record: LineRecord,
  entry: { readonly program: ProgramId; readonly upTo: CommitSha },
  at: string,
): LineRecord => {
  if (record.queue.some((queued) => sameRange(queued, entry))) return record;
  if (alreadyTaken(record, entry.program, entry.upTo)) return record;
  // A new landing is the one retry of a push the remote refused.
  return releaseRefusedPush(
    {
      ...record,
      queue: [...record.queue, { program: entry.program, upTo: entry.upTo, enqueuedAt: at }],
      updatedAt: at,
    },
    at,
  );
};

/** Whether the program holds at the line's door: it has a line and its contract says `hold`. */
export const programHolds = (contract: Pick<ProgramContract, "line" | "lineEntry">): boolean =>
  contract.line !== undefined && contract.lineEntry === "hold";

/** The program's entry at the door, if it has one. */
export const doorEntryOf = (record: LineRecord, program: ProgramId): LineDoorEntry | undefined =>
  (record.door ?? []).find((entry) => entry.program === program);

/** The entries at the door no one has decided yet. */
export const waitingAtDoor = (record: LineRecord): readonly LineDoorEntry[] =>
  (record.door ?? []).filter((entry) => entry.decision === undefined);

/** The entries at the door a person has turned away. */
export const discardedAtDoor = (record: LineRecord): readonly LineDoorEntry[] =>
  (record.door ?? []).filter((entry) => entry.decision?.kind === "discarded");

/** Replaces the program's entry at the door, or adds it. */
const withDoorEntry = (record: LineRecord, entry: LineDoorEntry, at: string): LineRecord => ({
  ...record,
  door: [...(record.door ?? []).filter((e) => e.program !== entry.program), entry],
  updatedAt: at,
});

/**
 * Puts a program at the door with an undecided entry. An undecided entry is
 * refreshed (its `since` kept, its `upTo` moved). With `why: "reverted"` any
 * earlier entry, decided or not, is replaced by a fresh one since `at`.
 */
export const putAtDoor = (
  record: LineRecord,
  range: { readonly program: ProgramId; readonly upTo: CommitSha },
  why: LineDoorEntry["why"],
  at: string,
): LineRecord => {
  const existing = doorEntryOf(record, range.program);
  const keep = existing !== undefined && existing.decision === undefined && why !== "reverted";
  return withDoorEntry(
    record,
    {
      program: range.program,
      upTo: range.upTo,
      since: keep ? existing.since : at,
      why: keep ? existing.why : why,
    },
    at,
  );
};

/**
 * The publisher's one decision for a published range. An accepted program is
 * queued and its entry refreshed; an undecided or discarded one only has its
 * `upTo` refreshed (a discarded entry stays discarded); a program with no
 * entry that holds goes to the door; any other is queued as it always was.
 */
export const enterLine = (
  record: LineRecord,
  range: { readonly program: ProgramId; readonly upTo: CommitSha },
  holds: boolean,
  at: string,
): LineRecord => {
  // A program under revert or return queues nothing; the request learns its newest head.
  const request = revertOf(record, range.program);
  if (request !== undefined) {
    return request.upTo === range.upTo
      ? record
      : changeRequest(record, request.revertId, (r) => ({ ...r, upTo: range.upTo }), at);
  }
  const entry = doorEntryOf(record, range.program);
  if (entry === undefined) {
    return holds ? putAtDoor(record, range, "held", at) : appendQueueEntry(record, range, at);
  }
  const refreshed = withDoorEntry(record, { ...entry, upTo: range.upTo }, at);
  return entry.decision?.kind === "accepted" ? appendQueueEntry(refreshed, range, at) : refreshed;
};

/** A person lets the program at the door onto the line; a discarded entry may be accepted. */
export const acceptAtDoor = (
  record: LineRecord,
  program: ProgramId,
  by: string,
  at: string,
  returnId?: string,
): LineChange => {
  const entry = doorEntryOf(record, program);
  if (entry === undefined || entry.decision?.kind === "accepted") {
    return refuse({
      reason: "not_at_door",
      detail:
        entry === undefined
          ? `program ${program} is not at the line's door`
          : `program ${program} is already accepted`,
    });
  }
  const undone =
    entry.why === "reverted" && entry.revert?.returned === undefined ? entry.revert : undefined;
  // A reverted program comes back as a return of the revert, not as a range.
  const queued =
    undone === undefined
      ? appendQueueEntry(record, { program, upTo: entry.upTo }, at)
      : revertOf(record, program) !== undefined
        ? record
        : withReverts(
            record,
            [
              ...(record.reverts ?? []),
              {
                revertId: returnId ?? `${undone.compositionId}-return`,
                program,
                kind: "return",
                by,
                requestedAt: at,
                upTo: entry.upTo,
                undo: { parent: undone.parent, commit: undone.commit },
                status: "queued",
              },
            ],
            at,
          );
  return {
    ok: true,
    record: withDoorEntry(queued, { ...entry, decision: { kind: "accepted", by, at } }, at),
  };
};

/** A person turns away a program waiting at the door; the queue is untouched. */
export const discardAtDoor = (
  record: LineRecord,
  program: ProgramId,
  by: string,
  reason: string,
  at: string,
): LineChange => {
  const entry = doorEntryOf(record, program);
  if (entry === undefined || entry.decision !== undefined) {
    return refuse({
      reason: "not_at_door",
      detail:
        entry === undefined
          ? `program ${program} is not at the line's door`
          : `program ${program} at the door is already decided`,
    });
  }
  return {
    ok: true,
    record: withDoorEntry(
      record,
      { ...entry, decision: { kind: "discarded", by, at, reason } },
      at,
    ),
  };
};

/** Whether a parked entry has been sent back to the queue. */
export const isRequeued = (record: LineRecord, parkedId: string): boolean =>
  (record.requeued ?? []).some((entry) => entry.parkedId === parkedId);

/**
 * Sends parked ranges back to the queue (P25, D-P25-05): every parked entry not
 * sent back before, or only those naming `program`. Each range is queued afresh,
 * with no repairs spent and no repair commit, unless it is already queued, held,
 * batched or composed. The parked entries are kept as recorded; `requeued` says
 * which were sent back, when, and by whom. Refused when there is nothing to send.
 */
export const requeueParked = (
  record: LineRecord,
  pick: { readonly program?: ProgramId | undefined },
  by: string,
  at: string,
): LineChange => {
  const open = record.parked.filter(
    (entry) =>
      !isRequeued(record, entry.compositionId) &&
      (pick.program === undefined ||
        entry.ranges.some((range) => range.program === pick.program) ||
        entry.revert?.program === pick.program),
  );
  const strandedReverts = (record.reverts ?? []).filter(
    (request) =>
      request.status === "parked" &&
      (pick.program === undefined || request.program === pick.program) &&
      !open.some((entry) => entry.revert?.revertId === request.revertId),
  );
  if (open.length === 0 && strandedReverts.length === 0) {
    return refuse({
      reason: "nothing_parked",
      detail:
        pick.program === undefined
          ? "the line has no parked range to send back"
          : `the line has no parked range of ${pick.program} to send back`,
    });
  }
  const queue = [...record.queue];
  for (const entry of [...open].sort((a, b) => a.parkedAt.localeCompare(b.parkedAt))) {
    for (const range of entry.ranges) {
      const waiting = [...queue, ...record.held].some((queued) => sameRange(queued, range));
      if (waiting || alreadyTaken(record, range.program, range.upTo)) continue;
      queue.push({ program: range.program, upTo: range.upTo, enqueuedAt: at });
    }
  }
  // A parked revert or return goes back to queued with a fresh budget.
  const revertIds = new Set([
    ...open.flatMap((entry) => (entry.revert ? [entry.revert.revertId] : [])),
    ...strandedReverts.map((request) => request.revertId),
  ]);
  const reverts = (record.reverts ?? []).map((request) => {
    if (!revertIds.has(request.revertId) || request.status !== "parked") return request;
    const { repairs: _repairs, lastWords: _words, parked: _parked, ...rest } = request;
    return { ...rest, status: "queued" as const };
  });
  return {
    ok: true,
    record: {
      ...(record.reverts === undefined ? record : withReverts(record, reverts, at)),
      queue,
      requeued: [
        ...(record.requeued ?? []),
        ...open.map((entry) => ({ parkedId: entry.compositionId, at, by })),
      ].slice(-MAX_LINE_PARKED),
      updatedAt: at,
    },
  };
};

/** Moves the held entries `pick` chooses to the front of the queue, repairs and enqueuedAt kept. */
const releaseHeld = (record: LineRecord, pick: (entry: LineQueueEntry) => boolean): LineRecord => {
  const released = record.held.filter(pick);
  if (released.length === 0) return record;
  const kept = record.held.filter((entry) => !pick(entry));
  const { heldBy: _heldBy, ...rest } = record;
  return {
    ...(kept.length === 0 ? rest : record),
    held: kept,
    queue: [
      ...released.filter((entry) => !record.queue.some((queued) => sameRange(queued, entry))),
      ...record.queue,
    ],
  };
};

/**
 * Moves the oldest `MAX_LINE_BATCH_ENTRIES` of the queue into one batch for the owner of `generation`. An empty
 * queue gives no batch. A batch already held is the owner's to finish, so it is
 * handed back instead (re-bound to `generation` when a newer owner asks), and
 * the queue waits behind it.
 */
export const takeBatch = (
  input: LineRecord,
  owner: LineOwnerArg,
  ids: { readonly batchId: string },
  at: string,
  release: readonly Pick<LineQueueEntry, "program" | "upTo">[] = [],
): { readonly record: LineRecord; readonly batch?: LineBatch } => {
  const generation = generationOf(owner);
  const record = absorbIntoReverts(input, at);
  // A newer owner has no reservations, so everything held returns; otherwise only what was named.
  const replaced =
    record.held.length > 0 &&
    ((record.heldBy !== undefined && generation > record.heldBy) ||
      (record.batch !== undefined && record.batch.generation !== generation));
  const released = replaced
    ? releaseHeld(record, () => true)
    : release.length === 0
      ? record
      : releaseHeld(record, (entry) => release.some((named) => sameRange(named, entry)));
  if (released !== record) {
    const next = takeBatch(released, owner, ids, at);
    return {
      record: next.record === released ? { ...released, updatedAt: at } : next.record,
      ...(next.batch === undefined ? {} : { batch: next.batch }),
    };
  }
  const ownedBy = typeof owner === "number" ? {} : { runId: owner.runId };
  if (record.batch !== undefined) {
    if (
      record.batch.generation === generation &&
      (typeof owner === "number" || holdsBatch(record.batch, owner))
    ) {
      const batch = freshBatch(record, record.batch);
      return batch === record.batch
        ? { record, batch }
        : { record: { ...record, batch, updatedAt: at }, batch };
    }
    // A newer owner takes back the batch the plane already fenced the old one out of.
    const { runId: _previous, ...held } = freshBatch(record, record.batch);
    const batch: LineBatch = { ...held, generation, ...ownedBy };
    return { record: { ...record, batch, updatedAt: at }, batch };
  }
  // A revert or return is a batch of its own, taken before the queue unless a repair of its program is held.
  const due = (record.reverts ?? []).find(
    (request) =>
      request.status === "queued" &&
      !record.held.some((entry) => entry.program === request.program),
  );
  if (due !== undefined) {
    const revert: LineRevertRequest = { ...due, status: "taken" };
    const batch: LineBatch = {
      batchId: ids.batchId,
      entries: [],
      revert,
      takenAt: at,
      generation,
      ...ownedBy,
    };
    return {
      record: {
        ...changeRequest(record, due.revertId, () => revert, at),
        batch,
      },
      batch,
    };
  }
  if (record.queue.length === 0) return { record };
  const batch: LineBatch = {
    batchId: ids.batchId,
    entries: record.queue.slice(0, MAX_LINE_BATCH_ENTRIES),
    takenAt: at,
    generation,
    ...ownedBy,
  };
  return {
    record: {
      ...record,
      queue: record.queue.slice(MAX_LINE_BATCH_ENTRIES),
      batch,
      updatedAt: at,
    },
  };
};

/**
 * Moves every queue entry of a program being reverted into its request: the
 * entry leaves the queue and its `upTo` becomes the request's when the entry was
 * enqueued at or after the request. However an entry got to the queue (a release
 * of held entries, a rejected push's requeue), a range of a program under revert
 * is never batched.
 */
const absorbIntoReverts = (record: LineRecord, at: string): LineRecord => {
  const reverting = new Set(
    (record.reverts ?? []).filter((r) => r.kind === "revert").map((r) => r.program),
  );
  if (!record.queue.some((entry) => reverting.has(entry.program))) return record;
  const absorbed = record.queue.filter((entry) => reverting.has(entry.program));
  const reverts = (record.reverts ?? []).map((request) => {
    if (request.kind !== "revert") return request;
    const newest = absorbed
      .filter((entry) => entry.program === request.program)
      .reduce<LineQueueEntry | undefined>(
        (best, entry) => (best === undefined || entry.enqueuedAt >= best.enqueuedAt ? entry : best),
        undefined,
      );
    return newest !== undefined && newest.enqueuedAt >= request.requestedAt
      ? { ...request, upTo: newest.upTo }
      : request;
  });
  return {
    ...withReverts(record, reverts, at),
    queue: record.queue.filter((entry) => !reverting.has(entry.program)),
  };
};

const staleBatch = (record: LineRecord, batchId: string): LineRefusal | undefined =>
  record.batch?.batchId === batchId
    ? undefined
    : {
        reason: "stale_batch",
        detail:
          record.batch === undefined
            ? `the line holds no batch; ${batchId} was settled or never taken`
            : `the line holds batch ${record.batch.batchId}, not ${batchId}`,
      };

/** A revert batch settles with its own revert, in its one composition or its one parked entry; no other batch carries one. */
const revertMismatch = (record: LineRecord, body: LineSettleBody): LineRefusal | undefined => {
  const taken = record.batch?.revert;
  const carried = [body.composition?.revert, ...body.parked.map((entry) => entry.revert)].filter(
    (revert): revert is LineRevertEntry => revert !== undefined,
  );
  if (taken === undefined) {
    return carried.length === 0
      ? undefined
      : {
          reason: "revert_mismatch",
          detail: `batch ${record.batch?.batchId ?? body.batchId} holds no revert, but the settlement carries one`,
        };
  }
  const own = body.composition !== undefined ? body.composition.revert : body.parked[0]?.revert;
  const count = body.composition !== undefined ? 1 : body.parked.length;
  return own?.revertId === taken.revertId && count === 1 && carried.length === 1
    ? undefined
    : {
        reason: "revert_mismatch",
        detail: `batch ${record.batch?.batchId ?? body.batchId} holds revert ${taken.revertId}, and its settlement must be one composition or one parked entry carrying it`,
      };
};

const resolverOver = (resolver: LineResolver | undefined): LineRefusal | undefined =>
  resolver !== undefined && resolver.attempts > LINE_RESOLVER_ATTEMPTS
    ? {
        reason: "resolver_attempts",
        detail: `the resolver reports ${resolver.attempts} attempts; at most ${LINE_RESOLVER_ATTEMPTS} are allowed`,
      }
    : undefined;

const newest = <T>(items: readonly T[], max: number): T[] =>
  items.length > max ? items.slice(items.length - max) : [...items];

const notInBatch = (
  record: LineRecord,
  held: readonly LineQueueEntry[],
): LineRefusal | undefined => {
  const missing = held.find(
    (entry) => !(record.batch?.entries ?? []).some((taken) => sameRange(taken, entry)),
  );
  return missing === undefined
    ? undefined
    : {
        reason: "held_not_in_batch",
        detail: `${missing.program} up to ${missing.upTo.slice(0, 12)} was not an entry of batch ${record.batch?.batchId ?? "(none)"}`,
      };
};

/** Records the owner's composition and settles its batch. */
export const composeBatch = (
  record: LineRecord,
  body: LineCompositionBody,
  compositionId: string,
  at: string,
): LineChange => {
  const refusal = staleBatch(record, body.batchId) ?? resolverOver(body.resolver);
  if (refusal !== undefined) return refuse(refusal);
  const { batch: _settled, ...rest } = seedLanded(record);
  return {
    ok: true,
    record: {
      ...rest,
      compositions: newest(
        [
          ...record.compositions,
          {
            compositionId,
            commit: body.commit,
            parent: body.parent,
            ranges: body.ranges,
            ...(body.revert === undefined ? {} : { revert: body.revert }),
            verification: body.verification,
            ...(body.resolver === undefined ? {} : { resolver: body.resolver }),
            ...(body.repair === undefined ? {} : { repair: body.repair }),
            composedAt: at,
          },
        ],
        MAX_LINE_COMPOSITIONS,
      ),
      updatedAt: at,
    },
  };
};

/** Records ranges the owner could not compose, with why, and settles its batch. */
export const parkBatch = (
  record: LineRecord,
  body: LineParkBody,
  compositionId: string,
  at: string,
): LineChange => {
  const refusal = staleBatch(record, body.batchId) ?? resolverOver(body.resolver);
  if (refusal !== undefined) return refuse(refusal);
  const { batch: _settled, ...rest } = record;
  return {
    ok: true,
    record: {
      ...rest,
      parked: newest(
        [
          ...record.parked,
          {
            compositionId,
            ranges: body.ranges,
            ...(body.revert === undefined ? {} : { revert: body.revert }),
            reason: body.reason,
            ...(body.commit === undefined ? {} : { commit: body.commit }),
            ...(body.verification === undefined ? {} : { verification: body.verification }),
            ...(body.resolver === undefined ? {} : { resolver: body.resolver }),
            ...(body.repair === undefined ? {} : { repair: body.repair }),
            parkedAt: at,
          },
        ],
        MAX_LINE_PARKED,
      ),
      updatedAt: at,
    },
  };
};

/** The ids a settlement records: the same batch always yields the same ones. */
export const settleIds = (
  body: Pick<LineSettleBody, "batchId" | "composition" | "parked">,
): { readonly compositionId?: string; readonly parkedIds: readonly string[] } => ({
  ...(body.composition === undefined ? {} : { compositionId: `${body.batchId}-c` }),
  parkedIds: body.parked.map((_, index) => `${body.batchId}-p${index}`),
});

/**
 * Settles a batch with a composition and/or parked entries in one change. The
 * refusals are `composeBatch`'s and `parkBatch`'s: a stale batch, and a
 * resolver over its attempts (on the composition or any parked entry).
 */
export const settleBatch = (
  record: LineRecord,
  body: LineSettleBody,
  ids: {
    readonly compositionId?: string;
    readonly parkedIds: readonly string[];
  },
  owner: LineOwnerArg,
  at: string,
): LineChange => {
  const generation = generationOf(owner);
  const pending = record.push?.status === "pending" ? record.push : undefined;
  const refusal =
    notHolder(owner, record.batch) ??
    staleBatch(record, body.batchId) ??
    (body.push !== undefined && pending !== undefined && pending.head !== body.push.head
      ? ({
          reason: "push_pending",
          detail: `a push to ${pending.head.slice(0, 12)} is still pending`,
        } as const)
      : undefined) ??
    revertMismatch(record, body) ??
    notInBatch(record, body.held ?? []) ??
    resolverOver(body.composition?.resolver) ??
    body.parked.map((entry) => resolverOver(entry.resolver)).find((r) => r !== undefined);
  if (refusal !== undefined) return refuse(refusal);
  const { batch: _settled, ...settledRecord } = seedLanded(record);
  const composition = body.composition;
  // A revert batch settles its request: composed (its push pending) or parked.
  const taken = record.batch?.revert;
  const rest =
    taken === undefined
      ? settledRecord
      : changeRequest(
          settledRecord,
          taken.revertId,
          (request) => {
            // The head the return composed: its range for the program, else the batch snapshot's.
            const returnedUpTo =
              composition?.ranges.filter((range) => range.program === request.program).at(-1)
                ?.upTo ?? taken.upTo;
            if (composition !== undefined) {
              return {
                ...request,
                status: "settled",
                compositionId: ids.compositionId ?? "",
                ...(request.kind === "return" && returnedUpTo !== undefined
                  ? { composedUpTo: returnedUpTo }
                  : {}),
              };
            }
            const entry = body.parked[0];
            return {
              ...request,
              status: "parked",
              parked: { reason: entry?.reason ?? "parked", at },
            };
          },
          at,
        );
  const heldNow = (body.held ?? []).reduce<LineQueueEntry[]>(
    (all, entry) => {
      const at = all.findIndex((have) => sameRange(have, entry));
      if (at < 0) return [...all, entry];
      if ((entry.repairs ?? 0) > (all[at]?.repairs ?? 0)) all[at] = entry;
      return all;
    },
    [...record.held],
  );
  return {
    ok: true,
    record: {
      ...rest,
      ...(body.held === undefined || body.held.length === 0
        ? {}
        : { held: heldNow, heldBy: generation }),
      compositions:
        composition === undefined
          ? record.compositions
          : newest(
              [...record.compositions, composedEntryOf(composition, ids.compositionId ?? "", at)],
              MAX_LINE_COMPOSITIONS,
            ),
      ...(body.push === undefined
        ? {}
        : {
            push:
              pending !== undefined
                ? pending
                : {
                    ...body.push,
                    generation,
                    status: "pending" as const,
                    requestedAt: at,
                  },
          }),
      parked:
        body.parked.length === 0
          ? record.parked
          : newest(
              [
                ...record.parked,
                ...body.parked.map((entry, index) =>
                  parkedEntryOf(entry, ids.parkedIds[index] ?? "", at),
                ),
              ],
              MAX_LINE_PARKED,
            ),
      lastSettled: {
        batchId: body.batchId,
        digest: settlementDigest(body),
        ...(typeof owner === "number" ? {} : { runId: owner.runId }),
        generation,
        at,
      },
      updatedAt: at,
    },
  };
};

/**
 * Records a repair attempt the owner has consumed on a held entry, with the words
 * of the repair that failed before it. Repairs never go down, so a repeated or
 * late write cannot give budget back. Refused when the generation that holds the
 * entries is not the caller's (a replacement has taken them) or the range is not held.
 */
export const recordAttempt = (
  record: LineRecord,
  body: Pick<LineAttemptBody, "program" | "upTo" | "repairs" | "lastWords">,
  owner: LineOwnerArg,
  at: string,
): LineChange => {
  const generation = generationOf(owner);
  if (record.heldBy !== undefined && record.heldBy !== generation) {
    return refuse({
      reason: "stale_generation",
      detail: `the held entries belong to generation ${record.heldBy}, not ${generation}`,
    });
  }
  const index = record.held.findIndex((entry) => sameRange(entry, body));
  const held = record.held[index];
  if (held === undefined) {
    return refuse({
      reason: "not_held",
      detail: `${body.program} up to ${body.upTo.slice(0, 12)} is not held by the line`,
    });
  }
  const { lastWords: _old, ...rest } = held;
  const next: LineQueueEntry = {
    ...rest,
    repairs: Math.max(held.repairs ?? 0, body.repairs),
    ...(body.lastWords === undefined ? {} : { lastWords: body.lastWords }),
  };
  return {
    ok: true,
    record: {
      ...record,
      held: record.held.map((entry, at2) => (at2 === index ? next : entry)),
      heldBy: generation,
      updatedAt: at,
    },
  };
};

/**
 * Records a repair attempt the owner has consumed on the revert or return it
 * holds, with the words of the repair that failed before it. Repairs never go
 * down. Refused for an owner that does not hold the batch, and for a request the
 * line does not have or that is not the one taken.
 */
export const recordRevertAttempt = (
  record: LineRecord,
  body: Pick<LineRevertAttemptBody, "revertId" | "repairs" | "lastWords">,
  owner: LineOwnerArg,
  at: string,
): LineChange => {
  const request = (record.reverts ?? []).find((r) => r.revertId === body.revertId);
  if (request === undefined) {
    return refuse({
      reason: "no_such_revert",
      detail: `the line has no revert request ${body.revertId}`,
    });
  }
  if (record.batch?.revert?.revertId !== body.revertId) {
    return refuse({
      reason: "not_held",
      detail: `revert request ${body.revertId} is not the one the line holds a batch for`,
    });
  }
  const stale = notHolder(owner, record.batch);
  if (stale !== undefined) return refuse(stale);
  const { lastWords: _old, ...rest } = request;
  const next: LineRevertRequest = {
    ...rest,
    repairs: Math.max(request.repairs ?? 0, body.repairs),
    ...(body.lastWords === undefined ? {} : { lastWords: body.lastWords }),
  };
  const changed = changeRequest(record, body.revertId, () => next, at);
  return { ok: true, record: { ...changed, batch: freshBatch(changed, record.batch) } };
};

/**
 * A person asks to take a program's work off the line. The program is on the
 * line when `landed` names it; or a kept pushed composition names it (in its
 * ranges, or as a return) with no newer kept revert of it. Nothing else proves
 * landing: a queued or published head does not.
 * Its queue entries are taken into the request, which is queued as a batch of
 * its own.
 */
export const requestRevert = (
  record: LineRecord,
  input: {
    readonly program: ProgramId;
    readonly by: string;
    readonly reason: string;
    readonly revertId: string;
  },
  at: string,
): LineChange => {
  const { program } = input;
  if (revertOf(record, program) !== undefined) {
    return refuse({
      reason: "revert_pending",
      detail: `program ${program} already has a revert or return in flight`,
    });
  }
  const landed = (record.landed ?? []).find((entry) => entry.program === program);
  // The newest kept pushed composition that says anything of the program.
  const keptSays = record.compositions
    .filter((composition) => composition.pushed !== undefined)
    .reduce<{ on: boolean; upTo?: CommitSha } | undefined>((says, composition) => {
      if (composition.revert?.program === program) {
        return {
          on: composition.revert.kind !== "revert",
          ...(says?.upTo === undefined ? {} : { upTo: says.upTo }),
        };
      }
      const range = composition.ranges.filter((r) => r.program === program).at(-1);
      return range === undefined ? says : { on: true, upTo: range.upTo };
    }, undefined);
  const on = landed !== undefined || keptSays?.on === true;
  if (!on) {
    return refuse({
      reason: "nothing_on_line",
      detail: `the line record shows no landed work of program ${program} to take off`,
    });
  }
  // The newest published head known: the queue and the work in flight, else what landed.
  const inFlight = [...record.queue, ...(record.batch?.entries ?? []), ...record.held].filter(
    (entry) => entry.program === program,
  );
  const newestQueued = inFlight.reduce<LineQueueEntry | undefined>(
    (best, entry) => (best === undefined || entry.enqueuedAt >= best.enqueuedAt ? entry : best),
    undefined,
  );
  const upTo = newestQueued?.upTo ?? landed?.upTo ?? keptSays?.upTo;
  if (upTo === undefined) {
    return refuse({
      reason: "nothing_on_line",
      detail: `program ${program} has no published head on the line to take off`,
    });
  }
  const request: LineRevertRequest = {
    revertId: input.revertId,
    program,
    kind: "revert",
    by: input.by,
    requestedAt: at,
    reason: input.reason,
    upTo,
    status: "queued",
  };
  return {
    ok: true,
    record: {
      ...withReverts(record, [...(record.reverts ?? []), request], at),
      queue: record.queue.filter((entry) => entry.program !== program),
    },
  };
};

/**
 * Asks the publisher to move the line. The same head again is the same request;
 * a second head while one is pending is refused, because the line moves one
 * compare-and-swap at a time. A request resolved already is replaced.
 */
export const requestPush = (
  record: LineRecord,
  request: LinePushBody,
  owner: LineOwnerArg,
  at: string,
): LineChange => {
  const generation = generationOf(owner);
  const stale = notHolder(owner, record.batch);
  if (stale !== undefined) return refuse(stale);
  const current = record.push;
  if (current?.status === "pending") {
    if (current.head === request.head) return { ok: true, record };
    return refuse({
      reason: "push_pending",
      detail: `a push to ${current.head.slice(0, 12)} is still pending`,
    });
  }
  return {
    ok: true,
    record: {
      ...record,
      push: { ...request, generation, status: "pending", requestedAt: at },
      updatedAt: at,
    },
  };
};

/** What the human reads when the remote refuses the line: the branch and how to let the App push. */
const refusalDetail = (branch: string, status: LinePushStatus, detail: string | undefined) =>
  `the push to ${branch} was refused (${status}); Nightshift holds the line and does not force it. ` +
  `Allow the Nightshift GitHub App to bypass the branch protection of ${branch}` +
  (detail === undefined ? "" : `. ${detail}`) +
  `; then run \`nightshift line requeue --all\` or \`nightshift land\` for the line program to try the push once more`;

/**
 * What a published composition does to the record besides marking it pushed.
 * Ranges land their programs; a revert takes its program off the line and puts
 * it at the door with the revert's durable facts and its newest head; a return
 * lands it again, and queues a head published while it was composed.
 */
const landOnPublish = (input: LineRecord, composition: LineComposition, at: string): LineRecord => {
  const record = seedLanded(input);
  const entry = composition.revert;
  if (entry === undefined) {
    return composition.ranges.reduce(
      (next, range) => setLanded(next, range.program, range.upTo, at),
      record,
    );
  }
  const request = (record.reverts ?? []).find((r) => r.revertId === entry.revertId);
  const without = changeRequest(record, entry.revertId, () => undefined, at);
  if (entry.kind === "revert") {
    const upTo =
      request?.upTo ??
      (record.landed ?? []).find((l) => l.program === entry.program)?.upTo ??
      doorEntryOf(record, entry.program)?.upTo ??
      entry.merges[0];
    if (upTo === undefined) return clearLanded(without, entry.program);
    const door = putAtDoor(
      clearLanded(without, entry.program),
      { program: entry.program, upTo },
      "reverted",
      at,
    );
    const fresh = doorEntryOf(door, entry.program);
    if (fresh === undefined) return door;
    return withDoorEntry(
      door,
      {
        ...fresh,
        revert: {
          compositionId: composition.compositionId,
          parent: composition.parent,
          commit: composition.commit,
          merges: entry.merges,
          by: entry.by,
          requestedAt: entry.requestedAt,
          reason: entry.reason ?? request?.reason ?? "reverted",
          ...(composition.repair === undefined ? {} : { repair: composition.repair }),
          ...(entry.touched === undefined ? {} : { touched: entry.touched }),
          at,
        },
      },
      at,
    );
  }
  // A return: the program is on the line again, up to the head it composed.
  const composedUpTo = request?.composedUpTo ?? request?.upTo;
  const door = doorEntryOf(without, entry.program);
  let next =
    composedUpTo === undefined ? without : setLanded(without, entry.program, composedUpTo, at);
  if (door?.revert !== undefined) {
    next = withDoorEntry(
      next,
      {
        ...door,
        ...(request?.upTo === undefined ? {} : { upTo: request.upTo }),
        revert: { ...door.revert, returned: at },
      },
      at,
    );
  }
  return request?.upTo !== undefined && request.upTo !== composedUpTo
    ? appendQueueEntry(next, { program: entry.program, upTo: request.upTo }, at)
    : next;
};

/**
 * The publisher's word on the push for `head`. `published` moves the line's
 * known head and marks the composition at that commit pushed; any other status
 * leaves the head where it was and keeps the detail.
 */
export const resolvePush = (
  record: LineRecord,
  head: CommitSha,
  status: Exclude<LinePushStatus, "pending">,
  detail: string | undefined,
  at: string,
): LineChange => {
  const push = record.push;
  if (push === undefined || push.head !== head) {
    return refuse({
      reason: "no_such_push",
      detail: `the line has no push to ${head.slice(0, 12)}`,
    });
  }
  const { detail: _previous, ...settled } = push;
  const refused = status === "protected" || status === "forbidden";
  // A refused push holds the line: its ranges stay with the composition, not the queue.
  const unpushed =
    status === "published" || refused
      ? undefined
      : record.compositions.find(
          (composition) => composition.commit === head && composition.pushed === undefined,
        );
  const requeued =
    unpushed === undefined
      ? record.queue
      : [
          ...unpushed.ranges
            .filter((range) => !record.queue.some((queued) => sameRange(queued, range)))
            .map((range) => ({
              program: range.program,
              upTo: range.upTo,
              enqueuedAt: unpushed.composedAt,
              ...(range.repairs === undefined ? {} : { repairs: range.repairs }),
              ...(range.covers === undefined ? {} : { covers: range.covers }),
              ...(range.repaired === undefined ? {} : { repaired: range.repaired }),
            })),
          ...record.queue,
        ];
  let next: LineRecord = { ...record, queue: requeued };
  const publishing =
    status === "published"
      ? record.compositions.find(
          (composition) => composition.commit === head && composition.pushed === undefined,
        )
      : undefined;
  if (publishing !== undefined) next = landOnPublish(next, publishing, at);
  // A rejected push puts the request back to queued, its repairs kept.
  if (unpushed?.revert !== undefined) {
    const lost = unpushed.revert.revertId;
    next = changeRequest(
      next,
      lost,
      (request) => {
        const { compositionId: _id, composedUpTo: _up, ...rest } = request;
        return { ...rest, status: "queued" };
      },
      at,
    );
  }
  const { waiting: previous, ...unwaiting } = next;
  // A refusal holds the line; any other outcome clears the refusal it was held by, so a requeue is never held.
  const waiting = refused
    ? {
        reason: REFUSED,
        detail: refusalDetail(record.branch, status, detail),
        since: previous?.reason === REFUSED ? previous.since : at,
      }
    : previous?.reason === REFUSED
      ? undefined
      : previous;
  return {
    ok: true,
    record: {
      ...unwaiting,
      ...(waiting === undefined ? {} : { waiting }),
      ...(status === "published" ? { head } : {}),
      push: {
        ...settled,
        status,
        resolvedAt: at,
        ...(detail === undefined ? {} : { detail }),
      },
      compositions:
        status === "published"
          ? record.compositions.map((composition) =>
              composition.commit === head && composition.pushed === undefined
                ? { ...composition, pushed: { at } }
                : composition,
            )
          : record.compositions,
      updatedAt: at,
    },
  };
};

/** Whether the line has anything left for an owner to do: a queue, a batch, or a push to resolve. */
export const lineHasWork = (record: LineRecord): boolean =>
  !lineHeldByRefusal(record) &&
  (record.queue.length > 0 ||
    record.held.length > 0 ||
    record.batch !== undefined ||
    (record.reverts ?? []).some((r) => r.status === "queued" || r.status === "taken") ||
    record.push?.status === "pending");

/**
 * Whether a run's publication owes the line a range it has not queued: the run
 * asked for it (`lineOwed`) and its published head is not the one last queued.
 */
export const lineQueueOwed = (dispatch: Pick<Dispatch, "publication">): boolean => {
  const { lineOwed, head, lineQueuedUpTo } = dispatch.publication;
  return lineOwed === true && head !== undefined && head !== lineQueuedUpTo;
};

/** Zero spend, for a project the plane has not yet started a line owner for this month. */
const freshUsage = (
  projectId: ProjectId,
  month: CalendarMonth,
  capUsd: number,
  at: string,
): ProjectSelfStartedUsage => ({
  schemaVersion: 1,
  projectId,
  month,
  meteredUsd: 0,
  capUsd,
  version: 1,
  updatedAt: at,
});

/**
 * Adds `deltaUsd` to the project's self-started spend for `month`. A row of
 * another month is not carried over: the month rolls and the spend starts at
 * zero. `reachedAt` is set the first time the spend reaches the cap.
 */
export const meterProjectUsage = (
  current: ProjectSelfStartedUsage | undefined,
  input: {
    readonly projectId: ProjectId;
    readonly month: CalendarMonth;
    readonly deltaUsd: number;
    readonly capUsd: number;
  },
  at: string,
): ProjectSelfStartedUsage => {
  const base =
    current !== undefined && current.month === input.month
      ? current
      : freshUsage(input.projectId, input.month, input.capUsd, at);
  const meteredUsd = base.meteredUsd + Math.max(0, input.deltaUsd);
  const { reachedAt, ...rest } = base;
  const reached = reachedAt ?? (meteredUsd >= input.capUsd ? at : undefined);
  return {
    ...rest,
    meteredUsd,
    capUsd: input.capUsd,
    ...(reached === undefined ? {} : { reachedAt: reached }),
    updatedAt: at,
  };
};

/**
 * The key of a line dispatch in a usage row's `charged`. The engine agent id is
 * fixed for the dispatch's life, so it survives lease replacements (which only
 * move the generation), and is fresh for each dispatch started after a settle.
 */
export const dispatchChargeKey = (branch: string, engineAgentId: string): string =>
  `${branch}#${engineAgentId}`;

/** The calendar month before `month`. */
export const previousMonthOf = (month: CalendarMonth): CalendarMonth => {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return (
    number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, "0")}`
  ) as CalendarMonth;
};

/**
 * What a dispatch has been charged in `month`'s row: its entry there, else the
 * `baselineUsd` (what the previous month's row held for it, or 0).
 */
const chargedOf = (
  current: ProjectSelfStartedUsage | undefined,
  month: CalendarMonth,
  key: string,
  baselineUsd: number,
): number =>
  (current !== undefined && current.month === month ? current.charged?.[key] : undefined) ??
  baselineUsd;

/** Whether a dispatch's cumulative spend is ahead of what `month`'s row has charged for it. */
export const dispatchChargeDue = (
  current: ProjectSelfStartedUsage | undefined,
  input: {
    readonly month: CalendarMonth;
    readonly key: string;
    readonly dispatchUsd: number;
    readonly baselineUsd: number;
  },
): boolean => input.dispatchUsd > chargedOf(current, input.month, input.key, input.baselineUsd);

/**
 * Charges a line dispatch's cumulative `dispatchUsd` to the project's row for
 * `month`: the difference from what the row already holds for `key` is added,
 * and the entry becomes the greater of the two. Idempotent: a repeat charges
 * nothing, and a beat after a failed write charges what that one missed. A new
 * month's row starts from `baselineUsd` (the previous month's entry), so a
 * dispatch across the boundary is charged only what it spent after it.
 */
export const chargeDispatchUsage = (
  current: ProjectSelfStartedUsage | undefined,
  input: {
    readonly projectId: ProjectId;
    readonly month: CalendarMonth;
    readonly capUsd: number;
    readonly key: string;
    readonly dispatchUsd: number;
    readonly baselineUsd: number;
  },
  at: string,
): ProjectSelfStartedUsage => {
  const charged = chargedOf(current, input.month, input.key, input.baselineUsd);
  const target = Math.max(charged, input.dispatchUsd);
  const metered = meterProjectUsage(
    current,
    {
      projectId: input.projectId,
      month: input.month,
      deltaUsd: target - charged,
      capUsd: input.capUsd,
    },
    at,
  );
  return {
    ...metered,
    charged: {
      ...(current !== undefined && current.month === input.month ? current.charged : {}),
      [input.key]: target,
    },
  };
};

/** Whether the project's self-started spend for `month` has reached `capUsd`. */
export const capReached = (
  usage: ProjectSelfStartedUsage | undefined,
  month: CalendarMonth,
  capUsd: number,
): boolean => usage !== undefined && usage.month === month && usage.meteredUsd >= capUsd;

const SLOT_STATUSES: readonly DispatchStatus[] = ["provisioning", "ready", "running", "stopping"];

/**
 * Whether a dispatch in `status` holds a compute slot against the org's
 * concurrency: a machine is being made, is up, or is being stopped. A
 * `requested` one has none yet, and a `stopped` or `failed` one has none left.
 */
export const occupiesComputeSlot = (status: DispatchStatus): boolean =>
  SLOT_STATUSES.includes(status);
