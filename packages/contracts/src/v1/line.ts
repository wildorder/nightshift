/**
 * The project line (Pipkin M1b, "the project line in the plane").
 *
 * A project may keep one development line, a branch every program's landed
 * work meets on, composed and checked by a single line owner: a machine the
 * plane starts when work is queued, which exits when the line has caught up.
 * Everything here is project scoped, keyed by the line's branch; none of it is
 * run scoped, and nothing the line does can fail a run.
 *
 * - `LineRecord`: the queue of ranges runs published, the batch the owner took,
 *   the compositions it made, what it parked, and the one push in flight.
 * - `ProjectSelfStartedUsage`: what the plane's own starts cost this month, for
 *   the project's cap.
 *
 * The rules are `core`'s (`rules/line.ts`); this is only the records.
 */
import { z } from "zod";
import { JobContractIdSchema, ProgramIdSchema, RunIdSchema, VerificationIdSchema } from "../ids.js";
import { CommitShaSchema, IsoTimestampSchema, projectScoped } from "./common.js";
import { CalendarMonthSchema } from "./compute-usage.js";
import { DispatchStatusSchema } from "./dispatch.js";
import { EffectivePolicySchema } from "./org-config.js";
import {
  outcomeOfCommands,
  VerificationCommandResultSchema,
  VerificationOutcomeSchema,
} from "./verification.js";

export { type LineConfig, LineConfigSchema } from "./line-config.js";

/** A line's branch is a project's key into its line, so it is the whole of the line's identity beside the project. */
export const LineBranchSchema = z.string().min(1);

/** The most compositions and parked entries a line record keeps, the newest. */
export const MAX_LINE_COMPOSITIONS = 50;
export const MAX_LINE_PARKED = 50;
/** The most repairs one lineage of ranges may spend. */
export const MAX_LINE_REPAIRS = 3;
/** The most characters of a failed repair's words a held entry keeps. */
export const MAX_LINE_WORDS_CHARS = 2000;
/** The repairs a lineage has spent; absent means none. */
export const LineRepairsSchema = z.int().min(0).max(MAX_LINE_REPAIRS);

/** The most earlier heads a range or entry records as subsumed. */
export const MAX_LINE_COVERS = 50;
/**
 * The heads a range subsumes besides its `upTo`: published heads of the same
 * program that were queued together and are on the line once the range is.
 * Excludes `upTo`, has no duplicates, and keeps the newest `MAX_LINE_COVERS`.
 * Absent for a single-entry range and for records written before it existed.
 */
export const LineCoversSchema = z
  .array(CommitShaSchema)
  .max(MAX_LINE_COVERS)
  .refine((covers) => new Set(covers).size === covers.length, {
    message: "covers must not repeat a commit",
  });

/** One range of a program's landed work: `from` (exclusive, absent for its start) up to `upTo`. */
export const LineRangeSchema = z.strictObject({
  program: ProgramIdSchema,
  from: CommitShaSchema.optional(),
  upTo: CommitShaSchema,
  repairs: LineRepairsSchema.optional(),
  covers: LineCoversSchema.optional(),
  /** The commit of the repair that succeeded for this range, kept until its composition is published. */
  repaired: CommitShaSchema.optional(),
});
export type LineRange = z.infer<typeof LineRangeSchema>;

/** A published range waiting for the owner. */
export const LineQueueEntrySchema = z.strictObject({
  program: ProgramIdSchema,
  upTo: CommitShaSchema,
  enqueuedAt: IsoTimestampSchema,
  repairs: LineRepairsSchema.optional(),
  /** The earlier heads the range this entry was rebuilt from subsumed; see `LineRangeSchema`. */
  covers: LineCoversSchema.optional(),
  /** The successful repair commit for this range, composed first when the range returns. */
  repaired: CommitShaSchema.optional(),
  /** The words of the last repair of this range that failed, kept so a replacement owner can say them when the budget is spent. */
  lastWords: z.string().max(MAX_LINE_WORDS_CHARS).optional(),
});
export type LineQueueEntry = z.infer<typeof LineQueueEntrySchema>;

