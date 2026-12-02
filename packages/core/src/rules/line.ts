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
  LineCompositionBody,
  LineDoorEntry,
  LineParkBody,
  LinePushBody,
  LinePushStatus,
  LineQueueEntry,
  LineRange,
  LineRecord,
  LineResolver,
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
  | { readonly reason: "not_at_door"; readonly detail: string };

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
  const queued = appendQueueEntry(record, { program, upTo: entry.upTo }, at);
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
      (pick.program === undefined || entry.ranges.some((range) => range.program === pick.program)),
  );
  if (open.length === 0) {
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
  return {
    ok: true,
    record: {
      ...record,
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
  record: LineRecord,
  owner: LineOwnerArg,
  ids: { readonly batchId: string },
  at: string,
  release: readonly Pick<LineQueueEntry, "program" | "upTo">[] = [],
): { readonly record: LineRecord; readonly batch?: LineBatch } => {
  const generation = generationOf(owner);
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
      return { record, batch: record.batch };
    }
    // A newer owner takes back the batch the plane already fenced the old one out of.
    const { runId: _previous, ...held } = record.batch;
    const batch: LineBatch = { ...held, generation, ...ownedBy };
    return { record: { ...record, batch, updatedAt: at }, batch };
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
  const { batch: _settled, ...rest } = record;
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
    notInBatch(record, body.held ?? []) ??
    resolverOver(body.composition?.resolver) ??
    body.parked.map((entry) => resolverOver(entry.resolver)).find((r) => r !== undefined);
  if (refusal !== undefined) return refuse(refusal);
  const { batch: _settled, ...rest } = record;
  const composition = body.composition;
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
  const { waiting: previous, ...unwaiting } = record;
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
      queue: requeued,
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
