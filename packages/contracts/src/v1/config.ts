/**
 * `nightshift.config.json` — a repository's project-wide defaults (P7, D-P7-03).
 *
 * A product runs many programs over its life, each in `{programsDirectory}/{id}/`
 * (`docs/programs/{id}/` unless the config names another directory).
 * What is true of every one of them is stated once, here, and a program's
 * contract **inherits what it does not state**: a contract that names its own
 * `verification` keeps it, one that does not gets the project's. Not a record
 * and never sent to the control plane: the contract that is ratified and run is
 * the merged one, so the control plane holds everything it needs (A-06).
 */
import { z } from "zod";
import { ProjectIdSchema } from "../ids.js";
import { DEFAULT_PROGRAMS_DIRECTORY, ProgramsDirectorySchema, RiskLevelSchema } from "./common.js";
import { ComputeChoiceSchema } from "./compute.js";
import { LineConfigSchema } from "./line-config.js";
import {
  CostPolicySchema,
  DelegationLimitsSchema,
  type ExaminationPolicy,
  ExaminationPolicySchema,
  ModelPolicySchema,
  SetupStepSchema,
  stricterExaminationPolicy,
  VerificationStepSchema,
} from "./program-contract.js";
import {
  combineNarrowings,
  type RoutingNarrowing,
  RoutingNarrowingSchema,
} from "./routing-policy.js";
import { SecretNameSchema } from "./secrets.js";

export const NIGHTSHIFT_CONFIG_FILE = "nightshift.config.json";

export const NightshiftConfigSchema = z.strictObject({
  schemaVersion: z.literal(1),
  projectId: ProjectIdSchema,
  /** The product vision `plan-program` reads first. Repository-relative. */
  visionPath: z.string().min(1).optional(),
  /**
   * Where this project's programs keep their documents, repository-relative:
   * `{programsDirectory}/{id}/`. Absent means `docs/programs`. Inherited by
   * every contract, so a finished run publishes where the project keeps them.
   */
  programsDirectory: ProgramsDirectorySchema.optional(),
  /** Other documents every plan should be written in the light of. */
  contextDocs: z.array(z.string().min(1)),
  /** What makes a checkout of this repository usable; see `SetupStepSchema`. */
  setup: z.array(SetupStepSchema).optional(),
  verification: z.array(VerificationStepSchema).min(1),
  modelPolicy: ModelPolicySchema,
  delegationLimits: DelegationLimitsSchema,
  costPolicy: CostPolicySchema,
  /**
   * Required of every contract and rarely a program's own to decide, so they
   * default here too. Beyond D-P7-03's list, and optional for that reason.
   */
  examinationPolicy: ExaminationPolicySchema.optional(),
  defaultRisk: RiskLevelSchema.optional(),
  /** P8 (D-P8-03): how this repository narrows its org's routing. Only ever less. */
  routing: RoutingNarrowingSchema.optional(),
  /**
   * P14 (D-P14-06): keep each program's planning conversation, a summary and
   * verbatim excerpts, in `{programsDirectory}/{id}/conversation.md`, committed and
   * uploaded at ratification. On unless this says `false`.
   */
  keepConversation: z.boolean().optional(),
  /**
   * P10 (D-P10-14): the machine a remote run of this repository gets. `tier` is
   * the customer's choice; `recommended` is what the probe said at `init`.
   */
  compute: ComputeChoiceSchema.optional(),
  /** The project line (Pipkin M1b): one development branch every program's landed work meets on. Absent means off. */
  line: LineConfigSchema.optional(),
  /**
   * A-62: the project's secrets every setup step, check and agent is given, by
   * name. Values are set with `nightshift secret set` and never live here.
   */
  secrets: z.array(SecretNameSchema).optional(),
});
export type NightshiftConfig = z.infer<typeof NightshiftConfigSchema>;

/** The contract fields a config can supply. */
export const INHERITED_CONTRACT_FIELDS = [
  "projectId",
  "setup",
  "compute",
  "line",
  "verification",
  "modelPolicy",
  "delegationLimits",
  "costPolicy",
  "examinationPolicy",
  "defaultRisk",
  "routing",
  "keepConversation",
  "programsDirectory",
  "secrets",
] as const;

/**
 * An authored contract with the project's defaults under it. What the contract
 * states always wins; what neither states is left absent for the contract's own
 * schema to refuse. Takes and returns `unknown` on purpose: the result has not
 * been validated, and only `ProgramContractSchema` says whether it is a contract.
 */
export const inheritFromConfig = (contract: unknown, config: NightshiftConfig): unknown => {
  if (contract === null || typeof contract !== "object" || Array.isArray(contract)) return contract;
  const stated = contract as Record<string, unknown>;
  const defaults: Record<string, unknown> = {};
  for (const field of INHERITED_CONTRACT_FIELDS) {
    if (stated[field] === undefined && config[field] !== undefined) defaults[field] = config[field];
  }
  const merged: Record<string, unknown> = { ...defaults, ...stated };
  // P8 (D-P8-03): for these two the contract does not simply win. Each can only
  // narrow what its org allows, so the repository's narrowing and the program's
  // both apply, and neither can undo the other's.
  if (stated.examinationPolicy !== undefined && config.examinationPolicy !== undefined) {
    const parsed = ExaminationPolicySchema.safeParse(stated.examinationPolicy);
    if (parsed.success) {
      merged.examinationPolicy = stricterExaminationPolicy(
        config.examinationPolicy,
        parsed.data as ExaminationPolicy,
      );
    }
  }
  if (stated.routing !== undefined && config.routing !== undefined) {
    const parsed = RoutingNarrowingSchema.safeParse(stated.routing);
    if (parsed.success) {
      merged.routing = combineNarrowings(config.routing, parsed.data as RoutingNarrowing);
    }
  }
  // D-02: a program of a project with a line is based on the line. A contract
  // that states its own baseBranch keeps it (`plan check` refuses one that
  // differs from the line's branch).
  const repository = stated.repository;
  if (
    config.line !== undefined &&
    repository !== null &&
    typeof repository === "object" &&
    !Array.isArray(repository) &&
    (repository as Record<string, unknown>).baseBranch === undefined
  ) {
    merged.repository = { ...repository, baseBranch: config.line.branch };
  }
  // The project's default entry reaches the program as `lineEntry` (the stated one
  // wins); the contract's own `line` never carries the choice.
  if (config.line !== undefined) {
    const { entry, ...line } = config.line;
    // A line the contract states itself is left as stated, for `plan check` to judge.
    if (stated.line === undefined) merged.line = line;
    if (entry !== undefined && stated.lineEntry === undefined) {
      merged.lineEntry = entry;
    }
  }
  return merged;
};

/** A program's authored contract, repository-relative: `{programsDirectory}/{id}/contract.json` (D-P7-03). */
export const programContractPath = (
  id: string,
  programsDirectory: string = DEFAULT_PROGRAMS_DIRECTORY,
): string => `${programsDirectory}/${id}/contract.json`;

/**
 * The contract a program's files state, exactly as `nightshift run {id}` reads
 * them: the authored contract over the project's defaults when the repository
 * has a config, the authored contract alone when it has none. Unvalidated, as
 * {@link inheritFromConfig} is. Shared by the CLI and the engine, which reads a
 * repair's landing at the program head (P15, D-P15-04).
 */
export const mergeProgramFiles = (
  authored: unknown,
  config: NightshiftConfig | undefined,
): unknown => (config === undefined ? authored : inheritFromConfig(authored, config));
