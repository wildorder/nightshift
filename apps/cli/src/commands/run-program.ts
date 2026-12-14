/**
 * `nightshift run {id}` for a **planned** program: a ratified plan to a report
 * with nobody watching (P7, T4; D-P7-09, SC-P7-06).
 *
 * In this order, and each step's refusal comes before the next step writes
 * anything:
 *
 * 1. the plan on disk is the plan that was ratified, or nothing starts;
 * 2. preflight, for what the **first** strands need. Those unmet stop the run
 *    here with their remediations, because there is nothing to carry on with. A
 *    prerequisite only a later strand needs does not stop it (D-P7-10): the
 *    work that needs it defers, and the rest of the night is not wasted;
 * 3. the gate audit (`gates.ts`): setup and every check, once, on the base. A
 *    gate that fails does not stop the run (P15, D-P15-03): the run is started
 *    on a red base, which it records as `gate.red` on its program node, and its
 *    baseline is available for diagnosis and authorized repair. A
 *    remote run establishes its baseline on its own machine, not the laptop;
 * 4. the run, its program node, and the human's decisions (`startRun`), with
 *    each red gate's output kept on the program node;
 * 5. the headless root orchestrator, as a process, waited for;
 * 6. `report.md`, from the control plane alone.
 *
 * A remote run (`--remote`) is none of this (A-16, D-05): `runRemote` names the
 * version (refusing a token-written latest one without `--version`), reads
 * what has a person's wording (secrets, confirmations), makes one call to the
 * plane's start, prints the run id first, and watches the dispatch. A live run
 * of an earlier plan, paused, is cancelled and the start retried once. No git
 * command runs.
 *
 * The exit code is 0 only when the run succeeded: anything parked is 1, and a
 * run whose only shortfall is deferred work is 3, so a script chaining programs
 * stops where a human would want to look and can tell which kind of stop it is.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type ArtifactId,
  type Decision,
  declaredSecrets,
  type Prerequisite,
  type ProgramContract,
  type StartProgramRequest,
  type StartProgramResponse,
} from "@nightshift/contracts";
import {
  gatherReport,
  irreversibleConfirmationContext,
  isDispatchTerminal,
  nowIso,
  ProgramRunLiveError,
  type ProgramScope,
  type RunReport,
  type RunScope,
  renderReport,
  strandsOf,
  unconfirmedCorrections,
} from "@nightshift/core";
import {
  type GateAudit,
  PlanChangedError,
  PlanNotRatifiedError,
  type PreflightResult,
  recordRedBase,
  requireRatifiedPlan,
  runPreflight,
  type StartedRun,
  type StartRunEnvironment,
  startRun,
} from "@nightshift/execution";
import {
  ControlPlaneError,
  createHttpArtifactBodyStore,
  createHttpPlanning,
  routes,
  send,
} from "@nightshift/persistence/http";
import type { CliEnvironment } from "../environment.js";
import { UsageError } from "../failures.js";
import { studioRunUrlFor } from "../hostnames.js";
import { checkOutProgramBranch, ensureProgramBranch } from "../program-branch.js";
import type { ProgramSource } from "../program-source.js";
import type { Session } from "../session.js";
import { auditProgramGates, describeAudit } from "./gates.js";
import { ratifyVersionOf, refuseScoped } from "./plan.js";
import { parseTier } from "./remote.js";
import { listedSecrets } from "./secrets.js";
import { watchDispatch } from "./watch.js";

export const REPORT_FILE = "report.md";

/**
 * Writes the run's report into the checkout, unless the checkout already tracks
 * one: a finished planned run publishes its report onto the program branch
 * (P21, D-03), which is where it is read from, and rewriting a tracked file
 * would leave the checkout modified. Returns the path either way.
 */
export const writeReportUnlessTracked = async (
  environment: CliEnvironment,
  repoPath: string,
  directory: string,
  text: string,
): Promise<string> => {
  const path = join(repoPath, directory, REPORT_FILE);
  const tracked = await environment.git(
    ["ls-files", "--error-unmatch", "--", `${directory.replace(/\\/g, "/")}/${REPORT_FILE}`],
    { cwd: repoPath },
  );
  if (tracked.exitCode !== 0) {
    await mkdir(join(repoPath, directory), { recursive: true });
    await writeFile(path, text);
  }
  return path;
};

