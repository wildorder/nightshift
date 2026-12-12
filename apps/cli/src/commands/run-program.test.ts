/**
 * `nightshift run` of a planned program whose program already has a live run
 * (PIP-9): the refusal is plain, and nothing launches. And what `--remote`
 * decides itself, with the plane's answer held fixed: the version it names, the
 * scoped-token refusal, and the plane's refusals said. The live-run cases of a
 * remote start against the real handler are `test/src/cli/run-remote.test.ts`'s.
 */
import type { Dispatch, ExecutionNode, Run } from "@nightshift/contracts";
import {
  createFixtures,
  makeDispatch,
  makeProgramContract,
  makeRootNode,
  makeRun,
  ProgramRunLiveError,
} from "@nightshift/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../session.js";
import { createTestEnvironment, type TestEnvironment } from "../testing/harness.js";

const mocks = vi.hoisted(() => ({
  startRun: vi.fn(),
  watchDispatch: vi.fn(),
  ratified: undefined as unknown,
}));

vi.mock("@nightshift/execution", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@nightshift/execution")>()),
  requireRatifiedPlan: async () => mocks.ratified,
  runPreflight: async () => ({ pending: [] }),
  startRun: mocks.startRun,
}));
vi.mock("./gates.js", () => ({
  auditProgramGates: async () => ({ red: false, failing: [] }),
  describeAudit: () => undefined,
}));
vi.mock("../program-branch.js", () => ({
  ensureProgramBranch: async () => undefined,
  checkOutProgramBranch: async () => undefined,
}));
vi.mock("./watch.js", () => ({ watchDispatch: mocks.watchDispatch }));

const { runProgram } = await import("./run-program.js");

const live: TestEnvironment[] = [];
beforeEach(() => {
  mocks.startRun.mockReset();
  mocks.watchDispatch.mockReset();
});
afterEach(async () => {
  await Promise.all(live.splice(0).map((created) => created.cleanup()));
});

/** What the live run is, as the plane holds it: its record, its dispatch, its plan. */
interface LiveRun {
  readonly location: "local" | "remote";
  readonly dispatch?: Partial<Dispatch>;
  /** The plan the live run runs; absent, the one being run now. */
  readonly planHash?: string;
}

const attempt = async (remote: boolean, liveRun: LiveRun = { location: "local" }) => {
  const f = createFixtures();
  const contract = makeProgramContract(f, {
    repository: {
      url: "https://github.com/wildorder/fixture",
      baseBranch: "main",
      programBranch: "program/fixture",
    },
    planHash: "a".repeat(64) as never,
  });
  mocks.ratified = contract;
  mocks.startRun.mockRejectedValue(new ProgramRunLiveError(contract.programId, "run_LIVE"));
  const run: Run = makeRun(f, { status: "running", location: liveRun.location });
  const root: ExecutionNode = makeRootNode(f, {
    plan: {
      planHash: (liveRun.planHash ?? contract.planHash) as never,
      planDocument: { uri: "s3://plans/plan.md", sha256: "b".repeat(64), sizeBytes: 4 },
    },
  });
  const dispatch = liveRun.dispatch === undefined ? undefined : makeDispatch(f, liveRun.dispatch);
  const sent: { method: string; path: string; body?: unknown }[] = [];
  const created = await createTestEnvironment({
    git: async () => ({ stdout: `${"a".repeat(40)}\n`, stderr: "", exitCode: 0 }),
  });
  live.push(created);
  const exec = vi.fn(async () => ({ exitCode: 0, stdout: "", stderr: "" }));
  const environment = {
    ...created.environment,
    exec,
    assets: { orchestratePath: "orchestrate.js", skillsDir: "skills", mcpServerPath: "mcp.js" },
  } as typeof created.environment;
  const session = {
    stores: {
      runs: { get: async () => run },
      dispatches: { get: async () => dispatch },
      executionNodes: { get: async () => root },
    },
    transport: async (request: { method: string; path: string; body?: unknown }) => {
      sent.push(request);
      return { status: 200, body: {} };
    },
  } as unknown as Session;
  const result = await runProgram(
    environment,
    session,
    {
      id: "fixture",
      directory: "docs/programs/fixture",
      contract,
      planText: "plan",
      scope: { projectId: contract.projectId, programId: contract.programId },
    } as never,
    { repoPath: created.environment.cwd, attended: false, remote },
  );
  return { result, created, exec, contract, sent };
};

describe.each([["nightshift run", false]])(
  "%s when the program already has a live run",
  (_name, remote) => {
    it("names the program and the live run, exits non-zero, and launches and dispatches nothing", async () => {
      const { result, created, exec, contract } = await attempt(remote);
      expect(result.exitCode).toBe(1);
      expect(result.started).toBeUndefined();
      void contract;
      expect(created.err).toContain(
        "program fixture already has a live run: run_LIVE, a local run still in progress. Wait for it to end.",
      );
      expect(created.out).toEqual(expect.not.arrayContaining([expect.stringContaining("run_")]));
      expect(exec).not.toHaveBeenCalled();
      expect(mocks.watchDispatch).not.toHaveBeenCalled();
    });
  },
);