/** The whole queue taken by one owner generation. */
export const LineBatchSchema = z.strictObject({
  batchId: z.string().min(1),
  entries: z.array(LineQueueEntrySchema).min(1),
  takenAt: IsoTimestampSchema,
  generation: z.int().min(1),
  /** The run that holds the batch, when a line run owns it; with `generation` it is the owner. */
  runId: RunIdSchema.optional(),
});
export type LineBatch = z.infer<typeof LineBatchSchema>;

/**
 * A verification made on the line: embedded in the composition, never stored in
 * the run-scoped verification store, and never landing evidence for a run.
 */
export const LineVerificationSchema = z
  .strictObject({
    verificationId: VerificationIdSchema,
    phase: z.literal("line"),
    commitSha: CommitShaSchema,
    baseSha: CommitShaSchema,
    commands: z.array(VerificationCommandResultSchema).min(1),
    outcome: VerificationOutcomeSchema,
    startedAt: IsoTimestampSchema,
    endedAt: IsoTimestampSchema,
  })
  .refine((value) => value.outcome === outcomeOfCommands(value.commands), {
    message:
      "outcome must agree with the commands: failed when any step that ran exited non-zero, otherwise deferred when any step could not run, otherwise passed; a skipped step decides nothing",
    path: ["outcome"],
  });
export type LineVerification = z.infer<typeof LineVerificationSchema>;

/** The most resolver attempts a composition may record. */
export const MAX_LINE_RESOLVER_ATTEMPTS = 3;

export const LineResolverSchema = z.strictObject({
  decision: z.enum(["none", "resolved", "gave_up"]),
  attempts: z.int().min(0).max(MAX_LINE_RESOLVER_ATTEMPTS),
  detail: z.string().min(1).optional(),
});
export type LineResolver = z.infer<typeof LineResolverSchema>;

/** The repair job that ran for a range: the line's run and the job contract that did the repairing. */
export const LineRepairRefSchema = z.strictObject({
  runId: RunIdSchema,
  jobContractId: JobContractIdSchema,
});
export type LineRepairRef = z.infer<typeof LineRepairRefSchema>;

export const LineCompositionSchema = z.strictObject({
  compositionId: z.string().min(1),
  commit: CommitShaSchema,
  parent: CommitShaSchema,
  ranges: z.array(LineRangeSchema).min(1),
  verification: LineVerificationSchema,
  resolver: LineResolverSchema.optional(),
  repair: LineRepairRefSchema.optional(),
  composedAt: IsoTimestampSchema,
  /** Set once the publisher has moved the line to this composition's commit. */
  pushed: z.strictObject({ at: IsoTimestampSchema }).optional(),
});
export type LineComposition = z.infer<typeof LineCompositionSchema>;

export const LineParkedSchema = z.strictObject({
  compositionId: z.string().min(1),
  ranges: z.array(LineRangeSchema).min(1),
  reason: z.string().min(1),
  commit: CommitShaSchema.optional(),
  verification: LineVerificationSchema.optional(),
  resolver: LineResolverSchema.optional(),
  repair: LineRepairRefSchema.optional(),
  parkedAt: IsoTimestampSchema,
});
export type LineParked = z.infer<typeof LineParkedSchema>;

/** The sha256 hex digest of an entry's canonical JSON, as the line records it. */
export const LineDigestSchema = z.string().regex(/^[0-9a-f]{64}$/);

/** `line.composed`: the settled composition as recorded, with its id and content digest. */
export const LineComposedPayloadSchema = LineCompositionSchema.extend({
  id: z.string().min(1),
  digest: LineDigestSchema,
});
export type LineComposedPayload = z.infer<typeof LineComposedPayloadSchema>;

/** `line.parked`: one parked entry as recorded, with its id and content digest. */
export const LineParkedPayloadSchema = LineParkedSchema.extend({
  id: z.string().min(1),
  digest: LineDigestSchema,
});
export type LineParkedPayload = z.infer<typeof LineParkedPayloadSchema>;

/** `line.entry_chunk`: one ordered piece of an entry's JSON text; the pieces joined hash to `digest`. */
export const LineEntryChunkPayloadSchema = z.strictObject({
  kind: z.enum(["composed", "parked"]),
  id: z.string().min(1),
  digest: LineDigestSchema,
  part: z.int().min(0),
  parts: z.int().min(1),
  text: z.string(),
});
export type LineEntryChunkPayload = z.infer<typeof LineEntryChunkPayloadSchema>;

