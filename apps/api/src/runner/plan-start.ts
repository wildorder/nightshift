/**
 * Starting a run of a planned program on the control plane alone
 * (`program.start`): the plane carries out the owner's yes.
 *
 * Every check runs first and writes nothing: the project and GitHub, the
 * ratification's own refusals, the effective policy, the secrets, the tier, the
 * program branch's head, the carried strands, a live run, and the dispatch
 * admission. Only then does anything exist: the program branch (create-only),
 * the ratification, the run with its node, checkpoint, decisions and events,
 * and the dispatch through `admitDispatch`, which is the one admission any
 * dispatch meets. What can still go wrong after the first write is a race, and
 * each is named and leaves consistent state.
 */
import {
  type Checkpoint,
  type CommitSha,
  type ComputeTier,
  type Decision,
  defaultOrgConfig,
  type EffectivePolicy,
  EventSchema,
  type ExecutionNode,
  type NightshiftConfig,
  NightshiftConfigSchema,
  type Principal,
  type ProgramContract,
  type Project,
  type Run,
  type StartProgramRequest,
  type StartProgramResponse,
} from "@nightshift/contracts";
import {
  carriedStrandsOf,
  createUlidIdGenerator,
  installationGranting,
  irreversibleConfirmationContext,
  nowIso,
  PolicyWideningError,
  ProgramRunLiveError,
  type ProgramScope,
  RUN_TERMINAL_STATUSES,
  repositoryNameOf,
  requireEffectivePolicy,
} from "@nightshift/core";
import { type ApiDeps, HttpError } from "../http.js";
import { requireProject } from "../operations/common.js";
import { admitDispatch, checkDispatchAdmission } from "../operations/dispatch.js";
import { parseContract, requireDraft, requireVersion } from "../operations/plan-drafts.js";
import { readPlanDocument } from "../operations/ratification.js";
import { prepareStartRatification } from "../operations/start-ratification.js";

const CONFIG_PATH = "nightshift.config.json";

/**
 * The ref a checkpoint is named by. The same name `checkpointRef` in
 * `packages/execution` gives it; the control plane cannot depend on that
 * package, and writes no git ref, only the record that names one.
 */
const checkpointRefOf = (checkpointId: string): string =>
  `refs/nightshift/checkpoints/${checkpointId}`;

const branchMoved = (branch: string, expected: string, actual: string): HttpError =>
  new HttpError(
    409,
    "branch_moved",
    `the program branch \`${branch}\` is at ${actual.slice(0, 12)}, not ${expected.slice(0, 12)}; nothing was started. Look at where it stands, then start again.`,
  );

/** The project's GitHub, from the org's installation that grants the contract's repository. */
const githubOf = async (deps: ApiDeps, project: Project, repositoryUrl: string) => {
  const github = deps.github;
  if (
    github === undefined ||
    github.fileAt === undefined ||
    github.createBranch === undefined ||
    github.compare === undefined
  ) {
    throw new HttpError(
      501,
      "github_unavailable",
      "this control plane was wired without the Nightshift GitHub App; a start cannot be made",
    );
  }
  const installations = (await deps.stores.orgConfigs.get(project.orgId))?.installations ?? [];
  if (installations.length === 0) {
    throw new HttpError(
      409,
      "github_not_installed",
      "the org has recorded no GitHub App installation; run `nightshift org github install`",
    );
  }
  const repository = repositoryNameOf(repositoryUrl);
  const installation =
    repository === undefined ? undefined : installationGranting(installations, repository);
  if (repository === undefined || installation === undefined) {
    const accounts = installations.map((held) => `${held.account} (${held.installationId})`);
    throw new HttpError(
      409,
      "repository_not_granted",
      `${repositoryUrl} is not among the repositories granted by the org's installation${installations.length === 1 ? "" : "s"} on ${accounts.join(", ")}`,
    );
  }
  return {
    repository,
    installationId: installation.installationId,
    app: github,
    fileAt: github.fileAt.bind(github),
    createBranch: github.createBranch.bind(github),
    compare: github.compare.bind(github),
  };
};

