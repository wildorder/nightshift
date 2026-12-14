/**
 * `nightshift remote status|pause|resume|cancel <program>` (P10, D-P10-02,
 * D-P10-09, D-P10-14, D-P10-18). `run --remote` itself is a carrier of the
 * owner's yes (`run-program.ts`): the plane ratifies, makes the branch and
 * dispatches, so nothing here prepares a dispatch any more.
 */
import {
  CAPACITY_WAIT_MS,
  type ComputeTier,
  ComputeTierSchema,
  DEFAULT_COMPUTE_CEILINGS,
  type Dispatch,
  DispatchSchema,
  type EnvironmentFaultPayload,
  type Event,
  OrgConfigSchema,
  ProjectSchema,
} from "@nightshift/contracts";
import {
  environmentFaultOf,
  isRunTerminal,
  type PinnedRuntime,
  parseRuntimeVersion,
  publicationStateOf,
  RUNTIME_VERSION_COMMANDS,
  type RunScope,
  renderEnvironmentFault,
  runHoursOf,
} from "@nightshift/core";
import type { GitRunner } from "@nightshift/execution";
import { ControlPlaneError, routes, send } from "@nightshift/persistence/http";
import type { CliEnvironment, Exec } from "../environment.js";
import { UsageError } from "../failures.js";
import { resolveFrom } from "../program-files.js";
import { findProgram, type ProgramSource } from "../program-source.js";
import { openSession, type Session } from "../session.js";
import { STAGE_WORDS, watchDispatch } from "./watch.js";

/** What `--remote` says for a contract that is not a ratified planned program (D-P10-09). */
/**
 * Not about ratification, which the plane answers: this is the argument. A
 * remote run takes a planned program's directory name under the programs directory,
 * run from the repository root; a path, a contract file, or an id the checkout
 * has no directory for is refused before anything is read.
 */
export const REMOTE_NEEDS_PLAN =
  "remote execution runs a planned program: pass the program's name, its directory under the programs directory (not a path or a contract file), from the repository root";

/** `files` as committed at `sha`; a file the commit lacks is not there. */
export const filesAt = async (
  git: GitRunner,
  repoPath: string,
  sha: string,
  files: readonly string[],
): Promise<Record<string, string>> => {
  const found: Record<string, string> = {};
  for (const file of files) {
    const shown = await git(["show", `${sha}:${file}`], { cwd: repoPath });
    if (shown.exitCode === 0) found[file] = shown.stdout;
  }
  return found;
};

export type Measurement =
  | { readonly kind: "version"; readonly version: string }
  | { readonly kind: "missing" }
  | { readonly kind: "refused"; readonly message: string };

const firstLine = (text: string): string => text.trim().split(/\r?\n/)[0] ?? "";

/** One runtime's `--version` on this machine. */
export const measureRuntime = async (
  exec: Exec | undefined,
  repoPath: string,
  runtime: PinnedRuntime,
): Promise<Measurement> => {
  const [file, ...args] = RUNTIME_VERSION_COMMANDS[runtime];
  if (exec === undefined || file === undefined) return { kind: "missing" };
  const command = [file, ...args].join(" ");
  let result: Awaited<ReturnType<Exec>>;
  try {
    result = await exec(file, args, { cwd: repoPath });
  } catch (error) {
    if ((error as { code?: unknown }).code === "ENOENT") return { kind: "missing" };
    return {
      kind: "refused",
      message: `\`${command}\` could not be run: ${(error as Error).message}`,
    };
  }
  if (result.exitCode !== 0) {
    const said = firstLine(result.stderr) || firstLine(result.stdout);
    return {
      kind: "refused",
      message: `\`${command}\` failed with exit code ${result.exitCode}${said === "" ? "" : `: ${said}`}`,
    };
  }
  // `java -version` writes to stderr.
  const version = parseRuntimeVersion(runtime, `${result.stdout}\n${result.stderr}`);
  if (version === undefined) {
    const said = firstLine(result.stdout) || firstLine(result.stderr);
    return {
      kind: "refused",
      message: `\`${command}\` printed no exact ${runtime} version${said === "" ? "" : ` (it said "${said}")`}`,
    };
  }
  return { kind: "version", version };
};

