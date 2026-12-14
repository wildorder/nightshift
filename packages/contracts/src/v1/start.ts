/**
 * Starting a program's run on the control plane alone (`program.start`).
 *
 * The plane carries out the owner's yes: it ratifies the version named, makes the
 * program branch at GitHub, establishes the base and the carried strands, and
 * dispatches under the same admission as any other start. A start is a person's
 * act, as ratifying is.
 */
import { z } from "zod";
import { RunIdSchema } from "../ids.js";
import { CommitShaSchema } from "./common.js";
import { ComputeTierSchema } from "./compute.js";
import { DispatchSchema } from "./dispatch.js";
import { PlanHashSchema } from "./plan.js";
import { CarriedStrandSchema } from "./run.js";

/** `POST …/programs/{programId}/starts`. */
export const StartProgramRequestSchema = z.strictObject({
  /** The plan draft version to start; absent means the latest. */
  version: z.number().int().positive().optional(),
  /** Irreversible decisions the owner confirms, by decision id. */
  confirmIrreversible: z.array(z.string().min(1)).optional(),
  tier: ComputeTierSchema.optional(),
  /** The head the caller expects the program branch to be at; a different head refuses the start. */
  expectedHead: CommitShaSchema.optional(),
  idempotencyKey: z.string().min(1).optional(),
});
export type StartProgramRequest = z.infer<typeof StartProgramRequestSchema>;

export const StartProgramResponseSchema = z.strictObject({
  runId: RunIdSchema,
  version: z.number().int().positive(),
  planHash: PlanHashSchema,
  /** Whether this start ratified the version (false when it was already ratified). */
  ratified: z.boolean(),
  branch: z.strictObject({
    name: z.string().min(1),
    head: CommitShaSchema,
    /** Whether this start made the branch (false when it already existed). */
    created: z.boolean(),
  }),
  baseSha: CommitShaSchema,
  carriedStrands: z.array(CarriedStrandSchema),
  tier: ComputeTierSchema,
  /** The stored dispatch, as `dispatch.create` answers it. */
  dispatch: DispatchSchema,
});
export type StartProgramResponse = z.infer<typeof StartProgramResponseSchema>;