/** The most entries one `line.settled` event names. */
export const MAX_LINE_SETTLED_ENTRIES_PER_EVENT = 20;

/** `line.settled`: the commit marker; `digest` is the whole settlement's. */
export const LineSettledPayloadSchema = z.strictObject({
  batchId: z.string().min(1),
  generation: z.int().min(1),
  digest: LineDigestSchema,
  part: z.int().min(0),
  parts: z.int().min(1),
  entries: z
    .array(
      z.strictObject({
        type: z.enum(["line.composed", "line.parked"]),
        id: z.string().min(1),
        digest: LineDigestSchema,
      }),
    )
    .max(MAX_LINE_SETTLED_ENTRIES_PER_EVENT),
});
export type LineSettledPayload = z.infer<typeof LineSettledPayloadSchema>;

/** What the resolver's fix was made of: the program's range, or the line's own main. */
export const LineUnitSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("main"), commit: CommitShaSchema }),
  z.strictObject({ kind: z.literal("range"), range: LineRangeSchema }),
]);
export type LineUnit = z.infer<typeof LineUnitSchema>;

export const LinePushStatusSchema = z.enum([
  "pending",
  "published",
  "conflict",
  "protected",
  "forbidden",
  "error",
]);
export type LinePushStatus = z.infer<typeof LinePushStatusSchema>;

/** One request to move the line: to `head`, from `expectedPredecessor`, the commits durable in a bundle first. */
export const LinePushSchema = z.strictObject({
  head: CommitShaSchema,
  expectedPredecessor: CommitShaSchema,
  bundleKey: z.string().min(1),
  generation: z.int().min(1),
  status: LinePushStatusSchema,
  requestedAt: IsoTimestampSchema,
  resolvedAt: IsoTimestampSchema.optional(),
  detail: z.string().min(1).optional(),
});
export type LinePush = z.infer<typeof LinePushSchema>;

export const LineWaitingReasonSchema = z.enum([
  /** The target branch has commits the line lacks; the promotion pull request waits for the team. */
  "promotion_diverged",
  /** The App may not open or update pull requests on the repository. */
  "promotion_forbidden",
  "monthly_cap",
  "org_month_ceiling",
  "org_concurrency",
  /** A single run would break the org's per-run ceiling: its tier, its wall clock or its cost. */
  "org_run_ceiling",
  "not_configured",
  /** The remote refused the line's push (protected or forbidden); held until a landing, a start or a person's retry tries it once. */
  "line_refused",
]);
export type LineWaitingReason = z.infer<typeof LineWaitingReasonSchema>;

export const LineWaitingSchema = z.strictObject({
  reason: LineWaitingReasonSchema,
  detail: z.string().min(1),
  since: IsoTimestampSchema,
});
export type LineWaiting = z.infer<typeof LineWaitingSchema>;

/**
 * A parked entry a person sent back to the queue (P25, D-P25-05): the entry's
 * id, when and by whom. The parked entry itself is kept as it was recorded.
 */
export const LineRequeuedSchema = z.strictObject({
  parkedId: z.string().min(1),
  at: IsoTimestampSchema,
  by: z.string().min(1),
});
export type LineRequeued = z.infer<typeof LineRequeuedSchema>;

/** The most diverged commits a promotion records. */
export const MAX_PROMOTION_DIVERGED_COMMITS = 20;

/** The promotion pull request from the line to the branch it promotes to, as last known. */
export const LinePromotionSchema = z.strictObject({
  to: z.string().min(1),
  number: z.int().optional(),
  url: z.string().min(1).optional(),
  state: z.enum(["open", "closed", "merged"]).optional(),
  /** The line head the PR body last described. */
  head: CommitShaSchema.optional(),
  /** The line head the closed PR described when a person closed it. */
  closedAtHead: CommitShaSchema.optional(),
  /** The target head last seen. */
  targetHead: CommitShaSchema.optional(),
  aheadBy: z.int().min(0).optional(),
  behindBy: z.int().min(0).optional(),
  diverged: z
    .strictObject({
      commits: z
        .array(z.strictObject({ sha: CommitShaSchema, subject: z.string() }))
        .max(MAX_PROMOTION_DIVERGED_COMMITS),
      count: z.int().min(0),
      since: IsoTimestampSchema,
    })
    .optional(),
  blocked: z
    .strictObject({
      reason: z.enum(["pull_requests_permission", "error"]),
      detail: z.string(),
      since: IsoTimestampSchema,
      /** When it was last tried. */
      at: IsoTimestampSchema,
      head: CommitShaSchema.optional(),
      targetHead: CommitShaSchema.optional(),
    })
    .optional(),
  updatedAt: IsoTimestampSchema,
});
export type LinePromotion = z.infer<typeof LinePromotionSchema>;