export interface RunProgramOptions {
  readonly repoPath: string;
  /** Create the run and stop: a human's own session will orchestrate it, as before P7. */
  readonly attended: boolean;
  /** The version approved by name (`run --version`); see `ratifyVersionOf`. */
  readonly version?: number;
  readonly harness?: string;
  readonly model?: string;
  /**
   * P9 (D-P9-05): the corrected decisions whose effects reach outside the
   * repository, which the owner confirms this correction may run over.
   */
  readonly confirmIrreversible?: readonly string[];
  /** P10: dispatch the run to a machine of its own instead of orchestrating here. */
  readonly remote?: boolean;
  readonly compute?: string;
  /** `--project` named the project: it did not come from a checkout, so `remote status` is not at hand. */
  readonly projectGiven?: boolean;
  /** False, as `--no-push` asks: refuse an unpushed program branch rather than push it. */
  readonly push?: boolean;
}

export interface RunProgramResult {
  /** A local run's start; a remote run's is `remoteStart`, the plane's answer. */
  readonly started: StartedRun | undefined;
  readonly remoteStart?: StartProgramResponse;
  readonly exitCode: number;
}

/** The prerequisites of strands that depend on nothing: what the run needs to begin at all. */
export const firstStrandPrerequisites = (contract: ProgramContract): readonly string[] => [
  ...new Set(
    strandsOf(contract)
      .filter((strand) => strand.dependsOn.length === 0)
      .flatMap((strand) => strand.prerequisites),
  ),
];

/** That only later strands need these, so the run starts and the checks that need them wait. */
const noteLaterUnmet = (
  say: (line: string) => void,
  later: readonly Pick<Prerequisite, "id">[],
): void => {
  for (const prerequisite of later) {
    say(
      `note: ${prerequisite.id} is not yet satisfied; only later strands need it, so the run starts ` +
        "and the checks that need it are deferred until it is.",
    );
  }
};

/** What preflight found, or `undefined` when the first strands' prerequisites stop the run. */
const preflightFirstStrands = async (
  environment: CliEnvironment,
  session: Session,
  ratified: ProgramContract,
  repoPath: string,
): Promise<PreflightResult | undefined> => {
  const needed = firstStrandPrerequisites(ratified);
  // A local run runs here, so the laptop's checks are the ones that count (P16,
  // D-08), and every one is checked now, once for the run: a status recorded
  // last week is no evidence of today (2026-10-16).
  const laptop = { where: "laptop" } as const;
  const planning = createHttpPlanning({ transport: session.transport });
  const checked = await runPreflight({
    contract: ratified,
    cwd: repoPath,
    record: planning.recordCheck,
    site: laptop,
    recheck: true,
    clock: environment.clock,
  });
  const result = {
    ...checked,
    pending: checked.pending.filter((prerequisite) => needed.includes(prerequisite.id)),
  };
  const later = checked.pending.filter((prerequisite) => !needed.includes(prerequisite.id));
  for (const prerequisite of result.pending) {
    environment.err(`UNMET ${prerequisite.id}  ${prerequisite.description}`);
    for (const line of prerequisite.remediation.trimEnd().split("\n")) {
      environment.err(`    ${line}`);
    }
  }
  if (result.pending.length > 0) {
    environment.err(
      "The first strands need these, so nothing was started. Do them, then run this again.",
    );
    return undefined;
  }
  noteLaterUnmet(environment.out, later);
  return result;
};