export const parseTier = (value: string | undefined): ComputeTier | undefined => {
  if (value === undefined) return undefined;
  const parsed = ComputeTierSchema.safeParse(value);
  if (!parsed.success) {
    throw new UsageError(`--compute must be one of ${ComputeTierSchema.options.join(", ")}`);
  }
  return parsed.data;
};

const orgOf = async (session: Session, projectId: string): Promise<string> =>
  ProjectSchema.parse(
    await send(session.transport, {
      method: "GET",
      path: routes.project(projectId as never),
    }),
  ).orgId;

/** The program's most recent run that was dispatched, or the named run. */
const dispatchOf = async (
  environment: CliEnvironment,
  session: Session,
  files: ProgramSource,
  runId: string | undefined,
): Promise<{ scope: RunScope; dispatch: Dispatch | undefined }> => {
  const programScope = {
    projectId: files.contract.projectId,
    programId: files.contract.programId,
  };
  if (runId !== undefined) {
    const scope = { ...programScope, runId: runId as never };
    return { scope, dispatch: await session.stores.dispatches.get(scope) };
  }
  const runs = (await session.stores.runs.listByProgram(programScope)).items;
  for (const run of [...runs].reverse()) {
    if (run.location !== "remote") continue;
    const scope = { ...programScope, runId: run.runId };
    const dispatch = await session.stores.dispatches.get(scope);
    if (dispatch !== undefined) return { scope, dispatch };
  }
  environment.err(`program ${files.contract.programId} has no remote run; name one with --run`);
  return {
    scope: { ...programScope, runId: "" as never },
    dispatch: undefined,
  };
};

/** An environment fault's cause, and the fault side by side when the events were read. */
export const environmentFaultLines = (
  dispatch: Dispatch,
  fault: EnvironmentFaultPayload | undefined,
): string[] => {
  if (dispatch.failure?.code !== "environment_fault") return [];
  return [
    "  cause: the machine, not the project. A gate green in the reference audit on your laptop " +
      "failed on the machine; nothing was repaired and nothing in the project was changed.",
    ...(fault === undefined
      ? []
      : renderEnvironmentFault(fault).map((line) => (line === "" ? "" : `    ${line}`))),
  ];
};

/** Seconds as the status line says them: minutes under an hour, else hours to a tenth. */
const clock = (seconds: number): string =>
  seconds < 3600 ? `${Math.round(seconds / 60)} min` : `${(seconds / 3600).toFixed(1)} h`;

/**
 * How far the run is through its wall clock (2026-10-21), when it is known:
 * the dispatch records the ceiling it was made under, and `remote status`
 * works it out for a dispatch from before that was recorded. At hour 22 of 24
 * the hours left are what the operator wants, not the dollars at the ceiling.
 */
const ceilingClause = (spend: Dispatch["spend"], ceilingSeconds: number | undefined): string => {
  if (ceilingSeconds === undefined) return "";
  const left = Math.max(0, ceilingSeconds - spend.meteredSeconds);
  return (
    ` (${clock(spend.meteredSeconds)} of the ${clock(ceilingSeconds)} wall clock; ` +
    `${left === 0 ? "none" : clock(left)} left)`
  );
};

/** The runner's latest progress (P16 S-03), in one line: stage, detail and verdict. */
const progressLine = (progress: NonNullable<Dispatch["progress"]>): string =>
  `  progress: ${progress.stage} (${STAGE_WORDS[progress.stage]})` +
  (progress.detail === undefined ? "" : `: ${progress.detail}`) +
  (progress.verdict === undefined ? "" : `; verdict ${progress.verdict}`);

/**
 * What `remote status` prints: the machine, its spend, and why it failed when
 * it did. An environment fault (P16 D-07) is said as the cause it is, and,
 * when the run's `environment.fault` events could be read, shown side by side:
 * each gate, both verdicts, both Nodes and the last of both outputs.
 */
