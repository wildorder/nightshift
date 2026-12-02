/**
 * The project line, end to end and offline (Pipkin M1b, S-04; S-02).
 *
 * Real pieces, all on localhost: the control plane's handler over the memory
 * stores, the publisher (`publishAll` queues a landed range on the line and
 * starts a run of the line program; `publishLine` moves the line) pushing to a
 * real smart-HTTP git server that stands in for GitHub, and the line owner
 * (`runLineOwner`, booted by `runRunner` as a line run's machine is) over a fake
 * machine. The owner is the engine of its run: it reaches the line routes with
 * the run's engine token, heartbeats the run's dispatch, and sits in the run's
 * root seat as the composer's orchestrator Agent. A range that conflicts is an
 * ordinary engine repair job on the line's run, worked by a fake harness (the
 * one thing that is not real): the engine examines it, integrates it, and the
 * composer composes and pushes it, while the line goes on composing other
 * ranges and holds only the ones that touch the repair's paths.
 *
 * One stand-in is worth naming. The machine's `exec` swaps GitHub's clone URL
 * for the local server's, as the machine would reach GitHub.
 */
import { execFile, execFileSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type ApiDeps, handleRequest } from "@nightshift/api";
import {
  encodeTestPrincipal,
  type GitHttpServer,
  type LocalControlPlane,
  type PublisherDeps,
  publishAll,
  publishLine,
  publishPromotion,
  smartHttpRemote,
  startGitHttpServer,
  startLocalControlPlane,
} from "@nightshift/api/testing";
import { describeLine } from "@nightshift/cli";
import {
  DEFAULT_COMPUTE_CEILINGS,
  DEFAULT_EXAMINATION_POLICY,
  DEFAULT_ROUTING_POLICY,
  type Dispatch,
  ExaminationSchema,
  type HeartbeatBody,
  HeartbeatResponseSchema,
  type LineRecord,
  LineViewSchema,
  NIGHTSHIFT_CONFIG_FILE,
  type OrgId,
  TakeLineBatchResponseSchema,
} from "@nightshift/contracts";
import {
  beginReplacement,
  type Clock,
  createCountingIdGenerator,
  createFixtures,
  createUlidIdGenerator,
  type Fixtures,
  type GitHubAppClient,
  gatherReport,
  leaseLost,
  lineProgramId,
  makeDispatch,
  makeMembership,
  makePlanDraft,
  makePlanDraftVersion,
  makeProgramContract,
  makeProject,
  makeRun,
  nextUserId,
  nowIso,
  recordIntent,
  renderReport,
  systemClock,
  transitionDispatch,
} from "@nightshift/core";
import {
  completeJob,
  createEventOutbox,
  EXAMINATION_CONTEXT_ENV,
  type ExaminationContext,
  failJob,
  nodeGitRunner,
} from "@nightshift/execution";
import type { HarnessExit, HarnessStartInput } from "@nightshift/harness";
import {
  createRunnerLog,
  LINE_TAG,
  type LineRunnerPlane,
  type Machine,
  type Runtime,
  runLineOwner,
  runnerLogRecorder,
  runRunner,
} from "@nightshift/mcp";
import {
  createFetchTransport,
  createHttpArtifactBodyStore,
  createHttpExecutionTokenMinter,
  createHttpStores,
  routes,
  staticTokenProvider,
} from "@nightshift/persistence/http";
import { createInMemoryStores, type InMemoryStores } from "@nightshift/persistence/memory";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createFakeHarness, type ScriptContext } from "../execution/fake-harness.js";
import { localPathsIn } from "../execution/world.js";
import { type PromotionFake, promotionFake } from "./promotion-fake.js";

const START = Date.parse("2026-10-27T12:00:00.000Z");
/** The repository's default branch at the stand-in GitHub. */
const DEFAULT_BRANCH = "main";
const OWN_LINE = "nightshift/develop";
/** The line branch under test: a branch of its own, or (for a nested suite) the default branch. */
let LINE = OWN_LINE;
let LINE_REF = `refs/heads/${LINE}`;
const useLine = (branch: string): void => {
  LINE = branch;
  LINE_REF = `refs/heads/${branch}`;
};
/** The branch the line under test promotes to, when it names one. */
let PROMOTE_TO: string | undefined;
/** The programs whose contract holds at the line's door (`lineEntry: "hold"`). */
let HOLDING: ReadonlySet<"a" | "b"> = new Set();
const REPOSITORY = "https://github.com/wildorder/fixture";
const GITHUB_TOKEN = "gh-read-token";
const IDLE_SECONDS = 3;
/** How much faster than real time the plane's clock runs. */
const SPEED = 100;

const git = (cwd: string, ...args: string[]): string =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ).trim();

// --- the git server standing in for GitHub ------------------------------------------------

interface Origin {
  readonly root: string;
  readonly work: string;
  readonly server: GitHttpServer;
  readonly bare: string;
  /** Commits on the work repository: the base, and each program's landings. */
  readonly commits: Record<"base" | "a1" | "b1" | "a2" | "b2" | "b3", string>;
  /** The line pushes the git server took. */
  readonly linePushes: string[];
  refOf(ref: string): string | undefined;
  show(ref: string, file: string): string;
  isAncestor(ancestor: string, of: string): boolean;
  packOf(head: string, exclude: string): Uint8Array;
}

const makeOrigin = async (config: object): Promise<Origin> => {
  const root = mkdtempSync(join(tmpdir(), "nightshift-line-e2e-"));
  const bare = join(root, "line.git");
  git(root, "init", "-q", "--bare", "-b", "main", "line.git");
  git(bare, "config", "http.receivepack", "true");
  const work = join(root, "work");
  mkdirSync(work);
  git(work, "init", "-q", "-b", "main");
  const commit = (files: Record<string, string>, message: string): string => {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(work, name)), { recursive: true });
      writeFileSync(join(work, name), text);
    }
    git(work, "add", "-A");
    git(work, "commit", "-q", "-m", message);
    return git(work, "rev-parse", "HEAD");
  };
  // shared.txt is long enough that edits at its two ends never conflict with each other.
  const shared = (first: string, last: string): string =>
    [first, "l2", "l3", "l4", "l5", "l6", "l7", "l8", last].join("\n").concat("\n");
  const base = commit(
    {
      [NIGHTSHIFT_CONFIG_FILE]: JSON.stringify(config),
      "shared.txt": shared("l1", "l9"),
    },
    "base",
  );
  git(work, "checkout", "-q", "-b", "program/a");
  const a1 = commit({ "a.txt": "a\n" }, "program a: a.txt");
  git(work, "checkout", "-q", "-b", "program/b", "main");
  const b1 = commit(
    { "b.txt": "b\n", "shared.txt": shared("from b", "l9") },
    "program b: b.txt and the top of shared",
  );
  const b2 = commit({ "c.txt": "c\n" }, "program b: c.txt");
  const b3 = commit({ "shared.txt": shared("from b", "b3 line") }, "program b: the end of shared");
  git(work, "checkout", "-q", "program/a");
  const a2 = commit(
    { "shared.txt": shared("from a", "l9"), "a2.txt": "a2\n" },
    "program a: the top of shared and a2.txt",
  );
  for (const ref of ["main", LINE, "program/a", "program/b"]) {
    git(work, "push", "-q", bare, `${base}:refs/heads/${ref}`);
  }
  const linePushes: string[] = [];
  const refOf = (ref: string): string | undefined => {
    try {
      return git(bare, "rev-parse", "--verify", "-q", ref);
    } catch {
      return undefined;
    }
  };
  return {
    root,
    work,
    bare,
    server: await startGitHttpServer(root),
    commits: { base, a1, b1, a2, b2, b3 },
    linePushes,
    refOf,
    show: (ref, file) => git(bare, "show", `${ref}:${file}`),
    isAncestor: (ancestor, of) => {
      try {
        git(bare, "merge-base", "--is-ancestor", ancestor, of);
        return true;
      } catch {
        return false;
      }
    },
    packOf: (head, exclude) =>
      new Uint8Array(
        execFileSync("git", ["pack-objects", "--revs", "--stdout", "--quiet"], {
          cwd: work,
          input: `${head}\n^${exclude}\n`,
          maxBuffer: 64 * 1024 * 1024,
        }),
      ),
  };
};

// --- the control plane --------------------------------------------------------------------

interface Plane {
  readonly stores: InMemoryStores;
  readonly deps: ApiDeps;
  readonly clock: Clock & { at: number };
  readonly orgId: OrgId;
  /** Program fixtures by name; both belong to one project. */
  readonly programs: Record<"a" | "b", Fixtures>;
  readonly publisher: PublisherDeps;
  /** The runs the plane was asked to bring a machine up for, by run id and generation. */
  readonly provisioned: { runId: string; generation: number }[];
  readonly bundles: Map<string, Uint8Array>;
  readonly projectId: Fixtures["scope"]["projectId"];
  /** The stand-in for GitHub's pull requests, when the line promotes. */
  readonly promotion: PromotionFake | undefined;
  readonly intents: Map<string, number>;
  land(name: "a" | "b", head: string, predecessor: string): Promise<void>;
  /** The line program's one run, and its dispatch. */
  lineRun(): Promise<{ readonly runId: string; readonly dispatch: Dispatch }>;
  /** The line program's runs. */
  lineRuns(): Promise<readonly { readonly runId: string; readonly status: string }[]>;
  lineRecord(): Promise<LineRecord>;
  /** The newest run of the line program, and its dispatch. */
  latestLineRun(): Promise<{ readonly runId: string; readonly dispatch: Dispatch }>;
  /** While `reason` is set the git server refuses every push to the line; `attempts` counts them. */
  readonly refusal: { reason: string | undefined; attempts: number };
}