const launchOrchestrator = async (
  environment: CliEnvironment,
  started: StartedRun,
  options: RunProgramOptions,
): Promise<void> => {
  const entry = environment.assets?.orchestratePath;
  if (environment.exec === undefined || entry === undefined) {
    throw new Error("this build of the CLI cannot start an orchestrator");
  }
  const { projectId, programId, runId } = started.run;
  const result = await environment.exec(
    process.execPath,
    [
      entry,
      "--project",
      projectId,
      "--program",
      programId,
      "--run",
      runId,
      "--repo",
      options.repoPath,
      ...(options.harness === undefined ? [] : ["--harness", options.harness]),
      ...(options.model === undefined ? [] : ["--model", options.model]),
    ],
    { cwd: options.repoPath },
  );
  if (result.exitCode !== 0) {
    const said = result.stderr.trim().split("\n").slice(-5).join("\n");
    environment.err(
      `the orchestrator process exited ${result.exitCode}${said === "" ? "" : `:\n${said}`}`,
    );
  }
};

/**
 * The corrected decisions of a class the owner confirms (D-P9-05), refused
 * unless each is named in `--confirm-irreversible`. Returns those to record.
 */
const requireConfirmations = async (
  session: Session,
  program: ProgramContract,
  options: RunProgramOptions,
): Promise<readonly Decision[]> => {
  const corrected: Decision[] = [];
  for (const target of program.corrects ?? []) {
    const decision = await session.stores.decisions.get(
      {
        projectId: program.projectId,
        programId: target.programId,
        runId: target.runId,
      },
      target.decisionId,
    );
    if (decision !== undefined) corrected.push(decision);
  }
  const confirmed = new Set(options.confirmIrreversible ?? []);
  const needing = unconfirmedCorrections(corrected, []);
  const missing = needing.filter((decision) => !confirmed.has(decision.decisionId));
  if (missing.length > 0) {
    throw new UsageError(
      `this correction reverses ${missing.map((decision) => `${decision.decisionId} (${decision.reversibility})`).join(", ")}, ` +
        "whose effects reach outside the repository. Nothing was started.",
      `Confirm that the correction may run anyway: ${missing.map((decision) => `--confirm-irreversible ${decision.decisionId}`).join(" ")}`,
    );
  }
  return needing;
};

/** The owner's go-ahead, recorded on the correction's run (D-P9-05). */
const recordConfirmations = async (
  environment: CliEnvironment,
  session: Session,
  started: StartedRun,
  confirmed: readonly Decision[],
): Promise<void> => {
  for (const decision of confirmed) {
    await session.stores.decisions.put({
      schemaVersion: 1,
      projectId: started.run.projectId,
      programId: started.run.programId,
      runId: started.run.runId,
      decisionId: environment.ids.next("dec"),
      executionNodeId: started.rootNode.executionNodeId,
      agentId: null,
      context: irreversibleConfirmationContext(decision.decisionId),
      alternatives: [
        {
          summary: "Do not run the correction",
          rejectedBecause: "the owner confirmed it",
        },
      ],
      choice: "Run the correction",
      rationale: `Confirmed with --confirm-irreversible ${decision.decisionId}.`,
      reversibility: decision.reversibility,
      checkpointBefore: started.checkpoint.checkpointId,
      affectedNodes: [],
      authority: "human",
      supersedesDecisionId: null,
      createdAt: nowIso(environment.clock),
    });
    environment.out(`recorded your confirmation to correct ${decision.decisionId}`);
  }
};

/**
 * The gate audit, said. A red one does not stop the run (D-P15-03): it is
 * returned, and the run records it as diagnostic evidence.
 */
const auditBeforeStart = async (
  environment: CliEnvironment,
  ratified: ProgramContract,
  repoPath: string,
): Promise<GateAudit> => {
  const audit = await auditAndSay(environment, ratified, repoPath);
  if (audit.red) {
    environment.err(
      `The base has failing checks (${audit.failing.join(", ")}); the run starts with this baseline ` +
        "available for diagnosis and authorized repair. Required verification still applies before integration.",
    );
  }
  return audit;
};

/** The gate audit and its conclusions, on stderr, all of it: the run id stays the first line of stdout. */
const auditAndSay = async (
  environment: CliEnvironment,
  ratified: ProgramContract,
  repoPath: string,
): Promise<GateAudit> => {
  const say = environment.err;
  const audit = await auditProgramGates(environment, ratified, repoPath, say);
  describeAudit(environment, audit, say);
  return audit;
};