describe("nightshift run --remote carries the owner's yes", () => {
  const author = { kind: "user", userId: "u1" };
  const response = {
    runId: createFixtures().scope.runId,
    version: 2,
    planHash: "a".repeat(64),
    ratified: true,
    branch: { name: "program/fixture", head: "a".repeat(40), created: true },
    baseSha: "a".repeat(40),
    carriedStrands: [],
    tier: "good",
    dispatch: makeDispatch(createFixtures()),
  };

  const remote = async (
    version: { version: number; author: unknown },
    options: { version?: number; compute?: string; projectGiven?: boolean } = {},
    answer:
      | { status: number; body: unknown }
      | ((request: { method: string; path: string }) => { status: number; body: unknown }) = {
      status: 201,
      body: response,
    },
    extra: Record<string, unknown> = {},
  ) => {
    const created = await createTestEnvironment({
      git: async () => {
        throw new Error("no git on the remote path");
      },
    });
    live.push(created);
    const f = createFixtures();
    const contract = makeProgramContract(f, {});
    const sent: { method: string; path: string; body?: unknown }[] = [];
    const session = {
      stores: {},
      ...extra,
      transport: async (request: { method: string; path: string; body?: unknown }) => {
        sent.push(request);
        return typeof answer === "function" ? answer(request) : answer;
      },
    } as unknown as Session;
    mocks.watchDispatch.mockResolvedValue(0);
    const result = await runProgram(
      created.environment,
      session,
      {
        id: "fixture",
        directory: "docs/programs/fixture",
        contract,
        planText: "plan",
        scope: { projectId: contract.projectId, programId: contract.programId },
        version,
      } as never,
      { repoPath: created.environment.cwd, attended: false, remote: true, ...options },
    );
    return { result, created, sent, contract };
  };

  it("sends one start for the latest version, prints the run id first, and watches", async () => {
    const { result, created, sent } = await remote({ version: 2, author });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.path).toMatch(/\/starts$/);
    expect(sent[0]?.body).toEqual({ version: 2 });
    expect(created.out[0]).toBe(response.runId);
    expect(created.out.join("\n")).toContain("`nightshift remote status fixture` shows it");
    expect(created.out.join("\n")).not.toContain("from anywhere");
    expect(created.out.join("\n")).not.toContain("studio  ");
    expect(mocks.watchDispatch).toHaveBeenCalledTimes(1);
    expect(result.exitCode).toBe(0);
  });

  it("sends the version named, and the tier only when --compute was given", async () => {
    const { sent } = await remote({ version: 3, author }, { version: 2, compute: "best" });
    expect(sent[0]?.body).toEqual({ version: 2, tier: "best" });
  });

  it("refuses a token-written latest version without --version, sending nothing", async () => {
    const { result, created, sent } = await remote({
      version: 2,
      author: { kind: "scoped", name: "planner" },
    });
    expect(result.exitCode).toBe(1);
    expect(sent).toEqual([]);
    expect(created.err[1]).toContain("nightshift run fixture --version 2");
    expect(mocks.watchDispatch).not.toHaveBeenCalled();
  });

  it("says the plane's reason on stderr and exits non-zero, watching nothing", async () => {
    const { result, created } = await remote(
      { version: 2, author },
      {},
      {
        status: 422,
        body: { error: { code: "plan_not_ready", message: "the plan is not ready: no strands" } },
      },
    );
    expect(result.exitCode).toBe(1);
    expect(created.err).toContain("the plan is not ready: no strands");
    expect(created.out).toEqual([]);
    expect(mocks.watchDispatch).not.toHaveBeenCalled();
  });

  it("with --project, does not offer `remote status` as if it worked here, and links the Studio run when hosted", async () => {
    const { created, contract } = await remote(
      { version: 2, author },
      { projectGiven: true },
      undefined,
      { hostedStage: "dev" },
    );
    const said = created.out.join("\n");
    expect(said).toContain(
      `studio  https://studio.dev.nightshift.wildorder.dev/projects/${contract.projectId}/programs/${contract.programId}/runs/${response.runId}`,
    );
    expect(said).toContain("from a checkout of the repository");
    expect(said).not.toContain("`nightshift remote status fixture` shows it");
    expect(said).not.toContain("from anywhere");
  });

  it("with --project and no hosted stage, still drops the unusable hint and prints no Studio link", async () => {
    const { created } = await remote({ version: 2, author }, { projectGiven: true });
    const said = created.out.join("\n");
    expect(said).not.toContain("studio  ");
    expect(said).toContain("can be watched from the Studio or with");
  });

  it("prints the run id first when a superseded paused run is cancelled and the start retried, the notice after", async () => {
    let starts = 0;
    const f = createFixtures();
    const earlier = "b".repeat(64);
    const { created, sent, result } = await remote(
      { version: 2, author, planHash: "a".repeat(64) } as never,
      {},
      (request) => {
        if (!request.path.endsWith("/starts")) return { status: 200, body: {} };
        starts += 1;
        return starts === 1
          ? {
              status: 409,
              body: {
                error: {
                  code: "program_run_live",
                  message: "live",
                  programId: f.scope.programId,
                  liveRunId: "run_OLD",
                },
              },
            }
          : { status: 201, body: response };
      },
      {
        stores: {
          runs: { get: async () => makeRun(f, { status: "running", location: "remote" }) },
          dispatches: { get: async () => makeDispatch(f, { status: "stopped" }) },
          executionNodes: {
            get: async () =>
              makeRootNode(f, {
                plan: {
                  planHash: earlier as never,
                  planDocument: { uri: "s3://plans/plan.md", sha256: "b".repeat(64), sizeBytes: 4 },
                },
              }),
          },
        },
      },
    );
    expect(result.exitCode).toBe(0);
    expect(starts).toBe(2);
    expect(sent.some((request) => request.path.endsWith("/cancel"))).toBe(true);
    expect(created.out[0]).toBe(response.runId);
    expect(created.out[1]).toContain("was paused under an earlier plan; it is cancelled");
  });
});