const makePlane = async (origin: Origin): Promise<Plane> => {
  const stores = createInMemoryStores();
  // Plane time is real time run SPEED times faster, from START: every actor
  // reads one clock that moves on its own, so concurrent sleepers never move it
  // for each other and a slow host cannot make time race ahead of the work.
  // Setting `at` jumps it, as a lost machine's lease is waited out.
  const began = Date.now();
  let offset = 0;
  const clock = {
    now: () => START + (Date.now() - began) * SPEED + offset,
    get at(): number {
      return clock.now();
    },
    set at(value: number) {
      offset += value - clock.now();
    },
  };
  const a = createFixtures();
  // The second program is another program of the same project.
  const b: Fixtures = {
    ...a,
    scope: { ...a.scope, programId: a.ids.next("prog"), runId: a.ids.next("run") },
  };
  const programs = { a, b };
  const orgId = a.ids.next("org") as OrgId;
  await stores.memberships.put(makeMembership(nextUserId(a), orgId));
  await stores.projects.put(makeProject(a, { orgId }));
  await stores.orgConfigs.put({
    schemaVersion: 1,
    orgId,
    routingPolicy: DEFAULT_ROUTING_POLICY,
    examinationPolicy: DEFAULT_EXAMINATION_POLICY,
    installations: [
      {
        installationId: 166952409,
        account: "wildorder",
        repositories: ["wildorder/fixture"],
        recordedAt: "2026-10-27T11:00:00.000Z",
      },
    ],
    // The two program runs are live beside the line's: room for a third.
    compute: { ...DEFAULT_COMPUTE_CEILINGS, maxConcurrentRuns: 3 },
    version: 1,
    updatedAt: "2026-10-27T11:00:00.000Z",
  });
  const branches = { a: "program/a", b: "program/b" } as const;
  for (const name of ["a", "b"] as const) {
    const f = programs[name];
    // A run publishes its report under its plan draft's name.
    await stores.planDrafts.appendVersion(makePlanDraftVersion(f), () =>
      makePlanDraft(f, { name: `p-${name}` }),
    );
    await stores.programContracts.put(
      makeProgramContract(f, {
        repository: { url: REPOSITORY, baseBranch: LINE, programBranch: branches[name] },
        ...(HOLDING.has(name) ? { lineEntry: "hold" as const } : {}),
        line: {
          branch: LINE,
          ...(PROMOTE_TO === undefined ? {} : { promote: { to: PROMOTE_TO } }),
        },
        // The line program inherits these: a repair runs the gate below and is examined.
        scope: { includes: ["**"], excludes: [], forbiddenActions: [] },
        verification: [{ id: "ok", command: 'node -e "process.exit(0)"' }],
        modelPolicy: {
          allowedProviders: ["anthropic", "openai"],
          allowedModels: [],
          forbiddenModels: [],
        },
      }),
    );
    // A dispatch is stored while its run is pending; the run then starts.
    await stores.runs.put(makeRun(f, { status: "pending", location: "remote" }));
    await stores.dispatches.put(makeDispatch(f, { status: "running", instanceId: "i-run" }));
    await stores.runs.put(makeRun(f, { status: "running", location: "remote" }));
  }

  const bundles = new Map<string, Uint8Array>();
  const provisioned: { runId: string; generation: number }[] = [];
  const lineKey = { projectId: a.scope.projectId, branch: LINE };
  const lineProgram = lineProgramId(a.scope.projectId, LINE);
  const at = () => new Date(clock.at).toISOString();

  /** What provisioning does for a requested (or replacement) dispatch: a machine is being made. */
  const provisionRun = async (scope: {
    projectId: typeof lineKey.projectId;
    programId: string;
    runId: string;
  }): Promise<void> => {
    const current = await stores.dispatches.get(scope as never);
    if (current === undefined) throw new Error("no dispatch to provision");
    const claimed =
      current.status === "requested" ? transitionDispatch(current, "provision", at()) : current;
    await stores.dispatches.put({
      ...claimed,
      instanceId: `i-line-${current.generation}`,
      updatedAt: at(),
    });
    provisioned.push({ runId: scope.runId, generation: current.generation });
  };

  const refusal: Plane["refusal"] = { reason: undefined, attempts: 0 };
  const counting = {
    advertise: smartHttpRemote.advertise,
    push: async (input: Parameters<typeof smartHttpRemote.push>[0]) => {
      if (input.ref === LINE_REF && refusal.reason !== undefined) {
        refusal.attempts += 1;
        return { kind: "rejected" as const, reason: refusal.reason };
      }
      if (input.ref === LINE_REF) origin.linePushes.push(input.newOid);
      return smartHttpRemote.push(input);
    },
  };

  const deps: ApiDeps = {
    stores,
    clock,
    github: {
      readToken: async () => ({ token: GITHUB_TOKEN, expiresAt: at() }),
      // The refs of the git server standing in for GitHub.
      branchHead: async (_installationId: number, _repository: string, branch: string) =>
        origin.refOf(`refs/heads/${branch}`),
      defaultBranch: async () => DEFAULT_BRANCH,
    } as unknown as GitHubAppClient,
    dispatcher: {
      provision: provisionRun,
      publishLine: async (target) => {
        await publishLine(publisher, target);
      },
    },
    uploads: {
      sign: async () => {
        throw new Error("not used");
      },
      signKey: async (key, contentType) => ({
        uri: `s3://bucket/${key}`,
        uploadUrl: `https://bucket.invalid/${key}?sig=1`,
        key,
        contentType,
        expiresAt: at(),
      }),
    },
  };
  const promotion =
    PROMOTE_TO === undefined ? undefined : promotionFake(origin.bare, "wildorder/fixture");
  const publisher: PublisherDeps = {
    stores,
    clock,
    github: {
      writeToken: async () => ({ token: "ghs_write", expiresAt: at() }),
      branchHead: async (_installationId: number, _repository: string, branch: string) =>
        origin.refOf(`refs/heads/${branch}`),
    },
    ...(promotion === undefined ? {} : { promotions: promotion.client }),
    bundles: {
      get: async (key) => {
        const found = bundles.get(key);
        if (found === undefined) throw new Error(`no bundle ${key}`);
        return found;
      },
    },
    remote: counting,
    remoteUrlOf: () => `${origin.server.url}/line.git`,
    // Landing a range starts a run of the line program, through the same admission as any dispatch.
    plane: deps,
  };

  const intents = new Map<string, number>();
  const land: Plane["land"] = async (name, head, predecessor) => {
    const f = programs[name];
    const key = `${f.scope.runId}/${head}.pack`;
    bundles.set(key, origin.packOf(head, predecessor));
    const dispatch = await stores.dispatches.get(f.scope);
    if (dispatch === undefined) throw new Error("no run dispatch");
    const { dispatch: next } = recordIntent(
      dispatch,
      { head: head as never, expectedPredecessor: predecessor as never, bundleKey: key },
      at(),
    );
    await stores.dispatches.put(next);
    const counts = await publishAll(publisher, f.scope);
    intents.set(head, counts.published ?? 0);
  };

  return {
    stores,
    deps,
    clock,
    orgId,
    programs,
    publisher,
    provisioned,
    bundles,
    projectId: a.scope.projectId,
    promotion,
    intents,
    refusal,
    land,
    lineRuns: async () =>
      (
        await stores.runs.listByProgram({ projectId: lineKey.projectId, programId: lineProgram })
      ).items.map((run) => ({ runId: run.runId, status: run.status })),
    latestLineRun: async () => {
      const run = (
        await stores.runs.listByProgram({ projectId: lineKey.projectId, programId: lineProgram })
      ).items.at(-1);
      if (run === undefined) throw new Error("the line program has no run");
      const dispatch = await stores.dispatches.get({
        projectId: lineKey.projectId,
        programId: lineProgram,
        runId: run.runId,
      });
      if (dispatch === undefined) throw new Error("no line dispatch");
      return { runId: run.runId, dispatch };
    },
    lineRun: async () => {
      const runs = (
        await stores.runs.listByProgram({ projectId: lineKey.projectId, programId: lineProgram })
      ).items;
      const run = runs.at(-1);
      if (run === undefined || runs.length !== 1) {
        throw new Error(`the line program has ${runs.length} runs, not one`);
      }
      const dispatch = await stores.dispatches.get({
        projectId: lineKey.projectId,
        programId: lineProgram,
        runId: run.runId,
      });
      if (dispatch === undefined) throw new Error("no line dispatch");
      return { runId: run.runId, dispatch };
    },
    lineRecord: async () => {
      const found = await stores.lines.get(lineKey.projectId, lineKey.branch);
      if (found === undefined) throw new Error("no line record");
      return found;
    },
  };
};

/**
 * The owner's view of the plane (`LineRunnerPlane`), through the real handler as
 * the machine's HTTP adapter reaches it: the line routes and the run's dispatch
 * heartbeat, under the run's engine token, bound to the dispatch's generation.
 */
const planeFor = (
  plane: Plane,
  run: { readonly runId: string; readonly dispatch: Dispatch },
  generation: number,
  hooks: {
    readonly bundleUploadUrl?: () => void;
    readonly afterSettle?: (settled: { batchId: string; pushed: boolean }) => Promise<void>;
  } = {},
): LineRunnerPlane & { readonly settles: { batchId: string; generation: number }[] } => {
  const programId = lineProgramId(plane.projectId, LINE);
  const scope = { projectId: plane.projectId, programId, runId: run.runId as never };
  const base = `/projects/${plane.projectId}/line`;
  const call = async (
    method: string,
    path: string,
    query: Record<string, string>,
    body?: unknown,
  ) => {
    const stored = await plane.stores.runs.get(scope, scope.runId);
    const response = await handleRequest(plane.deps, {
      method,
      path,
      query,
      body,
      principal: {
        kind: "execution",
        ...scope,
        nodeId: stored?.rootNodeId,
        agentId: run.dispatch.engineAgentId,
        role: "engine",
        generation,
      } as never,
    });
    if (response.status >= 400) {
      throw new Error(`${method} ${path}: ${response.status} ${JSON.stringify(response.body)}`);
    }
    return response.body;
  };
  const line = (method: string, tail: string, body?: unknown) =>
    call(method, `${base}${tail}`, { branch: LINE }, body);
  const settles: { batchId: string; generation: number }[] = [];
  return {
    settles,
    line: async () => LineViewSchema.parse(await line("GET", "")),
    dispatch: () => plane.stores.dispatches.get(scope),
    takeBatch: async (release) =>
      TakeLineBatchResponseSchema.parse(
        await line("POST", "/batch", { generation, ...(release === undefined ? {} : { release }) }),
      ).batch,
    settle: async (body) => {
      await line("POST", "/settle", body);
      settles.push({ batchId: body.batchId, generation });
      await hooks.afterSettle?.({ batchId: body.batchId, pushed: body.push !== undefined });
    },
    attempt: async (body) => {
      await line("POST", "/attempt", { generation, ...body });
    },
    revertAttempt: async (body) => {
      await line("POST", "/revert-attempt", { generation, ...body });
    },
    heartbeat: async (body: HeartbeatBody) =>
      HeartbeatResponseSchema.parse(await call("POST", routes.dispatchHeartbeat(scope), {}, body)),
    bundleUploadUrl: async (id) => {
      hooks.bundleUploadUrl?.();
      const signed = (await line("POST", "/bundle-upload-url", { generation, id })) as {
        uploadUrl: string;
        key: string;
        contentType: string;
      };
      return { uploadUrl: signed.uploadUrl, key: signed.key, contentType: signed.contentType };
    },
  };
};

// --- the machine --------------------------------------------------------------------------

const ok = (stdout = "") => ({ exitCode: 0, stdout, stderr: "" });
const fail = (stderr = "no") => ({ exitCode: 1, stdout: "", stderr });

/** Runs the commands that touch the real checkout; answers the rest (mounts, SSM, the sampler). */
const REAL = new Set(["git", "env", "mkdir"]);

