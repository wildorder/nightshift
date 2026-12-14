/**
 * Ratifying a plan for a server-side start (the CLI's `ratifyVersionOf`, moved
 * behind the API).
 *
 * `prepareStartRatification` writes nothing and makes every deterministic
 * refusal a ratification would, so a caller can create anything outside the
 * plane (a GitHub ref) only after all of them passed. `commit()` then writes
 * what preparing decided on: the enriched version when the config added
 * something, and the ratification of exactly that version by its hash.
 */
import {
  type Decision,
  inheritFromConfig,
  type NightshiftConfig,
  PLAN_DOCUMENT_CONTENT_TYPE,
  type PlanDraftVersion,
  type Principal,
  type ProgramContract,
  ProgramContractSchema,
} from "@nightshift/contracts";
import {
  PlanDraftError,
  type ProgramScope,
  planHash,
  unconfirmedCorrections,
} from "@nightshift/core";
import { type ApiDeps, HttpError } from "../http.js";
import { requireProject } from "./common.js";
import {
  parseContract,
  ratifyDraftVersion,
  requireDraft,
  requireVersion,
  writePlanDraftVersion,
} from "./plan-drafts.js";
import { planStore, prepareRatification, readPlanDocument, sha256Hex } from "./ratification.js";

export interface StartRatificationOptions {
  /** The version the owner names; absent means the latest, which a scoped token may not have written. */
  readonly version?: number | undefined;
  /** The repository's `nightshift.config.json` under the contract, when it has one. */
  readonly config: NightshiftConfig | undefined;
  /** Decision ids of irreversible corrections the owner confirms. */
  readonly confirmIrreversible?: readonly string[] | undefined;
}

export interface PreparedStartRatification {
  /** What would be ratified: status ratified and its plan hash. */
  readonly contract: ProgramContract;
  readonly planHash: string;
  /** The draft version that is (or, once enriched, will be) ratified. */
  readonly version: number;
  /** The config adds something the stored version lacks, so `commit` writes a version first. */
  readonly enriched: boolean;
  /** The draft already stands ratified at `version` by this hash, last act included: the start changes no approval state. */
  readonly alreadyRatified: boolean;
  /** The confirmations of irreversible corrections to record on the run. */
  readonly confirmations: readonly Decision[];
  /** Writes the enriched version when needed, then ratifies it by its hash. */
  commit(): Promise<ProgramContract>;
}

const notLatest = (detail: string): PlanDraftError =>
  new PlanDraftError("not_latest_version", detail);