export const describeDispatch = (
  dispatch: Dispatch,
  fault?: EnvironmentFaultPayload | undefined,
  ceilingSeconds: number | undefined = dispatch.spend.ceilingSeconds,
): string[] => {
  const lines = [
    `run ${dispatch.runId}: ${dispatch.status}, generation ${dispatch.generation}, ` +
      `${dispatch.tier} (${dispatch.instanceType}) at $${dispatch.usdPerHour.toFixed(4)}/h`,
    `  machine ${dispatch.instanceId ?? "none yet"}${dispatch.availabilityZone === undefined ? "" : ` in ${dispatch.availabilityZone}`}, ` +
      `volume ${dispatch.volumeId ?? "none yet"}, image ${dispatch.amiVersion}`,
    `  metered ${Math.round(dispatch.spend.meteredSeconds / 60)} min, $${dispatch.spend.meteredUsd.toFixed(2)} of an estimated $${dispatch.spend.estimatedUsd.toFixed(2)}` +
      ceilingClause(dispatch.spend, ceilingSeconds) +
      (dispatch.leaseExpiresAt === undefined ? "" : `; lease to ${dispatch.leaseExpiresAt}`),
  ];
  for (const attempt of dispatch.attempts) {
    lines.push(
      `  attempt ${attempt.generation} (${attempt.reason}) from ${attempt.startedAt}${attempt.endedAt === undefined ? "" : ` to ${attempt.endedAt}`}`,
    );
  }
  if (dispatch.progress !== undefined) lines.push(progressLine(dispatch.progress));
  if (dispatch.capacityWait !== undefined) {
    const wait = dispatch.capacityWait;
    lines.push(
      `  waiting for EC2 capacity since ${wait.since} (${wait.attempts} attempt${wait.attempts === 1 ? "" : "s"}); next try at ${wait.nextAttemptAt}, giving up ${Math.round(CAPACITY_WAIT_MS / 60_000)} minutes after the first`,
      `  last refusal: ${wait.lastRefusal}`,
    );
  }
  const publication = publicationStateOf(dispatch.publication);
  if (dispatch.publication.head !== undefined)
    lines.push(`  published ${dispatch.publication.head}`);
  if (publication.kind === "blocked") {
    const count = publication.unpublished.length;
    lines.push(
      `  publication blocked: ${publication.blocked}`,
      `  NOT ON GITHUB: ${count} landing${count === 1 ? "" : "s"} of this run; once the cause is fixed, \`nightshift land <program>\` publishes them`,
    );
  } else if (publication.kind === "pending") {
    const count = publication.unpublished.length;
    lines.push(`  publishing: ${count} landing${count === 1 ? "" : "s"} waiting for the publisher`);
  }
  if (dispatch.failure !== undefined)
    lines.push(`  failure ${dispatch.failure.code}: ${dispatch.failure.message}`);
  lines.push(...environmentFaultLines(dispatch, fault));
  if (dispatch.cleanup.snapshotId !== undefined) {
    lines.push(
      `  snapshot ${dispatch.cleanup.snapshotId}${dispatch.cleanup.volumeDeleted ? ", volume deleted" : ""}`,
    );
  }
  for (const failure of dispatch.cleanup.failures) lines.push(`  cleanup: ${failure}`);
  return lines;
};

export interface RemoteOptions {
  readonly id: string;
  readonly repo?: string;
  readonly run?: string;
  /** `remote status --watch`: stay attached, as `run --remote` does (P16 S-03). */
  readonly watch?: boolean;
}

const openFor = async (environment: CliEnvironment, options: RemoteOptions) => {
  const repoPath = resolveFrom(environment.cwd, options.repo ?? environment.cwd);
  const session = await openSession(environment);
  const files = await findProgram(environment, session, {
    repoPath,
    name: options.id,
    use: "latest",
  });
  return { files, session };
};

export const remoteStatus = async (
  environment: CliEnvironment,
  options: RemoteOptions,
): Promise<number> => {
  const { files, session } = await openFor(environment, options);
  const { scope, dispatch } = await dispatchOf(environment, session, files, options.run);
  if (dispatch === undefined) return 1;
  if (options.watch === true)
    return watchDispatch(environment, session, { program: options.id, scope });
  const fault =
    dispatch.failure?.code === "environment_fault"
      ? await environmentFaultOfRun(session, scope)
      : undefined;
  for (const line of describeDispatch(dispatch, fault, await ceilingOf(session, files, dispatch)))
    environment.out(line);
  return 0;
};