const lineMachine = (
  plane: Plane,
  origin: Origin,
  runId: string,
  generation: number,
): Machine & { readonly commands: string[] } => {
  const commands: string[] = [];
  const files = new Map<string, string>();
  const tags: Record<string, string> = {
    [LINE_TAG]: LINE,
    "nightshift-project": plane.projectId,
    "nightshift-program": lineProgramId(plane.projectId, LINE),
    "nightshift-run": runId,
    "nightshift-generation": String(generation),
    "nightshift-stage": "dev",
    "nightshift-api": "https://api.dev.nightshift.invalid",
  };
  const github = `${REPOSITORY}.git`;
  const local = `${origin.server.url}/line.git`;
  const IMDS = "http://169.254.169.254";
  let parameterPresent = true;
  return {
    commands,
    exec: async (file, args) => {
      commands.push([file, ...args].join(" "));
      if (REAL.has(file)) {
        // The machine reaches GitHub; here that is the local server.
        const routed = args.map((arg) => (arg === github ? local : arg));
        return new Promise((resolve) => {
          execFile(file, routed, { maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
            const code = (error as { code?: unknown } | null)?.code;
            resolve({
              exitCode: error === null ? 0 : typeof code === "number" ? code : 1,
              stdout: String(stdout),
              stderr: String(stderr),
            });
          });
        });
      }
      if (file === "mv" && args[0] === "-f") {
        const value = files.get(args[1] ?? "");
        if (value === undefined) return fail("missing source");
        files.set(args[2] ?? "", value);
        files.delete(args[1] ?? "");
        return ok();
      }
      if (file === "aws" && args[1] === "get-parameter") {
        return parameterPresent ? ok("eyJ.first.token\n") : fail("ParameterNotFound");
      }
      if (file === "aws" && args[1] === "delete-parameter") {
        parameterPresent = false;
        return ok();
      }
      if (file === "findmnt") return fail();
      if (file === "df") return ok("Use%\n 12%\n");
      return ok();
    },
    readFile: async (path) => files.get(path),
    writeFile: async (path, text) => {
      files.set(path, text);
    },
    http: async (method, url, headers) => {
      if (method === "PUT" && url === `${IMDS}/latest/api/token`) {
        return { status: 200, text: "imds-token" };
      }
      if (headers["X-aws-ec2-metadata-token"] !== "imds-token") return { status: 401, text: "" };
      const path = url.slice(`${IMDS}/latest/meta-data/`.length);
      if (path === "instance-id") return { status: 200, text: `i-line-${generation}` };
      const tag = tags[path.replace("tags/instance/", "")];
      return tag === undefined ? { status: 404, text: "" } : { status: 200, text: tag };
    },
    // One clock for the machine and the plane: a sleep waits its plane time.
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms / SPEED)),
    now: () => plane.clock.at,
  };
};

// --- running an owner ---------------------------------------------------------------------

const CONFIG = (projectId: string) => ({
  schemaVersion: 1,
  projectId,
  contextDocs: [],
  verification: [{ id: "ok", command: 'node -e "process.exit(0)"' }],
  modelPolicy: { allowedProviders: ["anthropic"], allowedModels: [], forbiddenModels: [] },
  delegationLimits: { maxDepth: 2, maxConcurrency: 2 },
  costPolicy: {},
});

let origin: Origin;
let plane: Plane;
let workspace: string;
beforeEach(async () => {
  const probe = createFixtures();
  origin = await makeOrigin(CONFIG(probe.scope.projectId));
  plane = await makePlane(origin);
  workspace = join(origin.root, "workspace");
  mkdirSync(workspace);
});
afterEach(async () => {
  await origin.server.close();
  rmSync(origin.root, { recursive: true, force: true });
});

// --- the fake repair worker ---------------------------------------------------------------

/** What the fake harness's worker does for a repair: it is told the objective, and answers `done` or its own words. */
type RepairWorker = (context: {
  readonly worktree: string;
  readonly objective: string;
}) => Promise<"done" | string>;

const MARKERS = /^(<<<<<<<|=======|>>>>>>>)/m;

/** Writes the whole of shared.txt, resolving the conflict at its top. */
const resolveShared = (worktree: string): void => {
  const file = join(worktree, "shared.txt");
  const text = readFileSync(file, "utf8");
  if (!MARKERS.test(text)) throw new Error("shared.txt carries no conflict markers");
  writeFileSync(
    file,
    ["from a and b", "l2", "l3", "l4", "l5", "l6", "l7", "l8", "l9"].join("\n").concat("\n"),
  );
};

const mcpLaunch = (identity: {
  readonly role: string;
  readonly executionToken: string;
  readonly extraEnv?: Readonly<Record<string, string>>;
}) => ({
  name: "nightshift",
  command: process.execPath,
  args: ["--version"],
  env: {
    ...identity.extraEnv,
    NIGHTSHIFT_ROLE: identity.role,
    NIGHTSHIFT_EXECUTION_TOKEN: identity.executionToken,
  },
});

/** The examiner finds nothing, recording its examination under its own token. */
const examine = async (cp: LocalControlPlane, input: HarnessStartInput): Promise<HarnessExit> => {
  const context = JSON.parse(input.mcp?.env[EXAMINATION_CONTEXT_ENV] ?? "{}") as ExaminationContext;
  const stores = createHttpStores({
    transport: createFetchTransport({
      endpoint: cp.url,
      tokens: staticTokenProvider(input.mcp?.env.NIGHTSHIFT_EXECUTION_TOKEN ?? ""),
    }),
  });
  await stores.examinations.put(
    ExaminationSchema.parse({
      schemaVersion: 1,
      projectId: input.node.projectId,
      programId: input.node.programId,
      runId: input.node.runId,
      examinationId: context.examinationId,
      executionNodeId: input.node.executionNodeId,
      verificationId: context.verificationId,
      commitSha: context.commitSha,
      patchId: context.patchId,
      implementerAgentId: context.implementerAgentId,
      examinerAgentId: input.agent.agentId,
      examinerRoute: context.examinerRoute,
      requiredByRisk: context.requiredByRisk,
      blocking: context.blocking,
      fixAttempt: context.fixAttempt,
      questions: context.questions,
      outcome: "passed",
      findings: [],
      createdAt: nowIso(systemClock),
    }),
  );
  return { kind: "completed" };
};

/**
 * The line run's runtime, as `createRuntime` makes one for a machine's engine but
 * over the loopback plane on the memory stores, with the fake harness for the
 * one thing that is not real: a worker's model.
 */
const engineRuntime = (
  cp: LocalControlPlane,
  token: string,
  stateDir: string,
  worker: RepairWorker,
  seen: { readonly objectives: string[] },
): Runtime => {
  const transport = createFetchTransport({ endpoint: cp.url, tokens: staticTokenProvider(token) });
  const ids = createUlidIdGenerator();
  const harness = createFakeHarness({
    script: async (context: ScriptContext) => {
      if (context.input.agent.role === "examiner") return examine(cp, context.input);
      seen.objectives.push(context.input.job.objective);
      const stores = createHttpStores({
        transport: createFetchTransport({
          endpoint: cp.url,
          tokens: staticTokenProvider(context.input.mcp?.env.NIGHTSHIFT_EXECUTION_TOKEN ?? ""),
        }),
      });
      const outbox = createEventOutbox({
        events: stores.events,
        scope: context.identity.scope,
        clock: systemClock,
        ids,
        writerId: context.identity.agentId,
        initialDelayMs: 1,
      });
      const environment = { stores, clock: systemClock, git: nodeGitRunner, outbox };
      const said = await worker({
        worktree: context.worktree,
        objective: context.input.job.objective,
      });
      if (said === "done") await completeJob(environment, context.identity, "resolved it");
      else await failJob(environment, context.identity, said);
      await outbox.flush();
      return said === "done" ? { kind: "completed" } : { kind: "failed", exitCode: 1 };
    },
  });
  return {
    stores: createHttpStores({ transport }),
    bodies: createHttpArtifactBodyStore({
      transport,
      read: async (scope, artifactId) =>
        cp.bodies.get(`${scope.projectId}/${scope.programId}/${scope.runId}/${artifactId}`)?.body,
    }),
    tokens: createHttpExecutionTokenMinter({ transport }),
    harness,
    paths: localPathsIn(stateDir),
    git: nodeGitRunner,
    transport,
    ids,
    clock: systemClock,
    endpoint: cp.url,
    workerLaunch: mcpLaunch,
    workerEnvironment: (launch) => {
      const stores = createHttpStores({
        transport: createFetchTransport({
          endpoint: cp.url,
          tokens: staticTokenProvider(launch.executionToken),
        }),
      });
      return {
        stores,
        clock: systemClock,
        git: nodeGitRunner,
        outbox: createEventOutbox({
          events: stores.events,
          scope: {
            projectId: launch.projectId,
            programId: launch.programId,
            runId: launch.runId,
          } as never,
          clock: systemClock,
          ids,
          writerId: launch.agentId,
          initialDelayMs: 1,
          maxDelayMs: 4,
        }),
      };
    },
  } as Runtime;
};

// --- running an owner ---------------------------------------------------------------------

interface OwnerOptions {
  readonly hooks?: Parameters<typeof planeFor>[3];
  /** What the repair worker does; by default it resolves the conflict in shared.txt. */
  readonly worker?: RepairWorker;
  /** The empty-queue time after which the owner ends, in plane seconds. */
  readonly idleSeconds?: number;
}

/** Runs one owner generation as its machine's runner does, until the runner exits. */
const ownerFor = async (
  run: { readonly runId: string; readonly dispatch: Dispatch },
  options: OwnerOptions = {},
) => {
  const { generation } = run.dispatch;
  const linePlane = planeFor(plane, run, generation, options.hooks);
  const machine = lineMachine(plane, origin, run.runId, generation);
  const uploads = join(origin.root, "uploads");
  mkdirSync(uploads, { recursive: true });

  const programId = lineProgramId(plane.projectId, LINE);
  const scope = { projectId: plane.projectId, programId, runId: run.runId as never };
  const stored = await plane.stores.runs.get(scope, scope.runId);
  const cp = await startLocalControlPlane({
    stores: plane.stores,
    principal: { kind: "user", userId: nextUserId(plane.programs.a), activeOrg: plane.orgId },
    clock: plane.clock,
  });
  const token = encodeTestPrincipal({
    kind: "execution",
    ...scope,
    nodeId: stored?.rootNodeId,
    agentId: run.dispatch.engineAgentId,
    role: "engine",
    generation,
  } as never);
  const repairs = { objectives: [] as string[] };
  const runtime = engineRuntime(
    cp,
    token,
    join(origin.root, `state-${generation}`),
    options.worker ?? (async ({ worktree }) => (resolveShared(worktree), "done")),
    repairs,
  );

  // The runner's own log, as the runner binary keeps it: every said line is appended to a file.
  const logFile = join(origin.root, `runner-${generation}.log`);
  const runnerLog = createRunnerLog({ file: logFile, log: () => undefined });
  const code = await runRunner({
    machine,
    log: (line) => appendFileSync(logFile, `${line}\n`),
    workspace,
    device: "/dev/xvdf",
    engineUser: "engine",
    // The machine's PATH, as the runner binary passes it: steps find the toolchain where it is installed.
    ...(process.env.PATH === undefined ? {} : { inheritedPath: process.env.PATH }),
    // A line is a run: its dispatch, program and heartbeat come over the run plane.
    plane: () => ({
      dispatch: async () => linePlane.dispatch(),
      program: (scope) => plane.stores.programContracts.get(scope.projectId, scope.programId),
      planDocument: async () => {
        throw new Error("a line program has no plan document");
      },
      heartbeat: async (_scope, body) => linePlane.heartbeat(body),
      nodes: async () => [],
      jobs: async () => [],
    }),
    linePlane: () => linePlane,
    lineWork: (context) =>
      runLineOwner(context, {
        git: nodeGitRunner,
        ids: createCountingIdGenerator(5_000 + generation * 1_000),
        clock: systemClock,
        paths: { scratch: (checkout) => join(dirname(checkout), "scratch") },
        upload: async ({ url, file }) => {
          const key = new URL(url).pathname.slice(1);
          const stored = join(uploads, `${plane.bundles.size}-${generation}.pack`);
          copyFileSync(file, stored);
          plane.bundles.set(key, new Uint8Array(readFileSync(stored)));
        },
        idleSeconds: options.idleSeconds ?? IDLE_SECONDS,
        pollMs: 500,
        repairPollMs: 10,
        makeRuntime: async () => runtime,
      }),
    // Attached once the token and identity are known, before checkout; the ending uploads.
    runnerLog,
    runnerLogRecorder: (_endpoint, _tokens, scope) => runnerLogRecorder(async () => runtime, scope),
  });
  await cp.close();
  return { code, linePlane, machine, repairs };
};