/** The contract of the version the start names, as stored, to learn the repository before ratifying. */
const storedContractOf = async (
  deps: ApiDeps,
  scope: ProgramScope,
  version: number | undefined,
): Promise<ProgramContract> => {
  const draft = await requireDraft(deps.stores, scope);
  const target = await requireVersion(deps.stores, scope, version ?? draft.latestVersion);
  const parsed = parseContract((await readPlanDocument(deps, scope, target.contract.sha256)).text);
  if (!parsed.ok) {
    throw new HttpError(
      422,
      "plan_not_ready",
      `the plan is not ready: ${parsed.reasons.map((reason) => reason.message).join("; ")}`,
      parsed.reasons,
    );
  }
  return parsed.contract;
};

const configOf = (text: string | undefined): NightshiftConfig | undefined => {
  if (text === undefined) return undefined;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new HttpError(
      422,
      "config_invalid",
      `${CONFIG_PATH} at the base branch is not JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const parsed = NightshiftConfigSchema.safeParse(json);
  if (!parsed.success) {
    throw new HttpError(
      422,
      "config_invalid",
      `${CONFIG_PATH} at the base branch is not valid: ${parsed.error.issues
        .map((issue) => `${issue.path.join(".") || "(config)"}: ${issue.message}`)
        .join("; ")}`,
    );
  }
  return parsed.data;
};

/** A-62: every secret the program declares has a value on the plane, before anything starts. */
const assertSecretsHeld = async (deps: ApiDeps, contract: ProgramContract): Promise<void> => {
  const declared = contract.secrets ?? [];
  if (declared.length === 0) return;
  const held = new Set(
    (
      await deps.stores.credentials.secrets(contract.projectId).catch((error: unknown) => {
        if (error instanceof Error && error.name === "CredentialsTableUnavailableError") {
          throw new HttpError(501, "credentials_unavailable", error.message);
        }
        throw error;
      })
    ).map((secret) => secret.name),
  );
  const missing = declared.filter((name) => !held.has(name));
  if (missing.length > 0) {
    throw new HttpError(
      409,
      "secrets_missing",
      `this program needs ${missing.join(", ")}, which the project has no value for on the control plane; set ${missing.map((name) => `\`nightshift secret set ${name}\``).join(", ")}. Nothing was started.`,
    );
  }
};

/** The program's live run, when one stands that the store's own guard would not settle. */
const liveRunOf = async (deps: ApiDeps, scope: ProgramScope): Promise<Run | undefined> => {
  let cursor: string | undefined;
  do {
    const page = await deps.stores.runs.listByProgram(
      scope,
      cursor === undefined ? {} : { cursor },
    );
    for (const run of page.items) {
      if (RUN_TERMINAL_STATUSES.includes(run.status)) continue;
      // A pending run with no dispatch is the store's to settle (it ends one
      // that never started); everything else holds the program.
      if (run.status === "running" || (await deps.stores.dispatches.get(run)) !== undefined) {
        return run;
      }
    }
    cursor = page.cursor;
  } while (cursor !== undefined);
  return undefined;
};

/** 409 `program_run_live`, with `programId` and `liveRunId` in the body for a client to branch on. */
const liveRefusal = (programId: string, runId: string): ProgramRunLiveError => {
  const error = new ProgramRunLiveError(programId, runId);
  error.message = `program ${programId} already has a live run: ${runId}; nothing was started`;
  return error;
};

export const planStart = async (
  deps: ApiDeps,
  principal: Principal,
  scope: ProgramScope,
  request: StartProgramRequest,
): Promise<{ readonly status: number; readonly body: StartProgramResponse }> => {
  const { stores, clock } = deps;

  // (1) The project, GitHub, and the config at the base branch's head.
  const project = await requireProject(stores, scope.projectId);
  const stored = await storedContractOf(deps, scope, request.version);
  const gh = await githubOf(deps, project, stored.repository.url);
  const baseBranch =
    stored.repository.baseBranch ?? (await gh.app.defaultBranch(gh.installationId, gh.repository));
  const baseBranchHead =
    baseBranch === undefined
      ? undefined
      : await gh.app.branchHead(gh.installationId, gh.repository, baseBranch);
  if (baseBranch === undefined || baseBranchHead === undefined) {
    throw new HttpError(
      409,
      "branch_missing",
      `${gh.repository} has no base branch ${baseBranch ?? "(no default branch)"} at GitHub; nothing was started`,
    );
  }
  const config = configOf(
    await gh.fileAt(gh.installationId, gh.repository, baseBranchHead, CONFIG_PATH),
  );

  // (2) Every refusal a ratification makes, with nothing written.
  const prepared = await prepareStartRatification(deps, principal, scope, {
    version: request.version,
    config,
    confirmIrreversible: request.confirmIrreversible,
  });
  const would = prepared.contract;
  const branchName = would.repository.programBranch;

  // (3) The effective policy the run will be held to.
  const at = nowIso(clock);
  const orgConfig =
    (await stores.orgConfigs.get(project.orgId)) ?? defaultOrgConfig(project.orgId, at);
  let policy: EffectivePolicy;
  try {
    policy = requireEffectivePolicy(orgConfig, would);
  } catch (error) {
    if (error instanceof PolicyWideningError) {
      throw new HttpError(409, "policy_widening", `${error.message}; nothing was started`);
    }
    throw error;
  }

  // (4) Secrets.
  await assertSecretsHeld(deps, would);

  // (5) Tier.
  const tier: ComputeTier = request.tier ?? would.compute?.tier ?? config?.compute?.tier ?? "good";

  // (6) The base: where the program branch stands, else where it will be cut.
  const existingHead = await gh.app.branchHead(gh.installationId, gh.repository, branchName);
  const base: CommitSha = (existingHead ?? baseBranchHead) as CommitSha;
  if (request.expectedHead !== undefined && request.expectedHead !== base) {
    throw branchMoved(branchName, request.expectedHead, base);
  }

  // (7) The strands an earlier run of this plan finished and the base holds.
  const carriedStrands = await carriedStrandsOf(
    stores,
    { program: would },
    async (commit) =>
      (await gh.compare(gh.installationId, gh.repository, commit, base)).behindBy === 0,
  );

  // (8) A live run.
  const live = await liveRunOf(deps, scope);
  if (live !== undefined) throw liveRefusal(scope.programId, live.runId);

  // (9) The dispatch admission, unchanged, with the branch answering `base`
  // where GitHub has none yet (it is cut there below).
  const admissionDeps: ApiDeps = {
    ...deps,
    github: Object.create(deps.github as object, {
      branchHead: {
        value: async (installationId: number, repository: string, branch: string) =>
          (await gh.app.branchHead(installationId, repository, branch)) ??
          (branch === branchName ? base : undefined),
      },
    }),
  };
  const ids = deps.ids ?? createUlidIdGenerator(clock);
  const runId = ids.next("run");
  const dispatchBody = {
    tier,
    input: {
      repositoryUrl: would.repository.url,
      branch: branchName,
      baseSha: base,
      planHash: prepared.planHash,
    },
    idempotencyKey: request.idempotencyKey ?? runId,
  } as const;
  await checkDispatchAdmission(admissionDeps, project, would, dispatchBody, at);

  // (a) The program branch, create-only. A lost race leaves it where it stands.
  let created = false;
  if (existingHead === undefined) {
    const made = await gh.createBranch(gh.installationId, gh.repository, branchName, base);
    if (made.created) created = true;
    else if (made.head !== base) throw branchMoved(branchName, base, made.head);
  }

  // (b) The ratification. A newer version since preparing is not_latest_version
  // here; the branch may remain at base and is reused by the next start.
  const ratified = await prepared.commit();

  // (c) The run and everything the CLI's start writes.
  const rootNodeId = ids.next("node");
  const runScope = { ...scope, runId };
  const run: Run = {
    schemaVersion: 1,
    ...runScope,
    status: "pending",
    location: "remote",
    rootNodeId,
    startedAt: at,
    policy,
    ...(carriedStrands.length === 0 ? {} : { carriedStrands: [...carriedStrands] }),
  };
  try {
    await stores.runs.put(run);
  } catch (error) {
    if (error instanceof ProgramRunLiveError) throw liveRefusal(scope.programId, error.liveRunId);
    throw error;
  }
  const rootNode: ExecutionNode = {
    schemaVersion: 1,
    ...runScope,
    executionNodeId: rootNodeId,
    kind: "program",
    parentNodeId: null,
    depth: 0,
    status: "validated",
    jobContractId: null,
    commitSha: null,
    ...(ratified.planHash === undefined || ratified.planDocument === undefined
      ? {}
      : { plan: { planHash: ratified.planHash, planDocument: ratified.planDocument } }),
    createdAt: at,
    updatedAt: at,
  };
  await stores.executionNodes.put(rootNode);

  const checkpointId = ids.next("ckpt");
  const ref = checkpointRefOf(checkpointId);
  const checkpoint: Checkpoint = {
    schemaVersion: 1,
    ...runScope,
    checkpointId,
    executionNodeId: rootNodeId,
    commitSha: base,
    ref,
    label: "run start",
    createdAt: at,
  };
  await stores.checkpoints.put(checkpoint);

  for (const planned of ratified.decisions ?? []) {
    if (planned.answer === undefined) continue;
    const others = planned.options.filter((option) => option !== planned.answer);
    const decision: Decision = {
      schemaVersion: 1,
      ...runScope,
      decisionId: ids.next("dec"),
      executionNodeId: rootNodeId,
      agentId: null,
      context: `${planned.id}: ${planned.question}`,
      alternatives:
        others.length > 0
          ? others.map((summary) => ({ summary }))
          : [
              {
                summary: "Leave it to the run",
                rejectedBecause: "a human chose to decide it up front",
              },
            ],
      choice: planned.answer,
      rationale: planned.rationale ?? "Decided by a human at planning, before the run.",
      reversibility: "reversible",
      checkpointBefore: checkpointId,
      affectedNodes: [],
      authority: "human",
      supersedesDecisionId: null,
      createdAt: at,
    };
    await stores.decisions.put(decision);
  }
  for (const confirmed of prepared.confirmations) {
    await stores.decisions.put({
      schemaVersion: 1,
      ...runScope,
      decisionId: ids.next("dec"),
      executionNodeId: rootNodeId,
      agentId: null,
      context: irreversibleConfirmationContext(confirmed.decisionId),
      alternatives: [
        { summary: "Do not run the correction", rejectedBecause: "the owner confirmed it" },
      ],
      choice: "Run the correction",
      rationale: `Confirmed with the start of this run (${confirmed.decisionId}).`,
      reversibility: confirmed.reversibility,
      checkpointBefore: checkpointId,
      affectedNodes: [],
      authority: "human",
      supersedesDecisionId: null,
      createdAt: at,
    });
  }

  let n = 0;
  const emit = async (type: "run.created" | "checkpoint.created", payload: object) => {
    n += 1;
    await stores.events.append(
      EventSchema.parse({
        schemaVersion: 1,
        ...runScope,
        eventId: ids.next("evt"),
        idempotencyKey: `control-plane:${runId}:start:${n}`,
        sequence: null,
        type,
        source: "control-plane",
        executionNodeId: rootNodeId,
        agentId: null,
        payload,
        occurredAt: at,
        recordedAt: at,
      }),
    );
  };
  await emit("run.created", { programBranch: branchName, baseCommit: base, location: "remote" });
  await emit("checkpoint.created", { checkpointId, ref, commitSha: base });

  // (d) The one admission and store of a dispatch. A refusal here is a race
  // lost and has ended the pending run as interrupted, with the reason.
  const admitted = await admitDispatch(deps, runScope, dispatchBody);

  return {
    status: 201,
    body: {
      runId,
      version: prepared.version,
      planHash: prepared.planHash,
      ratified: !prepared.alreadyRatified,
      branch: { name: branchName, head: base, created },
      baseSha: base,
      carriedStrands: [...carriedStrands],
      tier,
      dispatch: admitted.body as StartProgramResponse["dispatch"],
    },
  };
};