/** Keep failing baseline output on the run's program node. */
const keepAuditOutput = async (
  environment: CliEnvironment,
  session: Session,
  started: StartedRun,
  audit: GateAudit | undefined,
): Promise<ReadonlyMap<string, ArtifactId>> => {
  if (audit === undefined) return new Map();
  const { projectId, programId, runId } = started.run;
  const writer = {
    stores: session.stores,
    bodies: createHttpArtifactBodyStore({ transport: session.transport }),
    clock: environment.clock,
    ids: environment.ids,
  };
  const target = {
    scope: { projectId, programId, runId },
    nodeId: started.rootNode.executionNodeId,
    writerId: `run-${runId}-gates`,
  };
  if (!audit.red) return new Map();
  // `startRun` wrote `gate.red`, with the run's other start events.
  return recordRedBase(writer, { ...target, audit, event: false });
};

/** The run, after the gate audit a local run makes before anything is created. */
const startLocal = async (
  deps: StartRunEnvironment,
  files: ProgramSource,
  options: RunProgramOptions,
  audit: GateAudit,
): Promise<StartedRun> =>
  startRun(deps, {
    program: files.contract,
    planText: files.planText,
    repoPath: options.repoPath,
    location: "local",
    red: audit.failing,
  });

/** Deferred work and nothing worse: its own code, so a script can tell "come back" from "it broke". */
export const EXIT_DEFERRED = 3;

/** 0 only when the run succeeded. Anything parked or failed is 1; only-deferred is {@link EXIT_DEFERRED}. */
const exitCodeFor = (report: RunReport): number => {
  if (report.run.status === "succeeded") return 0;
  const broke = report.strands.some(
    (strand) => strand.outcome !== "succeeded" && strand.outcome !== "provisional",
  );
  return broke ? 1 : EXIT_DEFERRED;
};

/**
 * The ratified record a run executes. Asking to run a plan is approving it
 * (2026-10-16): when the plan on disk is not the one the control plane holds
 * ratified — never ratified, or edited since — it is ratified here, under the
 * same rules as `nightshift plan ratify` (READY), and then held to
 * its hash like any other. `undefined`, with the reasons said, when it cannot be.
 */
const ratifiedForRun = async (
  environment: CliEnvironment,
  session: Session,
  files: ProgramSource,
  version?: number,
): Promise<ProgramContract | undefined> => {
  // A named version other than the one just read is ratified by name, never short-circuited.
  if (version === undefined || version === files.version.version) {
    try {
      return await requireRatifiedPlan(session.stores, files.contract, files.planText);
    } catch (error) {
      if (!(error instanceof PlanNotRatifiedError) && !(error instanceof PlanChangedError))
        throw error;
    }
  }
  environment.out(
    `ratifying ${files.directory}: asking to run a plan approves it, so it is recorded under its hash first`,
  );
  const ratifiedNow = await ratifyVersionOf(
    environment,
    session,
    files,
    version === undefined ? {} : { version },
  );
  if (ratifiedNow === undefined) return undefined;
  if (version !== undefined && version !== files.version.version) return ratifiedNow;
  return requireRatifiedPlan(session.stores, files.contract, files.planText);
};

/**
 * A-62: every secret the program declares is held where the run will run,
 * before anything starts: in this shell for a local run, on the plane for a
 * remote one. A missing one is a refusal now, with the command that sets it,
 * never a red `npm ci` at 3 a.m.
 */
const assertSecretsHeld = async (
  environment: CliEnvironment,
  session: Session,
  contract: ProgramContract,
  remote: boolean,
): Promise<void> => {
  const declared = contract.secrets ?? [];
  if (declared.length === 0) return;
  if (!remote) {
    const held = declaredSecrets(declared, environment.paths.env ?? {});
    const missing = declared.filter((name) => held[name] === undefined);
    if (missing.length > 0) {
      throw new UsageError(
        `this program needs ${missing.join(", ")}, which this shell does not set; a local run gives every step and agent the project's secrets from the shell it starts in`,
        `Export ${missing.map((name) => `${name}=…`).join(" ")} in this shell, then run it again.`,
      );
    }
    return;
  }
  const set = new Set((await listedSecrets(session, contract.projectId)).map((item) => item.name));
  const missing = declared.filter((name) => !set.has(name));
  if (missing.length > 0) {
    throw new UsageError(
      `this program needs ${missing.join(", ")}, which the project has no value for on the control plane`,
      missing.map((name) => `nightshift secret set ${name}`).join("\n"),
    );
  }
};