/**
 * A program at the line's door (S-01): its newest published head and since
 * when it has waited, and the decision taken, if any.
 */
export const LineDoorEntrySchema = z
  .strictObject({
    program: ProgramIdSchema,
    /** The newest commit the program has published. */
    upTo: CommitShaSchema,
    since: IsoTimestampSchema,
    why: z.enum(["held", "reverted"]),
    decision: z
      .strictObject({
        kind: z.enum(["accepted", "discarded"]),
        by: z.string().min(1),
        at: IsoTimestampSchema,
        reason: z.string().min(1).max(MAX_LINE_WORDS_CHARS).optional(),
      })
      .optional(),
  })
  .refine((entry) => entry.decision?.kind !== "discarded" || entry.decision.reason !== undefined, {
    path: ["decision", "reason"],
    error: "a discarded decision needs a reason",
  });
export type LineDoorEntry = z.infer<typeof LineDoorEntrySchema>;

const LineRecordShape = z.strictObject({
  ...projectScoped,
  branch: LineBranchSchema,
  repositoryUrl: z.string().min(1),
  /** Compare-and-swap version: every write bumps it. */
  version: z.int().min(1),
  /** The line's head at GitHub, as last known. */
  head: CommitShaSchema.optional(),
  queue: z.array(LineQueueEntrySchema),
  /** Entries the composer holds back behind a repair; never handed out until released. */
  held: z.array(LineQueueEntrySchema).default([]),
  /** The owner generation that last held entries back; a newer generation takes them all back. */
  heldBy: z.int().min(1).optional(),
  batch: LineBatchSchema.optional(),
  /** Newest `MAX_LINE_COMPOSITIONS` kept. */
  compositions: z.array(LineCompositionSchema),
  /** Newest `MAX_LINE_PARKED` kept. */
  parked: z.array(LineParkedSchema),
  /** The parked entries sent back to the queue, newest `MAX_LINE_PARKED` kept (P25, D-P25-05). */
  requeued: z.array(LineRequeuedSchema).optional(),
  /**
   * The line's door: one entry per program, the programs waiting for a
   * decision, each with its newest published head and since when, and the
   * decisions taken. Deliberately apart from `queue` (the composer takes the
   * whole queue as a batch) and `held` (the composer's repair holds).
   */
  door: z.array(LineDoorEntrySchema).optional(),
  push: LinePushSchema.optional(),
  waiting: LineWaitingSchema.optional(),
  /** The promotion pull request, when the line names a branch it promotes to. */
  promotion: LinePromotionSchema.optional(),
  /**
   * The settlement that last committed: its batch, the digest of the whole
   * settle body, who made it and when. A settle that arrives again for this
   * batch with the same digest has already committed, so it is recovered (its
   * events and marker re-appended) rather than refused as stale.
   */
  lastSettled: z
    .strictObject({
      batchId: z.string().min(1),
      digest: LineDigestSchema,
      runId: RunIdSchema.optional(),
      generation: z.int().min(1),
      at: IsoTimestampSchema,
    })
    .optional(),
  updatedAt: IsoTimestampSchema,
});

/**
 * A stored record may still carry `decisions` or `agents` from before the line
 * became a run of the line program; they are dropped on read.
 */
export const LineRecordSchema = z.preprocess((value) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  const { decisions: _decisions, agents: _agents, ...rest } = value as Record<string, unknown>;
  return rest;
}, LineRecordShape);
export type LineRecord = z.infer<typeof LineRecordShape>;