/** Polls, in real time, until `check` holds. */
const until = async (what: string, check: () => boolean | Promise<boolean>): Promise<void> => {
  const deadline = Date.now() + 60_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

/** A promise and the means to settle it, for a worker the test holds back. */
const gate = () => {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
};

/** The Agent record of the line run's orchestrator seat: the composer. */
const composerOf = async (runId: string) => {
  const scope = {
    projectId: plane.projectId,
    programId: lineProgramId(plane.projectId, LINE),
    runId: runId as never,
  };
  const run = await plane.stores.runs.get(scope, scope.runId);
  const agents = (await plane.stores.agents.listByNode(scope, run?.rootNodeId as never)).filter(
    (agent) => agent.role === "orchestrator",
  );
  return { scope, agents };
};

describe("the project line, end to end", () => {
  it("repairs a conflict as an engine job while the line goes on, holds only the reserved paths, and pushes the repaired range", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    await plane.land("b", commits.b1, commits.base);
    const started = await plane.lineRun();
    expect(started.dispatch.status).toBe("provisioning");
    expect(plane.provisioned).toEqual([{ runId: started.runId, generation: 1 }]);

    // The repair worker is held back until the line has gone on without it.
    const reached = gate();
    const release = gate();
    const owner = ownerFor(started, {
      idleSeconds: 150,
      worker: async ({ worktree }) => {
        reached.open();
        await release.opened;
        resolveShared(worktree);
        return "done";
      },
    });

    // a1 and b1 are composed and pushed.
    await until(
      "the first push",
      async () => (await plane.lineRecord()).push?.status === "published",
    );
    const firstHead = origin.refOf(LINE_REF) as string;
    expect(origin.show(firstHead, "a.txt")).toBe("a");
    expect(origin.show(firstHead, "b.txt")).toBe("b");

    // a2 conflicts with b1 in shared.txt: a repair job starts, and its worker waits.
    await plane.land("a", commits.a2, commits.a1);
    await reached.opened;

    // While it runs, a range touching other files is composed and pushed ...
    await plane.land("b", commits.b2, commits.b1);
    await until("b2 to be pushed", async () => {
      const head = origin.refOf(LINE_REF);
      return head !== undefined && origin.isAncestor(commits.b2, head);
    });
    const midHead = origin.refOf(LINE_REF) as string;
    expect(origin.show(midHead, "c.txt")).toBe("c");
    expect(origin.isAncestor(commits.a2, midHead)).toBe(false);

    // ... and one touching the reserved path is held, not composed and not parked.
    await plane.land("b", commits.b3, commits.b2);
    await until("b3 to be held", async () => {
      const record = await plane.lineRecord();
      return record.held.some((entry) => entry.upTo === commits.b3);
    });
    expect((await plane.lineRecord()).parked).toEqual([]);
    expect(origin.refOf(LINE_REF)).toBe(midHead);

    release.open();
    const { code, repairs } = await owner;
    expect(code).toBe(0);

    // The pushed head holds the repaired range's whole content and the resolution ...
    const head = origin.refOf(LINE_REF) as string;
    expect(origin.show(head, "shared.txt")).toBe(
      ["from a and b", "l2", "l3", "l4", "l5", "l6", "l7", "l8", "b3 line"].join("\n"),
    );
    expect(origin.show(head, "a2.txt")).toBe("a2");
    expect(origin.isAncestor(commits.a2, head)).toBe(true);
    // ... the earlier-landed content is still on the line after the repair's push ...
    for (const kept of [commits.base, commits.a1, commits.b1, commits.b2, commits.b3]) {
      expect(origin.isAncestor(kept, head)).toBe(true);
    }
    expect(origin.show(head, "a.txt")).toBe("a");
    expect(origin.show(head, "b.txt")).toBe("b");
    expect(origin.show(head, "c.txt")).toBe("c");
    expect(origin.isAncestor(midHead, head)).toBe(true);
    expect(origin.refOf("refs/heads/main")).toBe(commits.base);

    // ... and the held range was composed after the repaired one.
    const record = await plane.lineRecord();
    expect(record.queue).toEqual([]);
    expect(record.held).toEqual([]);
    expect(record.parked).toEqual([]);
    expect(record.batch).toBeUndefined();
    expect(record.push).toMatchObject({ head, status: "published" });
    const order = (upTo: string) =>
      record.compositions.findIndex((composition) =>
        composition.ranges.some((range) => range.upTo === upTo),
      );
    expect(order(commits.b2)).toBeGreaterThanOrEqual(0);
    expect(order(commits.a2)).toBeGreaterThan(order(commits.b2));
    // The held range is released with the repaired one and merged after it.
    expect(order(commits.b3)).toBeGreaterThanOrEqual(order(commits.a2));
    const final = record.compositions[order(commits.b3)];
    const upTos = final?.ranges.map((range) => range.upTo) ?? [];
    expect(upTos.indexOf(commits.b3)).toBeGreaterThan(upTos.indexOf(commits.a2));
    const repaired = record.compositions[order(commits.a2)];
    expect(repaired?.repair).toBeDefined();
    expect(origin.linePushes.at(-1)).toBe(head);
    expect(origin.linePushes).toHaveLength(record.compositions.length);

    // The repair was an ordinary job of the line's run, with a recorded decision.
    const { dispatch, runId } = await plane.lineRun();
    const { scope, agents } = await composerOf(runId);
    const jobs = (await plane.stores.jobContracts.listByRun(scope)).items;
    expect(jobs).toHaveLength(1);
    const job = jobs[0];
    expect(job?.repair).toMatchObject({ cause: "line_conflict", gates: ["shared.txt"] });
    expect(job?.risk).toBe("high");
    expect(repaired?.repair?.jobContractId).toBe(job?.jobContractId);
    expect(repairs.objectives).toHaveLength(1);
    expect(repairs.objectives[0]).toContain("conflict markers");
    expect(repairs.objectives[0]).toContain("shared.txt");
    const nodes = (await plane.stores.executionNodes.listByRun(scope)).items;
    const repairNode = nodes.find((node) => node.jobContractId === job?.jobContractId);
    expect(repairNode?.status).toBe("integrated");
    const examinations = await plane.stores.examinations.listByNode(
      scope,
      repairNode?.executionNodeId as never,
    );
    expect(examinations.length).toBeGreaterThan(0);

    // (d) The run's events and its decision are the composer's: one orchestrator Agent record.
    expect(agents).toHaveLength(1);
    const composer = agents[0];
    expect(composer).toMatchObject({ provider: "nightshift", model: "line-composer" });
    const decisions = (await plane.stores.decisions.listByRun(scope)).items;
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.agentId).toBe(composer?.agentId);
    expect(decisions[0]?.decisionId).toBe(job?.repair?.decisionId);
    plane.stores.materializeSequences?.();
    const events = (await plane.stores.events.listByRun(scope, {})).items;
    for (const type of ["run.started", "decision.recorded"]) {
      const authored = events.filter((event) => event.type === type);
      expect(authored.length).toBeGreaterThan(0);
      expect(authored.every((event) => event.agentId === composer?.agentId)).toBe(true);
    }
    expect(events.some((event) => event.type === "run.completed")).toBe(true);
    // ... and its runner log is an artifact of the run.
    const artifacts = (await plane.stores.artifacts.listByRun(scope)).items;
    const logs = artifacts.filter((artifact) => artifact.kind === "runner-log");
    expect(logs.length).toBeGreaterThan(0);
    expect(logs[0]?.executionNodeId).toBe(
      (await plane.stores.runs.get(scope, runId as never))?.rootNodeId,
    );

    // The owner idled out: the dispatch ended stopped with no failure, and its run with it.
    expect(dispatch.status).toBe("stopped");
    expect(dispatch.failure).toBeUndefined();
    expect(await plane.lineRuns()).toEqual([{ runId, status: "succeeded" }]);
  });

  it("parks a range whose repair worker fails three times, with the cause and the agent's own words", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    await plane.land("b", commits.b1, commits.base);
    const started = await plane.lineRun();
    let landed = false;
    const WORDS = "I could not reconcile the two versions of shared.txt";

    const { code, repairs } = await ownerFor(started, {
      worker: async () => WORDS,
      hooks: {
        afterSettle: async ({ pushed }) => {
          if (pushed && !landed) {
            landed = true;
            await plane.land("a", commits.a2, commits.a1);
          }
        },
      },
    });
    expect(code).toBe(0);

    // Three repairs, each a job of the line's run with its own decision; then the range is parked.
    expect(repairs.objectives).toHaveLength(3);
    const { runId } = await plane.lineRun();
    const { scope } = await composerOf(runId);
    const jobs = (await plane.stores.jobContracts.listByRun(scope)).items;
    expect(jobs.map((job) => job.repair?.cause)).toEqual([
      "line_conflict",
      "line_conflict",
      "line_conflict",
    ]);
    expect((await plane.stores.decisions.listByRun(scope)).items).toHaveLength(3);

    const record = await plane.lineRecord();
    expect(record.parked).toHaveLength(1);
    expect(record.parked[0]?.ranges).toEqual([
      { program: plane.programs.a.scope.programId, upTo: commits.a2, from: commits.a1, repairs: 3 },
    ]);
    const reason = record.parked[0]?.reason ?? "";
    expect(reason).toMatch(/the merge conflicted in shared\.txt/);
    expect(reason).toContain(WORDS);
    expect(record.held).toEqual([]);
    expect(record.queue).toEqual([]);

    // Nothing of the parked range reached the line; what was composed before it did.
    const head = origin.refOf(LINE_REF) as string;
    expect(origin.isAncestor(commits.a2, head)).toBe(false);
    expect(origin.show(head, "shared.txt")).toMatch(/^from b\n/);
    expect(origin.linePushes).toEqual([head]);
    // A line that parked work ends its run failed, naming the ranges.
    expect(await plane.lineRuns()).toEqual([{ runId, status: "failed" }]);
  });

  it("creates the line branch on the git server when the first composition finds it absent", async () => {
    const { commits } = origin;
    // The configured line branch was never pushed.
    git(origin.bare, "update-ref", "-d", LINE_REF);
    expect(origin.refOf(LINE_REF)).toBeUndefined();
    await plane.land("a", commits.a1, commits.base);
    const record0 = await plane.lineRecord();
    expect(record0.head).toBeUndefined();
    const requested = await plane.lineRun();

    const { code } = await ownerFor(requested);
    expect(code).toBe(0);

    const head = origin.refOf(LINE_REF);
    expect(head).toBeDefined();
    if (head === undefined) return;
    expect(origin.show(head, "a.txt")).toBe("a");
    expect(origin.isAncestor(commits.base, head)).toBe(true);
    expect(origin.linePushes).toEqual([head]);
    const record = await plane.lineRecord();
    expect(record.head).toBe(head);
    expect(record.push).toMatchObject({
      head,
      expectedPredecessor: commits.base,
      status: "published",
    });
    expect(record.compositions[0]?.parent).toBe(commits.base);
    expect(origin.refOf("refs/heads/main")).toBe(commits.base);
  });

  it("resumes a held batch under a replacement generation and publishes it once", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    await plane.land("b", commits.b1, commits.base);
    const first = await plane.lineRun();

    // Generation 1 takes the batch and its machine is lost before it settles.
    let lost = false;
    const gen1 = await ownerFor(first, {
      hooks: {
        bundleUploadUrl: () => {
          lost = true;
          throw new Error("the machine was lost");
        },
      },
    });
    expect(lost).toBe(true);
    expect(gen1.code).not.toBe(0);
    expect(gen1.linePlane.settles).toEqual([]);
    const held = (await plane.lineRecord()).batch;
    expect(held).toMatchObject({ generation: 1, runId: first.runId });
    expect((await plane.lineRecord()).queue).toEqual([]);
    expect(origin.linePushes).toEqual([]);
    expect((await plane.lineRun()).dispatch.status).toBe("running");

    // Its lease lapses; a replacement generation is admitted.
    const stale = (await plane.lineRun()).dispatch;
    plane.clock.at += 20 * 60_000;
    expect(leaseLost(stale, plane.clock.now())).toBe(true);
    await plane.stores.dispatches.put(
      beginReplacement(stale, "lease_lost", new Date(plane.clock.now()).toISOString()),
    );
    await plane.deps.dispatcher?.provision({
      projectId: plane.projectId,
      programId: lineProgramId(plane.projectId, LINE),
      runId: first.runId as never,
    });
    const replacement = await plane.lineRun();
    expect(replacement.dispatch.generation).toBe(2);
    expect(plane.provisioned.map((entry) => entry.generation)).toEqual([1, 2]);

    const gen2 = await ownerFor(replacement);
    expect(gen2.code).toBe(0);

    // The new generation composed the held batch, and the line moved once.
    expect(gen2.linePlane.settles).toEqual([{ batchId: held?.batchId, generation: 2 }]);
    const record = await plane.lineRecord();
    expect(record.batch).toBeUndefined();
    expect(record.queue).toEqual([]);
    expect(record.compositions).toHaveLength(1);
    const composition = record.compositions[0];
    expect(composition?.ranges.map((range) => range.upTo).sort()).toEqual(
      [commits.a1, commits.b1].sort(),
    );
    expect(composition?.pushed).toBeDefined();
    expect(origin.linePushes).toEqual([composition?.commit]);
    const head = origin.refOf(LINE_REF);
    expect(head).toBe(composition?.commit);
    if (head === undefined) return;
    expect(origin.show(head, "a.txt")).toBe("a");
    expect(origin.show(head, "b.txt")).toBe("b");
    expect(origin.show(head, "shared.txt")).toMatch(/^from b\n/);
    expect(origin.isAncestor(commits.base, head)).toBe(true);
    expect(record.push).toMatchObject({ head, status: "published", generation: 2 });
    expect((await plane.lineRun()).dispatch.status).toBe("stopped");
  });
});