/**
 * What the program's live run is doing, in words that name the verb for it,
 * and whether a newer plan simply supersedes it: a paused run (its machine has
 * stopped) whose plan is not the one being run now.
 */
const liveRunOf = async (
  session: Session,
  scope0: ProgramScope,
  planHash: string | undefined,
  runId: string,
  program: string,
): Promise<
  | {
      readonly kind: "superseded";
      readonly says: string;
      readonly reason: string;
      readonly scope: RunScope;
    }
  | { readonly kind: "blocking"; readonly says: string }
> => {
  const scope = {
    projectId: scope0.projectId,
    programId: scope0.programId,
    runId: runId as RunScope["runId"],
  };
  const run = await session.stores.runs.get(scope, scope.runId);
  if (run === undefined || run.location !== "remote") {
    return {
      kind: "blocking",
      says: `program ${program} already has a live run: ${runId}, a local run still in progress. Wait for it to end.`,
    };
  }
  const dispatch = await session.stores.dispatches.get(scope);
  const verbs =
    `\`nightshift remote pause ${program}\` stops it and keeps it, ` +
    `\`nightshift remote cancel ${program}\` ends it`;
  if (dispatch === undefined || !isDispatchTerminal(dispatch.status)) {
    const state =
      dispatch === undefined
        ? "is starting"
        : dispatch.status === "stopping"
          ? "is stopping its machine"
          : `is ${dispatch.status} on its machine`;
    return {
      kind: "blocking",
      says: `program ${program} already has a live run: ${runId} ${state}. Let it finish, or ${verbs}.`,
    };
  }
  const root =
    run.rootNodeId === undefined
      ? undefined
      : await session.stores.executionNodes.get(scope, run.rootNodeId);
  const ranHash = root?.plan?.planHash;
  if (ranHash !== undefined && planHash !== undefined && ranHash !== planHash) {
    return {
      kind: "superseded",
      scope,
      reason: "Superseded: the program was run again under a newer ratified plan.",
      says:
        `run ${runId} was paused under an earlier plan; it is cancelled, and this run ` +
        "continues what it left unlanded.",
    };
  }
  const why = dispatch.failure === undefined ? "" : ` (${dispatch.failure.message})`;
  return {
    kind: "blocking",
    says:
      `program ${program} already has a live run: ${runId} is paused, its machine stopped${why}. ` +
      `\`nightshift remote resume ${program}\` takes it up again; \`nightshift remote cancel ${program}\` ends it, ` +
      "and the next run continues what it left unlanded.",
  };
};

/**
 * Runs `start`, which a live run of the program refuses. A paused remote run of
 * an earlier plan ends and `start` is tried once more (A-60); any other live
 * run is said, and `undefined` returned.
 */
const startUnlessLive = async <T>(
  environment: CliEnvironment,
  session: Session,
  files: ProgramSource,
  planHashOf: () => Promise<string | undefined>,
  start: () => Promise<T>,
  /** Where the cancellation notice goes; a remote run holds it until its run id is out. */
  say: (line: string) => void = (line) => environment.out(line),
): Promise<T | undefined> => {
  let refusal: ProgramRunLiveError;
  try {
    return await start();
  } catch (error) {
    if (!(error instanceof ProgramRunLiveError)) throw error;
    refusal = error;
  }
  const planHash = await planHashOf();
  const live = await liveRunOf(session, files.scope, planHash, refusal.liveRunId, files.id);
  if (live.kind === "superseded") {
    // A paused run of an earlier plan cannot be resumed into this one: it
    // ends, and this run continues what it left unlanded (A-60).
    say(live.says);
    await send(session.transport, {
      method: "POST",
      path: routes.dispatchCancel(live.scope),
      body: { reason: live.reason },
    });
    try {
      return await start();
    } catch (error) {
      if (!(error instanceof ProgramRunLiveError)) throw error;
      const again = await liveRunOf(session, files.scope, planHash, error.liveRunId, files.id);
      environment.err(again.says);
      return undefined;
    }
  }
  environment.err(live.says);
  return undefined;
};