export const prepareStartRatification = async (
  deps: ApiDeps,
  principal: Principal,
  scope: ProgramScope,
  options: StartRatificationOptions,
): Promise<PreparedStartRatification> => {
  await requireProject(deps.stores, scope.projectId);
  const draft = await requireDraft(deps.stores, scope);
  if (draft.state === "declined") {
    throw new PlanDraftError("declined", "the draft was declined; ratifying changes nothing");
  }
  const latest = await requireVersion(deps.stores, scope, draft.latestVersion);

  let target: PlanDraftVersion = latest;
  if (options.version === undefined) {
    if (latest.author.kind === "scoped") {
      throw new HttpError(
        409,
        "scoped_version_unnamed",
        `version ${latest.version} of \`${scope.programId}\` was written by the token \`${latest.author.name}\` at ${latest.createdAt}, not by a person. Nothing was written and nothing was ratified. Read it, then approve exactly that version by naming version ${latest.version}.`,
      );
    }
  } else if (options.version !== latest.version) {
    target = await requireVersion(deps.stores, scope, options.version);
    if (target.planHash === undefined || target.planHash !== latest.planHash) {
      // As `ratifyDraftVersion` answers a hash that names an earlier version.
      throw notLatest(
        `version ${target.version} is not the latest (version ${latest.version}); its plan hash ${target.planHash ?? "(none)"} is not the latest version's`,
      );
    }
    // Same content as the latest: the latest it is, and what it holds is what is judged.
    target = latest;
  }

  const stored = parseContract((await readPlanDocument(deps, scope, target.contract.sha256)).text);
  if (!stored.ok) {
    throw new HttpError(
      422,
      "plan_not_ready",
      `the plan is not ready: ${stored.reasons.map((reason) => reason.message).join("; ")}`,
      stored.reasons,
    );
  }
  const plan = await readPlanDocument(deps, scope, target.plan.sha256);

  let merged = stored.contract;
  if (options.config !== undefined) {
    const inherited = ProgramContractSchema.safeParse(
      inheritFromConfig(stored.contract, options.config),
    );
    if (!inherited.success) {
      const reasons = inherited.error.issues.map((issue) => ({
        kind: "contract_invalid",
        message: `${issue.path.length === 0 ? "(contract)" : issue.path.join(".")}: ${issue.message}`,
      }));
      throw new HttpError(
        422,
        "plan_not_ready",
        `the plan is not ready: ${reasons.map((reason) => reason.message).join("; ")}`,
        reasons,
      );
    }
    merged = inherited.data;
  }
  const hash = planHash(merged, plan.text, sha256Hex).hash;
  const enriched = hash !== planHash(stored.contract, plan.text, sha256Hex).hash;

  // The checks of the ratification itself, on what would be ratified: the
  // plan's readiness (422 with its reasons), correctable corrections, the line
  // program. Nothing is written.
  const prepared = await prepareRatification(deps, {
    scope,
    contract: merged,
    planHash: hash,
    planSha256: target.plan.sha256,
    conversationSha256: target.conversation?.sha256,
  });

  const corrected: Decision[] = [];
  for (const entry of merged.corrects ?? []) {
    const found = await deps.stores.decisions.get(
      { projectId: merged.projectId, programId: entry.programId, runId: entry.runId },
      entry.decisionId,
    );
    if (found !== undefined) corrected.push(found);
  }
  const confirmations = unconfirmedCorrections(corrected, []);
  const confirmed = new Set(options.confirmIrreversible ?? []);
  const missing = confirmations.filter((decision) => !confirmed.has(decision.decisionId));
  if (missing.length > 0) {
    throw new HttpError(
      422,
      "irreversible_unconfirmed",
      `this correction reverses ${missing.map((decision) => `${decision.decisionId} (${decision.reversibility})`).join(", ")}, whose effects reach outside the repository; confirm ${missing.map((decision) => decision.decisionId).join(", ")} to let it run. Nothing was started.`,
    );
  }

  // The start changes no approval state only when the draft already stands
  // ratified at exactly the reported version and hash.
  const lastAct = draft.acts.at(-1);
  const reported = enriched ? latest.version + 1 : latest.version;
  const alreadyRatified =
    !enriched &&
    draft.state === "ratified" &&
    lastAct?.kind === "ratified" &&
    lastAct.version === reported &&
    lastAct.planHash === hash;
  const read = latest.version;

  const commit = async (): Promise<ProgramContract> => {
    // The race checks again: nothing newer than the version read, and no decline.
    const now = await requireDraft(deps.stores, scope);
    if (now.state === "declined") {
      throw new PlanDraftError("declined", "the draft was declined; ratifying changes nothing");
    }
    if (now.latestVersion !== read) {
      throw notLatest(
        `version ${read} is no longer the latest (version ${now.latestVersion}); nothing was ratified`,
      );
    }
    // Always through the draft's ratification: a retry of an approved version
    // is a no-op on the draft, and a ratified program record is left alone.
    if (enriched) {
      const bytes = new TextEncoder().encode(`${JSON.stringify(merged, null, 2)}\n`);
      const contractSha256 = sha256Hex(bytes);
      await planStore(deps).put(scope, contractSha256, bytes, PLAN_DOCUMENT_CONTENT_TYPE);
      try {
        const written = await writePlanDraftVersion(
          deps,
          scope,
          {
            contractSha256,
            planSha256: target.plan.sha256,
            ...(target.conversation === undefined
              ? {}
              : { conversationSha256: target.conversation.sha256 }),
            basedOn: read,
          },
          principal,
        );
        if (written.planHash !== hash) {
          throw new HttpError(
            500,
            "plan_hash_mismatch",
            `the enriched version hashes to ${written.planHash}, not ${hash}`,
          );
        }
      } catch (error) {
        if (error instanceof PlanDraftError && error.reason === "stale_base") {
          throw notLatest(`a newer version was written than version ${read}; nothing was ratified`);
        }
        throw error;
      }
    }
    const ratified = await ratifyDraftVersion(deps, scope, hash, principal);
    return ratified.body as ProgramContract;
  };

  return {
    contract: prepared.body,
    planHash: hash,
    version: reported,
    enriched,
    alreadyRatified,
    confirmations,
    commit,
  };
};