describe("programs that hold at the line's door", () => {
  beforeAll(() => {
    HOLDING = new Set(["a", "b"]);
  });
  afterAll(() => {
    HOLDING = new Set();
  });

  /** A person's call of a line operation, through the real handler. */
  const person = async (tail: string, body: unknown) => {
    const userId = nextUserId(plane.programs.a);
    await plane.stores.memberships.put(makeMembership(userId, plane.orgId));
    return handleRequest(plane.deps, {
      method: "POST",
      path: `/projects/${plane.projectId}/line/${tail}`,
      query: { branch: LINE },
      body,
      principal: { kind: "user", userId, activeOrg: plane.orgId },
    });
  };

  it("keeps a publication at the door, composes an accepted program's head, flows its later publication, and never lets a discarded program reach the line", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    await plane.land("b", commits.b1, commits.base);

    // Both publications reach the door and not the queue: nothing is composed, no line run starts.
    const doorRecord = await plane.lineRecord();
    expect(doorRecord.queue).toEqual([]);
    expect(doorRecord.compositions).toEqual([]);
    expect(doorRecord.door?.map((entry) => entry.upTo).sort()).toEqual(
      [commits.a1, commits.b1].sort(),
    );
    expect(await plane.lineRuns()).toEqual([]);
    expect(origin.refOf(LINE_REF)).toBe(commits.base);

    // The owner discards b, and accepts a.
    const discarded = await person("discard", {
      program: plane.programs.b.scope.programId,
      reason: "not wanted",
    });
    expect(discarded.status, JSON.stringify(discarded.body)).toBe(200);
    const accepted = await person("accept", { program: plane.programs.a.scope.programId });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect((await plane.lineRecord()).queue.map((entry) => entry.upTo)).toEqual([commits.a1]);

    const started = await plane.lineRun();
    const first = await ownerFor(started);
    expect(first.code).toBe(0);
    const head = origin.refOf(LINE_REF) as string;
    expect(head).not.toBe(commits.base);
    expect(origin.isAncestor(commits.a1, head)).toBe(true);
    expect(origin.show(head, "a.txt")).toBe("a");
    expect(origin.isAncestor(commits.b1, head)).toBe(false);

    // Accepted, a flows: its later publication is queued and composed with no further decision.
    await plane.land("a", commits.a2, commits.a1);
    expect((await plane.lineRecord()).queue.map((entry) => entry.upTo)).toEqual([commits.a2]);
    const second = await ownerFor(await plane.latestLineRun());
    expect(second.code).toBe(0);
    const later = origin.refOf(LINE_REF) as string;
    expect(origin.isAncestor(commits.a2, later)).toBe(true);
    expect(origin.show(later, "a2.txt")).toBe("a2");

    // Discarded, b's later publication is not queued, and nothing of b reaches the line.
    await plane.land("b", commits.b2, commits.b1);
    const record = await plane.lineRecord();
    expect(record.queue).toEqual([]);
    expect(record.batch).toBeUndefined();
    expect(record.parked).toEqual([]);
    expect(record.held).toEqual([]);
    expect(
      record.door?.find((entry) => entry.program === plane.programs.b.scope.programId)?.decision,
    ).toMatchObject({ kind: "discarded", reason: "not wanted" });
    expect(await plane.lineRuns()).toHaveLength(2);
    expect(origin.refOf(LINE_REF)).toBe(later);
    for (const sha of [commits.b1, commits.b2]) {
      expect(origin.isAncestor(sha, later)).toBe(false);
    }
    expect(origin.show(later, "shared.txt")).not.toContain("from b");
    // Its program branch stands as the publisher left it: at its last published head.
    expect(origin.refOf("refs/heads/program/b")).toBe(commits.b2);
  });
});