/** The plan hash of the version a remote start names, as the plane's draft records it. */
const planHashOfVersion = async (
  session: Session,
  files: ProgramSource,
  version: number,
): Promise<string | undefined> => {
  if (version === files.version.version) return files.version.planHash;
  return (
    await createHttpPlanning({ transport: session.transport }).getVersion(files.scope, version)
  )?.version.planHash;
};

const sayCarried = (environment: CliEnvironment, started: StartProgramResponse): void => {
  for (const carried of started.carriedStrands) {
    environment.out(
      `carried over: ${carried.strandId} was built by run ${carried.fromRunId} under this same plan, ` +
        `and its ${carried.landed.length} landed commit${carried.landed.length === 1 ? " is" : "s are"} ` +
        `on ${started.branch.name}; it is not built again`,
    );
  }
};

/**
 * `run --remote`: a thin carrier of the owner's yes (A-16, D-05). It names the
 * version, makes the reads that have a person's wording, asks the plane to
 * start, and watches. Ratifying, the branch, the base and the dispatch are the
 * plane's; no git command runs here.
 */
const runRemote = async (
  environment: CliEnvironment,
  session: Session,
  files: ProgramSource,
  options: RunProgramOptions,
): Promise<RunProgramResult> => {
  const refused: RunProgramResult = { started: undefined, exitCode: 1 };
  if (options.version === undefined && files.version.author.kind === "scoped") {
    refuseScoped(environment, files.id, files.version, "run");
    return refused;
  }
  const version = options.version ?? files.version.version;
  const tier = parseTier(options.compute);
  await assertSecretsHeld(environment, session, files.contract, true);
  await requireConfirmations(session, files.contract, options);

  const request: StartProgramRequest = {
    version,
    ...(tier === undefined ? {} : { tier }),
    ...(options.confirmIrreversible === undefined || options.confirmIrreversible.length === 0
      ? {}
      : { confirmIrreversible: [...options.confirmIrreversible] }),
  };
  let started: StartProgramResponse | undefined;
  const notices: string[] = [];
  try {
    started = await startUnlessLive(
      environment,
      session,
      files,
      () => planHashOfVersion(session, files, version),
      () => createHttpPlanning({ transport: session.transport }).start(files.scope, request),
      (line) => notices.push(line),
    );
  } catch (error) {
    if (!(error instanceof ControlPlaneError)) throw error;
    environment.err(error.message);
    return refused;
  }
  if (started === undefined) return refused;
  environment.out(started.runId);
  for (const notice of notices) environment.out(notice);
  sayCarried(environment, started);
  environment.out(
    `started version ${started.version} on ${started.branch.created ? "new" : "existing"} branch ` +
      `${started.branch.name} at ${started.baseSha.slice(0, 12)}`,
  );
  const runScope = { ...files.scope, runId: started.runId as RunScope["runId"] };
  const studio =
    session.hostedStage === undefined ? undefined : studioRunUrlFor(session.hostedStage, runScope);
  if (studio !== undefined) environment.out(`studio  ${studio}`);
  const where =
    options.projectGiven === true
      ? `the run can be watched from the Studio${studio === undefined ? "" : ` (${studio})`} or with ` +
        `\`nightshift remote status ${files.id}\` from a checkout of the repository`
      : `\`nightshift remote status ${files.id}\` shows it`;
  environment.out(
    `dispatch ${started.dispatch.status} on ${started.tier}: the machine is being provisioned. You wait here ` +
      `until it has prepared the environment and recorded its gate baseline; ${where}, ` +
      "and Ctrl-C detaches while the machine carries on.",
  );
  const exitCode = await watchDispatch(environment, session, {
    program: files.id,
    scope: runScope,
  });
  return { started: undefined, remoteStart: started, exitCode };
};