/** What the plane's own starts have metered this month for one project, against its cap. */
export const ProjectSelfStartedUsageSchema = z.strictObject({
  ...projectScoped,
  month: CalendarMonthSchema,
  meteredUsd: z.number().min(0),
  capUsd: z.number().min(0),
  /** When the metered spend first reached the cap this month. */
  reachedAt: IsoTimestampSchema.optional(),
  /**
   * What each line dispatch has already been charged to this row, keyed
   * `<branch>#<generation>`: the dispatch's cumulative metered dollars. A charge
   * is the dispatch's spend less this, so a failed or repeated write is repaired
   * or ignored rather than lost or doubled. Rows from before it have none.
   */
  charged: z.record(z.string(), z.number().min(0)).optional(),
  version: z.int().min(1),
  updatedAt: IsoTimestampSchema,
});
export type ProjectSelfStartedUsage = z.infer<typeof ProjectSelfStartedUsageSchema>;

/** `POST …/line/batch?branch=`. */
export const TakeLineBatchBodySchema = z.strictObject({
  generation: z.int().min(1),
  /** Held entries to return to the queue front before taking. */
  release: z.array(z.strictObject({ program: ProgramIdSchema, upTo: CommitShaSchema })).optional(),
});
export type TakeLineBatchBody = z.infer<typeof TakeLineBatchBodySchema>;

export const TakeLineBatchResponseSchema = z.strictObject({
  batch: LineBatchSchema.optional(),
});
export type TakeLineBatchResponse = z.infer<typeof TakeLineBatchResponseSchema>;

/** `POST …/line/compositions?branch=`. */
export const LineCompositionBodySchema = z.strictObject({
  batchId: z.string().min(1),
  commit: CommitShaSchema,
  parent: CommitShaSchema,
  ranges: z.array(LineRangeSchema).min(1),
  verification: LineVerificationSchema,
  resolver: LineResolverSchema.optional(),
  repair: LineRepairRefSchema.optional(),
});
export type LineCompositionBody = z.infer<typeof LineCompositionBodySchema>;

/** `POST …/line/parked?branch=`. */
export const LineParkBodySchema = z.strictObject({
  batchId: z.string().min(1),
  ranges: z.array(LineRangeSchema).min(1),
  reason: z.string().min(1),
  commit: CommitShaSchema.optional(),
  verification: LineVerificationSchema.optional(),
  resolver: LineResolverSchema.optional(),
  repair: LineRepairRefSchema.optional(),
});
export type LineParkBody = z.infer<typeof LineParkBodySchema>;

/**
 * `POST …/line/attempt?branch=`: a repair attempt the owner has consumed (and the
 * words of the one that failed before it), written to the held entry of the range
 * before the paid repair is launched, so a replacement owner cannot spend it again.
 */
export const LineAttemptBodySchema = z.strictObject({
  generation: z.int().min(1),
  program: ProgramIdSchema,
  upTo: CommitShaSchema,
  repairs: z.int().min(1).max(MAX_LINE_REPAIRS),
  lastWords: z.string().max(MAX_LINE_WORDS_CHARS).optional(),
});
export type LineAttemptBody = z.infer<typeof LineAttemptBodySchema>;

/**
 * `POST …/line/settle?branch=`: one batch settled with what the composition
 * engine produced, a composition and/or parked entries. Neither is allowed: a
 * batch whose ranges were all on the line already.
 */
/** `POST …/line/push?branch=`. */
export const LinePushBodySchema = LinePushSchema.pick({
  head: true,
  expectedPredecessor: true,
  bundleKey: true,
});
export type LinePushBody = z.infer<typeof LinePushBodySchema>;

export const LineSettleBodySchema = z
  .strictObject({
    batchId: z.string().min(1),
    composition: LineCompositionBodySchema.omit({ batchId: true }).optional(),
    /** The publication of the composition, recorded with it so a dead owner cannot lose it. */
    push: LinePushBodySchema.optional(),
    parked: z.array(LineParkBodySchema.omit({ batchId: true })),
    /** Entries of the settled batch the composer holds behind a repair. */
    held: z.array(LineQueueEntrySchema).optional(),
  })
  .superRefine((body, ctx) => {
    const { composition, push } = body;
    if (composition === undefined) {
      if (push !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["push"],
          message: "a push needs a composition to publish",
        });
      }
      return;
    }
    if (push === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["push"],
        message: "a composition must be settled with its push",
      });
      return;
    }
    if (push.head !== composition.commit) {
      ctx.addIssue({
        code: "custom",
        path: ["push", "head"],
        message: "push.head must equal composition.commit",
      });
    }
    if (push.expectedPredecessor !== composition.parent) {
      ctx.addIssue({
        code: "custom",
        path: ["push", "expectedPredecessor"],
        message: "push.expectedPredecessor must equal composition.parent",
      });
    }
  });