describe("a line on the repository's default branch", () => {
  beforeAll(() => useLine("main"));
  afterAll(() => useLine(OWN_LINE));

  it("composes landed ranges onto the default branch, which is the line itself", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    await plane.land("b", commits.b1, commits.base);
    const started = await plane.lineRun();

    const { code } = await ownerFor(started);
    expect(code).toBe(0);

    const head = origin.refOf("refs/heads/main") as string;
    expect(head).not.toBe(commits.base);
    expect(origin.show(head, "a.txt")).toBe("a");
    expect(origin.show(head, "b.txt")).toBe("b");
    expect(origin.isAncestor(commits.base, head)).toBe(true);
    const record = await plane.lineRecord();
    expect(record.branch).toBe("main");
    expect(record.head).toBe(head);
    expect(record.compositions[0]?.parent).toBe(commits.base);
    expect(record.push).toMatchObject({ head, status: "published" });
    expect(origin.linePushes).toEqual([head]);
  });

  it("keeps a commit pushed directly to the line between batches: it is in the next batch's base", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    const started = await plane.lineRun();
    let direct: string | undefined;

    const { code } = await ownerFor(started, {
      hooks: {
        afterSettle: async ({ pushed }) => {
          if (!pushed || direct !== undefined) return;
          // Someone pushes to main itself, then another range lands.
          git(origin.work, "fetch", "-q", origin.bare, "main");
          git(origin.work, "checkout", "-q", "--detach", "FETCH_HEAD");
          writeFileSync(join(origin.work, "direct.txt"), "direct\n");
          git(origin.work, "add", "-A");
          git(origin.work, "commit", "-q", "-m", "a direct push to the line");
          direct = git(origin.work, "rev-parse", "HEAD");
          git(origin.work, "push", "-q", origin.bare, `${direct}:refs/heads/main`);
          await plane.land("b", commits.b2, commits.base);
        },
      },
    });
    expect(code).toBe(0);
    expect(direct).toBeDefined();
    if (direct === undefined) return;

    const head = origin.refOf("refs/heads/main") as string;
    expect(origin.isAncestor(direct, head)).toBe(true);
    expect(origin.show(head, "direct.txt")).toBe("direct");
    expect(origin.show(head, "a.txt")).toBe("a");
    expect(origin.show(head, "c.txt")).toBe("c");
    const record = await plane.lineRecord();
    expect(record.compositions).toHaveLength(2);
    expect(record.compositions[1]?.parent).toBe(direct);
    expect(record.push).toMatchObject({ head, status: "published" });
    expect(record.waiting?.reason).not.toBe("line_refused");
  });

  it("holds a protected line with its reason and remediation, does not loop, and retries once on a new landing", async () => {
    const { commits } = origin;
    plane.refusal.reason = "protected branch hook declined";
    await plane.land("a", commits.a1, commits.base);
    const started = await plane.lineRun();

    const first = await ownerFor(started);
    expect(first.code).toBe(0);

    // The line is held, not looping: one refused push, the line unmoved.
    const held = await plane.lineRecord();
    expect(plane.refusal.attempts).toBe(1);
    expect(held.waiting?.reason).toBe("line_refused");
    expect(held.waiting?.detail).toContain("main");
    expect(held.waiting?.detail).toMatch(
      /Allow the Nightshift GitHub App to bypass the branch protection/,
    );
    expect(held.push?.status).toBe("protected");
    expect(origin.refOf("refs/heads/main")).toBe(commits.base);
    expect(origin.linePushes).toEqual([]);

    // The publisher ticking again on its own does not retry: the hold is not a loop.
    const target = { projectId: plane.projectId, branch: LINE };
    await publishLine(plane.publisher, target);
    expect(plane.refusal.attempts).toBe(1);

    // A new landing retries the push once; the remote still refuses, so the line holds again.
    await plane.land("b", commits.b1, commits.base);
    await publishLine(plane.publisher, target);
    await publishLine(plane.publisher, target);
    expect(plane.refusal.attempts).toBe(2);
    expect((await plane.lineRecord()).waiting?.reason).toBe("line_refused");
    expect((await plane.lineRecord()).push?.status).toBe("protected");
    expect(origin.refOf("refs/heads/main")).toBe(commits.base);

    // Once the App may bypass, a landing retries and the push publishes, clearing the hold.
    plane.refusal.reason = undefined;
    await plane.land("b", commits.b2, commits.b1);
    await publishLine(plane.publisher, target);
    expect(plane.refusal.attempts).toBe(2);
    const record = await plane.lineRecord();
    expect(record.waiting?.reason).not.toBe("line_refused");
    expect(record.push?.status).toBe("published");
    const head = origin.refOf("refs/heads/main") as string;
    expect(head).toBe(record.push?.head);
    expect(origin.show(head, "a.txt")).toBe("a");

    // The run the landings started composes what is queued and ends.
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    const final = origin.refOf("refs/heads/main") as string;
    expect(origin.show(final, "b.txt")).toBe("b");
    expect(origin.show(final, "c.txt")).toBe("c");
  });

  it("a person's retry with no new landing publishes the held composition once protection is lifted, and holds again if refused", async () => {
    const { commits } = origin;
    plane.refusal.reason = "protected branch hook declined";
    await plane.land("a", commits.a1, commits.base);
    const started = await plane.lineRun();
    expect((await ownerFor(started)).code).toBe(0);
    expect((await plane.lineRecord()).waiting?.reason).toBe("line_refused");
    expect(plane.refusal.attempts).toBe(1);

    const run = await plane.latestLineRun();
    const person = nextUserId(plane.programs.a);
    await plane.stores.memberships.put(makeMembership(person, plane.orgId));
    const retry = () =>
      handleRequest(plane.deps, {
        method: "POST",
        path: `/projects/${plane.projectId}/programs/${lineProgramId(plane.projectId, LINE)}/runs/${run.runId}/publication/retry`,
        query: {},
        body: undefined,
        principal: { kind: "user", userId: person, activeOrg: plane.orgId },
      });

    // Still protected: the retry tries the push once, is refused, and the line holds again.
    const refused = await retry();
    expect(refused.status, JSON.stringify(refused.body)).toBe(200);
    expect((refused.body as { lineReleased: boolean }).lineReleased).toBe(true);
    expect(plane.refusal.attempts).toBe(2);
    expect((await plane.lineRecord()).push?.status).toBe("protected");
    expect((await plane.lineRecord()).waiting?.reason).toBe("line_refused");
    await publishLine(plane.publisher, { projectId: plane.projectId, branch: LINE });
    expect(plane.refusal.attempts).toBe(2);

    // Protection lifted: one retry, no new landing, publishes the stored composition.
    plane.refusal.reason = undefined;
    const landings = (await plane.lineRuns()).length;
    const published = await retry();
    expect((published.body as { lineReleased: boolean }).lineReleased).toBe(true);
    const record = await plane.lineRecord();
    expect(record.push?.status).toBe("published");
    expect(record.waiting).toBeUndefined();
    const head = origin.refOf("refs/heads/main") as string;
    expect(head).toBe(record.push?.head);
    expect(origin.show(head, "a.txt")).toBe("a");
    expect(plane.refusal.attempts).toBe(2);
    expect((await plane.lineRuns()).length).toBe(landings);

    // Nothing is held now: a further retry releases nothing.
    const idle = await retry();
    expect((idle.body as { lineReleased: boolean }).lineReleased).toBe(false);
  });

  it("recomposes onto a moved line head when a released refused push settles conflict, clearing the hold", async () => {
    const { commits } = origin;
    plane.refusal.reason = "protected branch hook declined";
    await plane.land("a", commits.a1, commits.base);
    const started = await plane.lineRun();
    expect((await ownerFor(started)).code).toBe(0);
    expect((await plane.lineRecord()).waiting?.reason).toBe("line_refused");

    // Protection is lifted and someone pushes straight to the line before the retry.
    plane.refusal.reason = undefined;
    git(origin.work, "fetch", "-q", origin.bare, "main");
    git(origin.work, "checkout", "-q", "--detach", "FETCH_HEAD");
    writeFileSync(join(origin.work, "direct.txt"), "direct\n");
    git(origin.work, "add", "-A");
    git(origin.work, "commit", "-q", "-m", "a direct push to the line");
    const direct = git(origin.work, "rev-parse", "HEAD");
    git(origin.work, "push", "-q", origin.bare, `${direct}:refs/heads/main`);

    // A new landing releases the refused push; the publisher finds the line moved.
    await plane.land("b", commits.b1, commits.base);
    await publishLine(plane.publisher, { projectId: plane.projectId, branch: LINE });
    const conflicted = await plane.lineRecord();
    expect(conflicted.push?.status).toBe("conflict");
    expect(conflicted.waiting?.reason).not.toBe("line_refused");

    // The owner is not held: it recomposes onto the moved head and publishes.
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    const head = origin.refOf("refs/heads/main") as string;
    expect(origin.isAncestor(direct, head)).toBe(true);
    expect(origin.show(head, "direct.txt")).toBe("direct");
    expect(origin.show(head, "a.txt")).toBe("a");
    expect(origin.show(head, "b.txt")).toBe("b");
    const record = await plane.lineRecord();
    expect(record.push).toMatchObject({ head, status: "published" });
    expect(record.waiting).toBeUndefined();
  });
});

describe("a line that promotes to the default branch", () => {
  beforeAll(() => {
    PROMOTE_TO = DEFAULT_BRANCH;
  });
  afterAll(() => {
    PROMOTE_TO = undefined;
  });

  it("keeps one pull request, updates it in place, and says so when the target diverges while the line goes on composing", async () => {
    const { commits } = origin;
    const promotion = plane.promotion;
    if (promotion === undefined) throw new Error("no promotion stand-in");
    const line = { projectId: plane.projectId, branch: LINE };
    const programA = plane.programs.a.scope.programId;
    const programB = plane.programs.b.scope.programId;

    // The first push opens exactly one pull request from the line to main.
    await plane.land("a", commits.a1, commits.base);
    expect((await ownerFor(await plane.lineRun())).code).toBe(0);
    const first = origin.refOf(LINE_REF) as string;
    expect(first).not.toBe(commits.base);
    expect(promotion.pulls).toHaveLength(1);
    const opened = promotion.pulls[0];
    expect(opened).toMatchObject({ head: LINE, base: DEFAULT_BRANCH, state: "open" });
    expect(opened?.body).toContain(first);
    expect(opened?.body).toContain(programA);
    expect(opened?.body).toMatch(
      new RegExp(`\\(\\\`${programA}\\\`\\), (whole|part): [^\\n]*\\[report\\]\\(`),
    );
    expect(opened?.body).toContain("/docs/programs/p-a/report.md");
    expect(opened?.body).toContain("Verification of");
    expect(opened?.body).toContain("Merge with a merge commit");
    expect(opened?.body.split("\n")[0]).not.toContain("Warning");
    expect((await plane.lineRecord()).promotion).toMatchObject({
      to: DEFAULT_BRANCH,
      number: 1,
      state: "open",
      head: first,
    });

    // The next push updates the same pull request.
    await plane.land("b", commits.b1, commits.base);
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    const second = origin.refOf(LINE_REF) as string;
    expect(second).not.toBe(first);
    expect(promotion.pulls).toHaveLength(1);
    expect(promotion.calls.filter((call) => call === "open")).toHaveLength(1);
    expect(promotion.calls).toContain("update");
    expect(promotion.pulls[0]?.body).toContain(second);
    expect(promotion.pulls[0]?.body).toContain(programB);
    expect(promotion.pulls[0]?.body).toContain(programA);

    // A commit pushed straight to main: the next refresh records the divergence.
    git(origin.work, "fetch", "-q", origin.bare, DEFAULT_BRANCH);
    git(origin.work, "checkout", "-q", "--detach", "FETCH_HEAD");
    writeFileSync(join(origin.work, "hotfix.txt"), "hotfix\n");
    git(origin.work, "add", "-A");
    git(origin.work, "commit", "-q", "-m", "a hotfix straight to main");
    const hotfix = git(origin.work, "rev-parse", "HEAD");
    git(origin.work, "push", "-q", origin.bare, `${hotfix}:refs/heads/${DEFAULT_BRANCH}`);
    expect(await publishPromotion(plane.publisher, line)).not.toBe("locked");
    const diverged = (await plane.lineRecord()).promotion;
    expect(diverged?.diverged).toMatchObject({
      count: 1,
      commits: [{ sha: hotfix, subject: "a hotfix straight to main" }],
    });
    expect(diverged?.behindBy).toBe(1);
    expect(promotion.pulls).toHaveLength(1);
    const lead = (promotion.pulls[0]?.body ?? "").split("\n").slice(0, 4).join("\n");
    expect(lead).toContain("Warning");
    expect(lead).toContain(DEFAULT_BRANCH);
    expect(promotion.pulls[0]?.body).toContain("a hotfix straight to main");

    // The line still composes: a further landing is composed and pushed.
    await plane.land("b", commits.b2, commits.b1);
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    const third = origin.refOf(LINE_REF) as string;
    expect(third).not.toBe(second);
    expect(origin.isAncestor(second, third)).toBe(true);
    expect(origin.show(third, "c.txt")).toBe("c");
    const record = await plane.lineRecord();
    expect(record.push).toMatchObject({ head: third, status: "published" });
    expect(record.waiting?.reason).not.toBe("line_refused");
    expect(promotion.pulls).toHaveLength(1);
    expect(promotion.pulls[0]?.body).toContain(third);
    expect((promotion.pulls[0]?.body ?? "").split("\n")[0]).toContain("Warning");
    expect(record.promotion?.diverged?.count).toBe(1);
    // Nightshift merged nothing: main is the hotfix, and the line was not touched by it.
    expect(origin.refOf(`refs/heads/${DEFAULT_BRANCH}`)).toBe(hotfix);
    expect(origin.isAncestor(hotfix, third)).toBe(false);
  });
});

// --- a program reverted off the line (S-02) -----------------------------------------------