/**
 * The wall clock the run is held to: the one the dispatch recorded, else the
 * one the plane would enforce, worked out as the plane does (the contract's
 * `maxWallClockSeconds` capped by the org's ceiling), for a dispatch from
 * before it was recorded (2026-10-21). Unknown when the org's config cannot be read.
 */
export const ceilingOf = async (
  session: Session,
  files: Pick<ProgramSource, "contract">,
  dispatch: Dispatch,
): Promise<number | undefined> => {
  if (dispatch.spend.ceilingSeconds !== undefined) return dispatch.spend.ceilingSeconds;
  try {
    const orgId = await orgOf(session, dispatch.projectId);
    const orgConfig = OrgConfigSchema.parse(
      await send(session.transport, {
        method: "GET",
        path: routes.orgConfig(orgId as never),
      }),
    );
    const ceilings = orgConfig.compute ?? DEFAULT_COMPUTE_CEILINGS;
    return Math.round(runHoursOf(files.contract.costPolicy.maxWallClockSeconds, ceilings) * 3600);
  } catch {
    return undefined;
  }
};

/**
 * The run's environment fault, from its events, for `remote status` to show
 * side by side; `undefined` when there is none or they cannot be read, and the
 * dispatch's own failure message says the cause either way.
 */
export const environmentFaultOfRun = async (
  session: Pick<Session, "stores">,
  scope: RunScope,
): Promise<EnvironmentFaultPayload | undefined> => {
  try {
    const events: Event[] = [];
    let cursor: string | undefined;
    do {
      const page = await session.stores.events.listByRun(
        scope,
        cursor === undefined ? {} : { cursor },
      );
      events.push(...page.items);
      cursor = page.cursor;
    } while (cursor !== undefined);
    return environmentFaultOf(events);
  } catch {
    return undefined;
  }
};

const post = async (
  environment: CliEnvironment,
  options: RemoteOptions,
  verb: "pause" | "cancel" | "resume",
): Promise<number> => {
  const { files, session } = await openFor(environment, options);
  const { scope, dispatch } = await dispatchOf(environment, session, files, options.run);
  if (dispatch === undefined) return 1;
  try {
    const next = DispatchSchema.parse(
      await send(session.transport, {
        method: "POST",
        path:
          verb === "pause"
            ? routes.dispatchPause(scope)
            : verb === "cancel"
              ? routes.dispatchCancel(scope)
              : routes.dispatchResume(scope),
      }),
    );
    for (const line of describeDispatch(next, undefined, await ceilingOf(session, files, next)))
      environment.out(line);
    if (verb === "pause") {
      environment.out(
        `paused: run ${next.runId} is kept. \`nightshift remote resume ${options.id}\` takes it up again; ` +
          `\`nightshift remote cancel ${options.id}\` ends it.`,
      );
    } else if (verb === "cancel") {
      const run = await session.stores.runs.get(scope, scope.runId);
      environment.out(
        run !== undefined && isRunTerminal(run.status)
          ? `run ${next.runId} ended ${run.status}. \`nightshift run ${options.id}\` starts the program again ` +
              "and continues what this run left unlanded."
          : `run ${next.runId} ends cancelled once its machine has stopped.`,
      );
    }
    return 0;
  } catch (error) {
    if (error instanceof ControlPlaneError) {
      environment.err(`${verb} refused: ${error.message}`);
      return 1;
    }
    throw error;
  }
};

/** Stops the machine and keeps the run, for `remote resume`. */
export const remotePause = (environment: CliEnvironment, options: RemoteOptions) =>
  post(environment, options, "pause");
/** Ends the run: its machine stops, and the run ends `cancelled` once it has. */
export const remoteCancel = (environment: CliEnvironment, options: RemoteOptions) =>
  post(environment, options, "cancel");
export const remoteResume = (environment: CliEnvironment, options: RemoteOptions) =>
  post(environment, options, "resume");