export type LineSettleBody = z.infer<typeof LineSettleBodySchema>;

/**
 * `POST …/line/requeue?branch=` (P25, D-P25-05): a person sends parked ranges
 * back to the queue, every one, or one program's.
 */
export const LineRequeueBodySchema = z.strictObject({
  program: ProgramIdSchema.optional(),
});
export type LineRequeueBody = z.infer<typeof LineRequeueBodySchema>;

export const LineRequeueResponseSchema = z.strictObject({
  /** The ranges queued again, in the order they were parked. */
  requeued: z.array(z.strictObject({ program: ProgramIdSchema, upTo: CommitShaSchema })),
  /** What starting the line's run answered: `started`, `live` (one is running), or `waiting` with why. */
  run: z.string().min(1),
  /** Whether a refused push the line was held by went back to pending to be tried once more. */
  released: z.boolean().optional(),
});
export type LineRequeueResponse = z.infer<typeof LineRequeueResponseSchema>;

/** `POST …/line/accept?branch=`: a person lets a program at the door onto the line. */
export const LineAcceptBodySchema = z.strictObject({
  program: ProgramIdSchema,
});
export type LineAcceptBody = z.infer<typeof LineAcceptBodySchema>;

export const LineAcceptResponseSchema = z.strictObject({
  program: ProgramIdSchema,
  queued: z.strictObject({ program: ProgramIdSchema, upTo: CommitShaSchema }),
  /** What starting the line's run answered: `started`, `live`, or `waiting` with why. */
  run: z.string().min(1),
});
export type LineAcceptResponse = z.infer<typeof LineAcceptResponseSchema>;

/** `POST …/line/discard?branch=`: a person turns a program at the door away, with a reason. */
export const LineDiscardBodySchema = z.strictObject({
  program: ProgramIdSchema,
  reason: z.string().min(1).max(MAX_LINE_WORDS_CHARS),
});
export type LineDiscardBody = z.infer<typeof LineDiscardBodySchema>;

export const LineDiscardResponseSchema = z.strictObject({
  program: ProgramIdSchema,
  upTo: CommitShaSchema,
  discarded: z.strictObject({
    by: z.string().min(1),
    at: IsoTimestampSchema,
    reason: z.string().min(1).max(MAX_LINE_WORDS_CHARS),
  }),
});
export type LineDiscardResponse = z.infer<typeof LineDiscardResponseSchema>;

/** `POST …/line/bundle-upload-url?branch=`. */
export const LineBundleUploadUrlBodySchema = z.strictObject({
  generation: z.int().min(1),
  id: z.string().min(1),
});
export type LineBundleUploadUrlBody = z.infer<typeof LineBundleUploadUrlBodySchema>;

/** `GET …/line?branch=`. */
export const LineViewSchema = z.strictObject({
  record: LineRecordSchema,
  /** The line's program, whose runs are the line's owner sessions. */
  programId: ProgramIdSchema,
  /** The line program's latest run, with its dispatch's status, generation and metered spend; absent while the line has had none. */
  runId: RunIdSchema.optional(),
  dispatchStatus: DispatchStatusSchema.optional(),
  generation: z.int().min(1).optional(),
  meteredUsd: z.number().min(0).optional(),
  usage: ProjectSelfStartedUsageSchema.optional(),
  /** The policy the line's agents route under; absent while the org has no config. */
  policy: EffectivePolicySchema.optional(),
  /** The programs that feed this line, with their branches. */
  programs: z.array(z.strictObject({ program: ProgramIdSchema, branch: z.string().min(1) })),
});
export type LineView = z.infer<typeof LineViewSchema>;