/** A person's call of a line operation, through the real handler. */
const asPerson = async (method: "GET" | "POST", tail: string, body?: unknown, userId?: string) => {
  const id = (userId ?? nextUserId(plane.programs.a)) as ReturnType<typeof nextUserId>;
  await plane.stores.memberships.put(makeMembership(id, plane.orgId));
  return handleRequest(plane.deps, {
    method,
    path: `/projects/${plane.projectId}/line${tail}`,
    query: { branch: LINE },
    body,
    principal: { kind: "user", userId: id, activeOrg: plane.orgId },
  });
};

const idOf = (name: "a" | "b") => plane.programs[name].scope.programId;

const requestRevertOf = async (name: "a" | "b", reason = "it broke the build") => {
  const response = await asPerson("POST", "/revert", { program: idOf(name), reason });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as { revertId: string; requested: { by: string; reason: string } };
};

/** Resolves the conflict in shared.txt, taking `top` as its first line. */
const settleSharedTop =
  (top: string): RepairWorker =>
  async ({ worktree }) => {
    const file = join(worktree, "shared.txt");
    if (!MARKERS.test(readFileSync(file, "utf8"))) throw new Error("shared.txt has no markers");
    writeFileSync(
      file,
      [top, "l2", "l3", "l4", "l5", "l6", "l7", "l8", "l9"].join("\n").concat("\n"),
    );
    return "done";
  };

const subjectAt = (commit: string): string => git(origin.bare, "log", "-1", "--format=%s", commit);
const parentsAt = (commit: string): string[] =>
  git(origin.bare, "rev-list", "--parents", "-n", "1", commit).split(" ").slice(1);

/** The line moved forward by one commit, a revert or a return, and nothing was ever rewritten. */
const expectOneNewCommit = (before: string, subject: string, repaired = false): string => {
  const head = origin.refOf(LINE_REF) as string;
  expect(head).not.toBe(before);
  expect(origin.isAncestor(before, head)).toBe(true);
  // The first-parent history gains exactly one commit, repaired or not.
  const added = git(origin.bare, "rev-list", "--first-parent", `${before}..${head}`).split("\n");
  expect(added).toHaveLength(1);
  expect(subjectAt(head)).toBe(subject);
  if (!repaired) {
    expect(parentsAt(head)).toEqual([before]);
  } else {
    // A repaired one has the line it began from first and the repair, off the chain, second.
    const [first, repair, ...rest] = parentsAt(head);
    expect(first).toBe(before);
    expect(rest).toEqual([]);
    expect(origin.isAncestor(repair as string, head)).toBe(true);
    expect(origin.isAncestor(repair as string, before)).toBe(false);
  }
  // Every push the server took was a fast-forward of the one before.
  const pushes = origin.linePushes;
  for (let i = 1; i < pushes.length; i++) {
    expect(origin.isAncestor(pushes[i - 1] as string, pushes[i] as string)).toBe(true);
  }
  expect(pushes.at(-1)).toBe(head);
  return head;
};

const doorOf = async (name: "a" | "b") =>
  (await plane.lineRecord()).door?.find((entry) => entry.program === idOf(name));

/** Lands `a1` and `b1`, composes them, and answers the line's head. */
const composeBoth = async (): Promise<string> => {
  const { commits } = origin;
  await plane.land("a", commits.a1, commits.base);
  await plane.land("b", commits.b1, commits.base);
  expect((await ownerFor(await plane.lineRun())).code).toBe(0);
  return origin.refOf(LINE_REF) as string;
};

/** b1 is composed; then a's range, whose a2 conflicts with b1, is repaired onto the line. */
const composeDependent = async (): Promise<void> => {
  const { commits } = origin;
  await plane.land("b", commits.b1, commits.base);
  expect((await ownerFor(await plane.lineRun())).code).toBe(0);
  await plane.land("a", commits.a1, commits.base);
  await plane.land("a", commits.a2, commits.a1);
  expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
};