export const runProgram = async (
  environment: CliEnvironment,
  session: Session,
  files: ProgramSource,
  options: RunProgramOptions,
): Promise<RunProgramResult> => {
  if (options.remote === true) return runRemote(environment, session, files, options);
  const deps = {
    stores: session.stores,
    clock: environment.clock,
    ids: environment.ids,
    git: environment.git,
  };
  const ratified = await ratifiedForRun(environment, session, files, options.version);
  if (ratified === undefined) return { started: undefined, exitCode: 1 };
  await assertSecretsHeld(environment, session, ratified, false);
  // The branch the run reads its base from exists and is the one checked out.
  const branch = ratified.repository.programBranch;
  await ensureProgramBranch(
    environment.git,
    options.repoPath,
    branch,
    ratified.repository.baseBranch,
    { push: options.push !== false, out: (line) => environment.out(line) },
  );
  await checkOutProgramBranch(environment.git, options.repoPath, branch);
  if (
    (await preflightFirstStrands(environment, session, ratified, options.repoPath)) === undefined
  ) {
    return { started: undefined, exitCode: 1 };
  }

  const confirming = await requireConfirmations(session, ratified, options);
  const audit = await auditBeforeStart(environment, ratified, options.repoPath);

  const started = await startUnlessLive(
    environment,
    session,
    files,
    async () => ratified.planHash,
    () => startLocal(deps, files, options, audit),
  );
  if (started === undefined) return { started: undefined, exitCode: 1 };
  await keepAuditOutput(environment, session, started, audit);
  await recordConfirmations(environment, session, started, confirming);
  const sayCarriedLocal = (): void => {
    for (const carried of started.run.carriedStrands ?? []) {
      environment.out(
        `carried over: ${carried.strandId} was built by run ${carried.fromRunId} under this same plan, ` +
          `and its ${carried.landed.length} landed commit${carried.landed.length === 1 ? " is" : "s are"} ` +
          `on ${started.program.repository.programBranch}; it is not built again`,
      );
    }
  };
  environment.out(started.run.runId);
  sayCarriedLocal();
  environment.out(
    `run ${started.run.runId} of plan ${ratified.planHash?.slice(0, 12)} is pending ` +
      `at ${started.baseCommit.slice(0, 8)} on ${started.program.repository.programBranch}`,
  );

  const unattended =
    !options.attended &&
    environment.exec !== undefined &&
    environment.assets?.orchestratePath !== undefined;
  if (!unattended) {
    environment.out(
      `Open your orchestrator in ${options.repoPath} so the Nightshift MCP server can attach to this run.`,
    );
    return { started, exitCode: 0 };
  }

  environment.out("starting the orchestrator; this returns when the run has ended");
  await launchOrchestrator(environment, started, options);

  const scope = {
    projectId: started.run.projectId,
    programId: started.run.programId,
    runId: started.run.runId,
  };
  const report = await gatherReport(session.stores, scope);
  const reportPath = await writeReportUnlessTracked(
    environment,
    options.repoPath,
    files.directory,
    renderReport(report),
  );

  const succeeded = report.strands.filter((strand) => strand.outcome === "succeeded").length;
  environment.out(
    `run ${report.run.runId} is ${report.run.status}: ${succeeded} of ${report.strands.length} strands succeeded`,
  );
  environment.out(`report: ${reportPath}`);

  const deferred = report.strands.filter((strand) => strand.outcome === "provisional");
  if (deferred.length > 0) {
    const waitingOn = [...new Set(deferred.flatMap((strand) => strand.waitingOn))];
    environment.out(
      `deferred: ${deferred.map((strand) => strand.id).join(", ")} ${deferred.length === 1 ? "is" : "are"} done on the ` +
        `provisional line, waiting on ${waitingOn.length === 0 ? "a human prerequisite" : waitingOn.join(", ")}. ` +
        `Nothing of ${deferred.length === 1 ? "it" : "them"} is on the program branch. When it is done: ` +
        `\`nightshift preflight ${files.id}\`, then \`nightshift land ${files.id}\`.`,
    );
  }
  return { started, exitCode: exitCodeFor(report) };
};