describe("a program reverted off the line", () => {
  const programBranches = () => [
    origin.refOf("refs/heads/program/a"),
    origin.refOf("refs/heads/program/b"),
  ];

  it("takes an independent program off cleanly, records who and why, and queues none of its later work", async () => {
    const { commits } = origin;
    const before = await composeBoth();
    const branches = programBranches();
    expect(origin.show(before, "a.txt")).toBe("a");

    const requested = await requestRevertOf("a", "it broke checkout");
    const { code } = await ownerFor(await plane.latestLineRun());
    expect(code).toBe(0);

    const head = expectOneNewCommit(before, `Revert program ${idOf("a")} off the line`);
    expect(parentsAt(head)).toEqual([before]);
    expect(() => origin.show(head, "a.txt")).toThrow();
    expect(origin.show(head, "b.txt")).toBe("b");
    expect(programBranches()).toEqual(branches);

    const record = await plane.lineRecord();
    const composition = record.compositions.at(-1);
    expect(composition?.commit).toBe(head);
    expect(composition?.ranges).toEqual([]);
    expect(composition?.verification.outcome).toBe("passed");
    expect(composition?.repair).toBeUndefined();
    expect(composition?.revert).toMatchObject({
      revertId: requested.revertId,
      program: idOf("a"),
      kind: "revert",
      by: requested.requested.by,
      reason: "it broke checkout",
    });
    expect(composition?.pushed).toBeDefined();
    expect(record.reverts ?? []).toEqual([]);
    expect(record.push).toMatchObject({ head, status: "published" });
    const door = await doorOf("a");
    expect(door).toMatchObject({ why: "reverted", upTo: commits.a1 });
    expect(door?.revert).toMatchObject({
      commit: head,
      parent: before,
      reason: "it broke checkout",
      by: requested.requested.by,
    });
    expect(door?.revert?.returned).toBeUndefined();

    // A later publication of the reverted program waits at the door: nothing is queued.
    const runs = (await plane.lineRuns()).length;
    await plane.land("a", commits.a2, commits.a1);
    const later = await plane.lineRecord();
    expect(later.queue).toEqual([]);
    expect(later.batch).toBeUndefined();
    expect((await doorOf("a"))?.upTo).toBe(commits.a2);
    expect(await plane.lineRuns()).toHaveLength(runs);
    expect(origin.refOf(LINE_REF)).toBe(head);
  });

  it("repairs a revert that conflicts with later work, naming the other program it touched", async () => {
    await composeDependent();
    const before = origin.refOf(LINE_REF) as string;
    expect(origin.show(before, "shared.txt")).toMatch(/^from a and b\n/);
    const branches = programBranches();

    const requested = await requestRevertOf("b", "b1 is wrong");
    const second = await ownerFor(await plane.latestLineRun(), {
      worker: settleSharedTop("from a"),
    });
    expect(second.code).toBe(0);
    expect(second.repairs.objectives).toHaveLength(1);

    const head = expectOneNewCommit(before, `Revert program ${idOf("b")} off the line`, true);
    expect(() => origin.show(head, "b.txt")).toThrow();
    expect(origin.show(head, "a.txt")).toBe("a");
    expect(origin.show(head, "a2.txt")).toBe("a2");
    expect(origin.show(head, "shared.txt")).toMatch(/^from a\n/);
    expect(programBranches()).toEqual(branches);

    const record = await plane.lineRecord();
    const composition = record.compositions.at(-1);
    expect(composition?.commit).toBe(head);
    expect(composition?.repair).toBeDefined();
    expect(composition?.verification.outcome).toBe("passed");
    expect(composition?.revert?.revertId).toBe(requested.revertId);
    const touched = composition?.revert?.touched ?? [];
    expect(touched.map((entry) => entry.path)).toContain("shared.txt");
    expect(touched.find((entry) => entry.path === "shared.txt")?.programs).toEqual([idOf("a")]);
    expect((await doorOf("b"))?.revert).toMatchObject({
      commit: head,
      repair: composition?.repair,
      touched,
    });
    expect((await doorOf("b"))?.why).toBe("reverted");
  });

  it("takes out both ranges of a program that has two on the line, newest first, in one commit", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    await plane.land("b", commits.b1, commits.base);
    expect((await ownerFor(await plane.lineRun())).code).toBe(0);
    await plane.land("b", commits.b2, commits.b1);
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    const before = origin.refOf(LINE_REF) as string;
    expect(origin.show(before, "c.txt")).toBe("c");
    const merges = git(origin.bare, "log", "--merges", "--format=%H %s", before)
      .split("\n")
      .filter((row) => row.includes(`Merge program ${idOf("b")}`))
      .map((row) => row.split(" ")[0]);
    expect(merges).toHaveLength(2);

    await requestRevertOf("b");
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);

    const head = expectOneNewCommit(before, `Revert program ${idOf("b")} off the line`);
    for (const gone of ["b.txt", "c.txt"]) expect(() => origin.show(head, gone)).toThrow();
    expect(origin.show(head, "a.txt")).toBe("a");
    expect(origin.show(head, "shared.txt")).toMatch(/^l1\n/);
    const entry = (await plane.lineRecord()).compositions.at(-1)?.revert;
    expect(entry?.merges).toEqual(merges);
  });

  it("takes a range's repair out with the range", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    await plane.land("b", commits.b1, commits.base);
    expect((await ownerFor(await plane.lineRun())).code).toBe(0);
    await plane.land("a", commits.a2, commits.a1);
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    const before = origin.refOf(LINE_REF) as string;
    const repaired = (await plane.lineRecord()).compositions.find((c) => c.repair !== undefined);
    expect(repaired?.ranges.map((range) => range.upTo)).toEqual([commits.a2]);
    expect(origin.show(before, "shared.txt")).toMatch(/^from a and b\n/);

    await requestRevertOf("a");
    const second = await ownerFor(await plane.latestLineRun(), {
      worker: settleSharedTop("from b"),
    });
    expect(second.code).toBe(0);

    const head = expectOneNewCommit(before, `Revert program ${idOf("a")} off the line`);
    for (const gone of ["a.txt", "a2.txt"]) expect(() => origin.show(head, gone)).toThrow();
    expect(origin.show(head, "b.txt")).toBe("b");
    // Neither a's change nor the repair's resolution of it remains.
    expect(origin.show(head, "shared.txt")).toMatch(/^from b\n/);
    const entry = (await plane.lineRecord()).compositions.at(-1)?.revert;
    expect(entry?.merges).toContain(repaired?.commit);
  });

  it("returns the work as one commit when the owner accepts it, and composes a newer head after it", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    expect((await ownerFor(await plane.lineRun())).code).toBe(0);
    await requestRevertOf("a");
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    const reverted = origin.refOf(LINE_REF) as string;
    expect(() => origin.show(reverted, "a.txt")).toThrow();

    // First: accepted as it stands, the work returns as one commit.
    const accepted = await asPerson("POST", "/accept", { program: idOf("a") });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect(accepted.body).toMatchObject({ returning: true });
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    const head = expectOneNewCommit(reverted, `Return program ${idOf("a")} to the line`);
    expect(parentsAt(head)).toEqual([reverted]);
    expect(origin.show(head, "a.txt")).toBe("a");
    const record = await plane.lineRecord();
    expect(record.compositions.at(-1)?.revert).toMatchObject({ kind: "return" });
    expect(record.reverts ?? []).toEqual([]);
    expect((await doorOf("a"))?.revert?.returned).toBeDefined();
  });

  it("composes a head published meanwhile after the return", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    expect((await ownerFor(await plane.lineRun())).code).toBe(0);
    await requestRevertOf("a");
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    const reverted = origin.refOf(LINE_REF) as string;

    await plane.land("a", commits.a2, commits.a1);
    const branch = origin.refOf("refs/heads/program/a");
    expect((await plane.lineRecord()).queue).toEqual([]);
    const accepted = await asPerson("POST", "/accept", { program: idOf("a") });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);

    const head = origin.refOf(LINE_REF) as string;
    expect(origin.isAncestor(reverted, head)).toBe(true);
    expect(git(origin.bare, "rev-list", `${reverted}..${head}`).split("\n")).toHaveLength(3);
    const [first, second] = parentsAt(head);
    expect(subjectAt(first as string)).toBe(`Return program ${idOf("a")} to the line`);
    expect(parentsAt(first as string)).toEqual([reverted]);
    expect(second).toBe(commits.a2);
    expect(origin.show(head, "a.txt")).toBe("a");
    expect(origin.show(head, "a2.txt")).toBe("a2");
    const composition = (await plane.lineRecord()).compositions.at(-1);
    expect(composition?.commit).toBe(head);
    expect(composition?.ranges).toMatchObject([{ program: idOf("a"), upTo: commits.a2 }]);
    expect(composition?.revert?.kind).toBe("return");
    expect(origin.refOf("refs/heads/program/a")).toBe(branch);
  });

  it("merges a head published meanwhile after a return whose undo conflicts and is repaired", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    await plane.land("b", commits.b1, commits.base);
    expect((await ownerFor(await plane.lineRun())).code).toBe(0);
    await requestRevertOf("b");
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    // The line takes a's change to the top of shared.txt, which the return of b puts back.
    await plane.land("a", commits.a2, commits.a1);
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    const before = origin.refOf(LINE_REF) as string;
    expect(origin.show(before, "shared.txt")).toMatch(/^from a\n/);

    await plane.land("b", commits.b2, commits.b1);
    const accepted = await asPerson("POST", "/accept", { program: idOf("b") });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    const returned = await ownerFor(await plane.latestLineRun(), {
      worker: settleSharedTop("from a"),
    });
    expect(returned.code).toBe(0);
    expect(returned.repairs.objectives).toHaveLength(1);

    const head = origin.refOf(LINE_REF) as string;
    expect(origin.isAncestor(before, head)).toBe(true);
    const [first, second] = parentsAt(head);
    expect(second).toBe(commits.b2);
    expect(subjectAt(first as string)).toBe(`Return program ${idOf("b")} to the line`);
    const [line, repair] = parentsAt(first as string);
    expect(line).toBe(before);
    expect(repair).toBeDefined();
    expect(origin.isAncestor(commits.b2, head)).toBe(true);
    expect(origin.show(head, "b.txt")).toBe("b");
    expect(origin.show(head, "c.txt")).toBe("c");
    expect(origin.show(head, "shared.txt")).toMatch(/^from a\n/);
    const composition = (await plane.lineRecord()).compositions.at(-1);
    expect(composition?.commit).toBe(head);
    expect(composition?.repair).toBeDefined();
    expect(composition?.ranges).toMatchObject([{ program: idOf("b"), upTo: commits.b2 }]);
    expect(composition?.revert?.kind).toBe("return");
  });

  it("parks a revert whose repairs are spent, retries it on requeue, and does not respend a replaced owner's", async () => {
    await composeDependent();
    const before = origin.refOf(LINE_REF) as string;

    const requested = await requestRevertOf("b");
    const spent = await ownerFor(await plane.latestLineRun(), {
      worker: async () => "I could not resolve it",
    });
    expect(spent.code).toBe(0);
    expect(spent.repairs.objectives).toHaveLength(3);
    expect(origin.refOf(LINE_REF)).toBe(before);
    let record = await plane.lineRecord();
    const request = (record.reverts ?? []).find((r) => r.revertId === requested.revertId);
    expect(request).toMatchObject({ status: "parked", repairs: 3 });
    expect(request?.parked?.reason).toContain("3 repairs were spent");
    expect(request?.parked?.reason).toContain("I could not resolve it");
    expect(record.parked.at(-1)?.revert?.revertId).toBe(requested.revertId);
    expect(record.compositions.some((c) => c.revert !== undefined)).toBe(false);

    const requeued = await asPerson("POST", "/requeue", { program: idOf("b") });
    expect(requeued.status, JSON.stringify(requeued.body)).toBe(200);
    record = await plane.lineRecord();
    expect((record.reverts ?? []).find((r) => r.revertId === requested.revertId)).toMatchObject({
      status: "queued",
    });
    expect((record.reverts ?? [])[0]?.repairs).toBeUndefined();

    // The first owner of the retry loses its machine after charging one repair.
    const first = await plane.latestLineRun();
    const lost = await ownerFor(first, {
      worker: settleSharedTop("from a"),
      hooks: {
        bundleUploadUrl: () => {
          throw new Error("the machine was lost");
        },
      },
    });
    expect(lost.code).not.toBe(0);
    expect(origin.refOf(LINE_REF)).toBe(before);
    const held = (await plane.lineRecord()).reverts?.find((r) => r.revertId === requested.revertId);
    expect(held).toMatchObject({ status: "taken", repairs: 1 });

    const stale = (await plane.latestLineRun()).dispatch;
    plane.clock.at += 20 * 60_000;
    expect(leaseLost(stale, plane.clock.now())).toBe(true);
    await plane.stores.dispatches.put(
      beginReplacement(stale, "lease_lost", new Date(plane.clock.now()).toISOString()),
    );
    await plane.deps.dispatcher?.provision({
      projectId: plane.projectId,
      programId: lineProgramId(plane.projectId, LINE),
      runId: first.runId as never,
    });
    const replacement = await plane.latestLineRun();
    expect(replacement.dispatch.generation).toBe(2);
    const resumed = await ownerFor(replacement, { worker: settleSharedTop("from a") });
    expect(resumed.code).toBe(0);
    // One more repair, not three: the replacement carried on from the one already charged.
    expect(resumed.repairs.objectives).toHaveLength(1);
    expectOneNewCommit(before, `Revert program ${idOf("b")} off the line`, true);
    expect((await plane.lineRecord()).reverts ?? []).toEqual([]);
    expect((await doorOf("b"))?.why).toBe("reverted");
  });

  it("refuses an execution token, a missing reason, and a program with nothing on the line", async () => {
    const { commits } = origin;
    await plane.land("a", commits.a1, commits.base);
    expect((await ownerFor(await plane.lineRun())).code).toBe(0);
    const before = await plane.lineRecord();

    const run = await plane.latestLineRun();
    const execution = await handleRequest(plane.deps, {
      method: "POST",
      path: `/projects/${plane.projectId}/line/revert`,
      query: { branch: LINE },
      body: { program: idOf("a"), reason: "no" },
      principal: {
        kind: "execution",
        projectId: plane.projectId,
        programId: lineProgramId(plane.projectId, LINE),
        runId: run.runId,
        agentId: run.dispatch.engineAgentId,
        role: "engine",
        generation: run.dispatch.generation,
      } as never,
    });
    expect(execution.status).toBe(403);

    const noReason = await asPerson("POST", "/revert", { program: idOf("a") });
    expect(noReason.status).toBe(400);
    const emptyReason = await asPerson("POST", "/revert", { program: idOf("a"), reason: "" });
    expect(emptyReason.status).toBe(400);

    const nothing = await asPerson("POST", "/revert", { program: idOf("b"), reason: "why not" });
    expect(nothing.status).toBeGreaterThanOrEqual(400);
    expect(nothing.status).toBeLessThan(500);
    expect(JSON.stringify(nothing.body)).toContain("no landed work");

    const after = await plane.lineRecord();
    expect(after.reverts ?? []).toEqual([]);
    expect(after.updatedAt).toBe(before.updatedAt);
    expect(origin.refOf(LINE_REF)).toBe(before.push?.head);
  });

  it("refuses a program whose dispatch queued a head but which has no landed entry or pushed composition", async () => {
    const { commits } = origin;
    await plane.land("b", commits.b1, commits.base);
    // Nothing of b is left in the line record, as after a parked entry's eviction.
    await plane.stores.lines.update(plane.projectId, LINE, (current) =>
      current === undefined
        ? undefined
        : { ...current, queue: current.queue.filter((e) => e.program !== idOf("b")) },
    );
    const dispatch = await plane.stores.dispatches.get(plane.programs.b.scope);
    expect(dispatch?.publication.lineQueuedUpTo).toBe(commits.b1);
    const before = await plane.lineRecord();
    const refused = await asPerson("POST", "/revert", { program: idOf("b"), reason: "why not" });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.status).toBeLessThan(500);
    expect(JSON.stringify(refused.body)).toContain("no landed work");
    expect((await plane.lineRecord()).reverts ?? []).toEqual(before.reverts ?? []);
  });
});

describe("what a revert says of itself", () => {
  beforeAll(() => {
    PROMOTE_TO = DEFAULT_BRANCH;
  });
  afterAll(() => {
    PROMOTE_TO = undefined;
  });

  it("is in the promotion body, the line status text and the run report", async () => {
    const promotion = plane.promotion;
    if (promotion === undefined) throw new Error("no promotion stand-in");
    await composeBoth();
    const requested = await requestRevertOf("a", "it broke checkout");
    expect((await ownerFor(await plane.latestLineRun())).code).toBe(0);
    const head = origin.refOf(LINE_REF) as string;

    // The pull request's body.
    expect(promotion.pulls).toHaveLength(1);
    const body = promotion.pulls[0]?.body ?? "";
    expect(body).toContain(head);
    expect(body).toContain("## Reverted off the line");
    const section = body.slice(body.indexOf("## Reverted off the line"));
    expect(section).toContain(idOf("a"));
    expect(section).toContain("it broke checkout");
    expect(section).toContain(requested.requested.by);
    expect(body.slice(0, body.indexOf("## Reverted off the line"))).not.toContain(
      `(\`${idOf("a")}\`)`,
    );
    expect(body).toContain(idOf("b"));

    // `line status`.
    const response = await asPerson("GET", "");
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const text = describeLine(LineViewSchema.parse(response.body)).join("\n");
    expect(text).toContain("program/a");
    expect(text).toContain("reverted");
    expect(text).toContain("it broke checkout");

    // The run report of the run that did it.
    const run = await plane.latestLineRun();
    const scope = {
      projectId: plane.projectId,
      programId: lineProgramId(plane.projectId, LINE),
      runId: run.runId as never,
    };
    plane.stores.materializeSequences?.();
    const report = renderReport(await gatherReport(plane.stores, scope));
    const reverts = report.slice(report.indexOf("## Reverts"));
    expect(report).toContain("## Reverts");
    expect(reverts).toContain(`Revert of program \`${idOf("a")}\``);
    expect(reverts).toContain("verification pass");
    expect(reverts).toContain(head.slice(0, 8));
  });
});
