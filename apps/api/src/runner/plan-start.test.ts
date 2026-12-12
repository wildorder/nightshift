/**
 * A server-side start of a planned program, over the in-memory plane and the
 * scripted GitHub: what it writes, what it refuses with nothing written, and
 * what each race leaves behind.
 */
import { createHash } from "node:crypto";
import {
  DEFAULT_COMPUTE_CEILINGS,
  defaultOrgConfig,
  type Principal,
  type ProgramContract,
  StartProgramResponseSchema,
} from "@nightshift/contracts";
import {
  createFixedClock,
  createFixtures,
  type Fixtures,
  type GitHubAppClient,
  makeMembership,
  makeProgramContract,
  makeProject,
  makeRun,
  nextUserId,
  type PlanDocumentStore,
  type ProgramScope,
  planDocumentObjectKey,
} from "@nightshift/core";
import { createInMemoryStores, type InMemoryStores } from "@nightshift/persistence/memory";
import { describe, expect, it } from "vitest";
import { handleRequest } from "../handler.js";
import type { ApiDeps } from "../http.js";
import { writePlanDraftVersion } from "../operations/plan-drafts.js";
import { type ScriptedGitHubStart, scriptedGitHubStart } from "../testing/local-control-plane.js";

const NOW = "2026-10-23T10:00:00.000Z";
const REPOSITORY = "wildorder/fixture";
const BASE = "b".repeat(40);
const OTHER = "c".repeat(40);
const BRANCH = "program/fixture";
const PLAN = "# Fixture\n\n## Strands\n\n### S-01 The API\n\nA route.\n";
const sha256 = (input: string): string => createHash("sha256").update(input).digest("hex");

interface World {
  readonly deps: ApiDeps;
  readonly stores: InMemoryStores;
  readonly f: Fixtures;
  readonly user: Principal;
  readonly orgId: string;
  readonly objects: Map<string, Uint8Array>;
  readonly scope: ProgramScope;
  readonly gh: ScriptedGitHubStart;
  readonly provisions: string[];
  /** Runs once, at the first `createBranch`: where a race happens. */
  hook: (() => Promise<void>) | undefined;
  /** Hides the program branch from `branchHead` until the create: GitHub gains it in the race. */
  hideBranch: boolean;
}

const setup = async (): Promise<World> => {
  const f = createFixtures();
  const stores = createInMemoryStores();
  const subject = nextUserId(f);
  const orgId = f.ids.next("org");
  await stores.memberships.put(makeMembership(subject, orgId));
  const objects = new Map<string, Uint8Array>();
  const plans: PlanDocumentStore = {
    signUpload: async () => {
      throw new Error("not used");
    },
    get: async (scope, hash) => {
      const key = planDocumentObjectKey(scope, hash);
      const body = objects.get(key);
      return body === undefined ? undefined : { uri: `s3://bucket/${key}`, body };
    },
    put: async (scope, hash, body) => {
      const key = planDocumentObjectKey(scope, hash);
      objects.set(key, body);
      return { uri: `s3://bucket/${key}`, body };
    },
  };
  const gh = scriptedGitHubStart();
  gh.heads.set(gh.headKey(REPOSITORY, "main"), BASE);
  const provisions: string[] = [];
  const w: World = {
    stores,
    f,
    user: { kind: "user", userId: subject, orgId } as Principal,
    orgId,
    objects,
    scope: { projectId: f.scope.projectId, programId: f.scope.programId },
    gh,
    provisions,
    hook: undefined,
    hideBranch: false,
    deps: undefined as unknown as ApiDeps,
  };
  const github = {
    ...gh,
    createBranch: async (...args: Parameters<typeof gh.createBranch>) => {
      const hook = w.hook;
      w.hook = undefined;
      w.hideBranch = false;
      if (hook !== undefined) await hook();
      return gh.createBranch(...args);
    },
    branchHead: async (_id: number, repository: string, branch: string) => {
      if (branch === BRANCH && w.hideBranch) return undefined;
      return gh.heads.get(gh.headKey(repository, branch));
    },
    defaultBranch: async () => "main",
    readToken: async () => ({ token: "t", expiresAt: NOW }),
  } as unknown as GitHubAppClient;
  const deps: ApiDeps = {
    stores,
    clock: createFixedClock(Date.parse(NOW)),
    plans,
    github,
    dispatcher: {
      provision: async (scope: { runId: string }) => void provisions.push(scope.runId),
    } as never,
  };
  (w as { deps: ApiDeps }).deps = deps;
  const { orgId: _orgId, ...projectBody } = makeProject(f);
  const made = await handleRequest(deps, {
    method: "PUT",
    path: `/projects/${f.scope.projectId}`,
    query: {},
    body: projectBody,
    principal: { kind: "user", userId: subject },
  });
  expect(made.status).toBe(201);
  await stores.orgConfigs.put({
    ...defaultOrgConfig(orgId as never, NOW),
    version: 1,
    installations: [
      { installationId: 1, account: "wildorder", repositories: [REPOSITORY], recordedAt: NOW },
    ],
  });
  return w;
};

const contractOf = (w: World, overrides: Partial<ProgramContract> = {}): ProgramContract =>
  makeProgramContract(w.f, {
    status: "planning",
    repository: {
      url: `https://github.com/${REPOSITORY}`,
      baseBranch: "main",
      programBranch: BRANCH,
    },
    strands: [
      {
        id: "S-01",
        name: "Strand S-01",
        scope: { summary: "somewhere", includes: ["src/api/**"], excludes: [] },
        acceptance: ["green"],
        successCriteria: ["SC-01"],
        dependsOn: [],
        prerequisites: [],
      },
    ],
    decisions: [
      { id: "D-01", question: "Which?", options: ["a", "b"], touches: "all", answer: "a" },
    ],
    ...overrides,
  });

const upload = (w: World, text: string): string => {
  const hash = sha256(text);
  w.objects.set(planDocumentObjectKey(w.scope, hash), new TextEncoder().encode(text));
  return hash;
};

const put = async (
  w: World,
  contract: ProgramContract,
  basedOn: number | null,
  as: Principal = w.user,
): Promise<void> => {
  await writePlanDraftVersion(
    w.deps,
    w.scope,
    {
      contractSha256: upload(w, JSON.stringify(contract)),
      planSha256: upload(w, PLAN),
      basedOn,
    },
    as,
  );
};

const scoped = {
  kind: "scoped",
  tokenId: "tok_01J0000000000000000000000A",
  orgId: "org_01J0000000000000000000000A",
  name: "outside-planner",
  role: "planner",
} as Principal;

const start = (w: World, body: object = {}, as: Principal = w.user) =>
  handleRequest(w.deps, {
    method: "POST",
    path: `/projects/${w.scope.projectId}/programs/${w.scope.programId}/starts`,
    query: {},
    body,
    principal: as as never,
  });

/** Everything a start writes, anywhere. */
const written = async (w: World): Promise<string> => {
  const { stores, scope } = w;
  const runs = (await stores.runs.listByProgram(scope)).items;
  const nodes = [];
  const checkpoints = [];
  const decisions = [];
  for (const run of runs) {
    nodes.push(...(await stores.executionNodes.listByRun(run)).items);
    checkpoints.push(...(await stores.checkpoints.listByRun(run)).items);
    decisions.push(...(await stores.decisions.listByRun(run)).items);
  }
  return JSON.stringify([
    runs,
    nodes,
    checkpoints,
    decisions,
    await stores.planDrafts.get(scope.projectId, scope.programId),
    (await stores.planDrafts.listVersions(scope.projectId, scope.programId, {})).items,
    await stores.programContracts.get(scope.projectId, scope.programId),
    w.gh.refCreates,
    w.provisions,
  ]);
};

const refused = async (
  w: World,
  status: number,
  code: string | RegExp,
  body: object = {},
): Promise<void> => {
  const before = await written(w);
  const response = await start(w, body);
  expect(response.status).toBe(status);
  const text = JSON.stringify(response.body);
  expect(text).toMatch(code);
  expect(await written(w)).toBe(before);
};

const runsOf = async (w: World) => (await w.stores.runs.listByProgram(w.scope)).items;

describe("program.start", () => {
  it("ratifies, cuts the branch create-only, writes the run and dispatches", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    const response = await start(w);
    expect(response.status).toBe(201);
    const body = StartProgramResponseSchema.parse(response.body);
    expect(body).toMatchObject({
      version: 1,
      ratified: true,
      baseSha: BASE,
      tier: "good",
      carriedStrands: [],
      branch: { name: BRANCH, head: BASE, created: true },
      dispatch: { status: "requested", input: { branch: BRANCH, baseSha: BASE } },
    });
    expect(w.gh.refCreates).toEqual([{ repository: REPOSITORY, branch: BRANCH, sha: BASE }]);
    expect(w.provisions).toEqual([body.runId]);
    const ratified = await w.stores.programContracts.get(w.scope.projectId, w.scope.programId);
    expect(ratified).toMatchObject({ status: "ratified", planHash: body.planHash });
    const scope = { ...w.scope, runId: body.runId };
    const run = await w.stores.runs.get(scope, body.runId);
    expect(run).toMatchObject({ status: "pending", location: "remote" });
    expect(run?.policy).toBeDefined();
    const root = await w.stores.executionNodes.get(scope, run?.rootNodeId as never);
    expect(root?.plan?.planHash).toBe(body.planHash);
    const checkpoints = (await w.stores.checkpoints.listByRun(scope)).items;
    expect(checkpoints).toHaveLength(1);
    expect(checkpoints[0]).toMatchObject({
      commitSha: BASE,
      label: "run start",
    });
    expect(checkpoints[0]?.ref).toBe(`refs/nightshift/checkpoints/${checkpoints[0]?.checkpointId}`);
    const decisions = (await w.stores.decisions.listByRun(scope)).items;
    expect(decisions).toHaveLength(1);
    expect(decisions[0]).toMatchObject({ authority: "human", choice: "a" });
    const events = (await w.stores.events.listByRun(scope)).items;
    expect(events.map((event) => event.type)).toEqual(["run.created", "checkpoint.created"]);
  });

  it("reuses a program branch where it stands and bases the run on its head", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    w.gh.heads.set(w.gh.headKey(REPOSITORY, BRANCH), OTHER);
    const response = await start(w, { expectedHead: OTHER });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      baseSha: OTHER,
      branch: { head: OTHER, created: false },
    });
    expect(w.gh.refCreates).toEqual([]);
  });

  it("writes the enriched version first when the config adds something", async () => {
    const w = await setup();
    const { secrets: _secrets, ...bare } = contractOf(w);
    await put(w, bare as ProgramContract, null);
    w.gh.files.set(
      w.gh.fileKey(REPOSITORY, BASE, "nightshift.config.json"),
      JSON.stringify({
        schemaVersion: 1,
        projectId: w.scope.projectId,
        contextDocs: [],
        verification: [{ id: "test", command: "npm test" }],
        modelPolicy: { allowedProviders: ["anthropic"], allowedModels: [], forbiddenModels: [] },
        delegationLimits: { maxDepth: 3, maxConcurrency: 4 },
        costPolicy: {},
        compute: { tier: "better" },
        defaultRisk: "low",
      }),
    );
    const response = await start(w);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ ratified: true, tier: "better" });
  });

  it("refuses a malformed config, naming the parse error, writing nothing", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    w.gh.files.set(w.gh.fileKey(REPOSITORY, BASE, "nightshift.config.json"), "{ nope");
    await refused(w, 422, /config_invalid.*not JSON/);
  });

  it("refuses a plan that is not ready", async () => {
    const w = await setup();
    await put(w, contractOf(w, { strands: [] }), null);
    await refused(w, 422, /plan_not_ready/);
  });

  it("refuses a token-written latest version nobody named", async () => {
    const w = await setup();
    await put(w, contractOf(w), null, scoped);
    await refused(w, 409, /scoped_version_unnamed/);
  });

  it("refuses a declined draft", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    const declined = await handleRequest(w.deps, {
      method: "POST",
      path: `/projects/${w.scope.projectId}/programs/${w.scope.programId}/plan-draft/decline`,
      query: {},
      body: { version: 1 },
      principal: w.user as never,
    });
    expect(declined.status).toBe(200);
    await refused(w, 409, /declined/);
  });

  it("refuses a secret the project holds no value for, naming it", async () => {
    const w = await setup();
    await put(w, contractOf(w, { secrets: ["NPM_TOKEN"] }), null);
    await refused(w, 409, /secrets_missing.*NPM_TOKEN/);
  });

  it("refuses a routing narrowing that leaves a role unrouted", async () => {
    const w = await setup();
    await put(w, contractOf(w, { routing: { harnesses: ["no-such-harness"] } }), null);
    await refused(w, 409, /policy_widening/);
  });

  it("refuses a program branch at an unexpected head", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    await refused(w, 409, new RegExp(`branch_moved.*${BASE.slice(0, 12)}.*${"d".repeat(12)}`), {
      expectedHead: "d".repeat(40),
    });
  });

  it("refuses at admission as any dispatch is: a ceiling", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    await w.stores.orgConfigs.put({
      ...defaultOrgConfig(w.orgId as never, NOW),
      version: 2,
      installations: [
        { installationId: 1, account: "wildorder", repositories: [REPOSITORY], recordedAt: NOW },
      ],
      compute: { ...DEFAULT_COMPUTE_CEILINGS, maxTier: "good" },
    });
    await refused(w, 409, /tier_over_ceiling/, { tier: "best" });
  });

  it("refuses a repository the installation does not grant", async () => {
    const w = await setup();
    await put(
      w,
      contractOf(w, {
        repository: {
          url: "https://github.com/other/thing",
          baseBranch: "main",
          programBranch: BRANCH,
        },
      }),
      null,
    );
    await refused(w, 409, /repository_not_granted/);
  });

  it("refuses while the program has a live run, naming it", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    const live = makeRun(w.f, { status: "running", location: "remote" });
    await w.stores.runs.put(live);
    await refused(w, 409, new RegExp(`program_run_live.*${live.runId}`));
    const response = await start(w);
    expect(response.body).toMatchObject({
      error: { code: "program_run_live", programId: w.scope.programId, liveRunId: live.runId },
    });
  });

  it("writes nothing to the stores when the create race is lost to another head", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    // GitHub shows no branch at the check, and has one by the create.
    w.hideBranch = true;
    w.gh.heads.set(w.gh.headKey(REPOSITORY, BRANCH), OTHER);
    await refused(w, 409, /branch_moved/);
    expect(w.gh.refCreates).toEqual([]);
  });

  it("reuses the branch when the create race is lost to the same head", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    w.hideBranch = true;
    w.gh.heads.set(w.gh.headKey(REPOSITORY, BRANCH), BASE);
    const response = await start(w);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ branch: { head: BASE, created: false } });
  });

  it("names a newer version written between preparing and committing", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    w.hook = () => put(w, contractOf(w, { objective: "Another." }), 1);
    const response = await start(w);
    expect(response.status).toBe(409);
    expect(JSON.stringify(response.body)).toMatch(/not_latest_version/);
    expect(await runsOf(w)).toEqual([]);
    expect(
      await w.stores.programContracts.get(w.scope.projectId, w.scope.programId),
    ).toBeUndefined();
    // The ref stays at base, and the next start reuses it.
    expect(w.gh.heads.get(w.gh.headKey(REPOSITORY, BRANCH))).toBe(BASE);
    const again = await start(w);
    expect(again.status).toBe(201);
    expect(again.body).toMatchObject({ version: 2, branch: { created: false } });
  });

  it("names a live run that appears at runs.put, leaving the ratification", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    const live = makeRun(w.f, { status: "running", location: "remote" });
    w.hook = () => w.stores.runs.put(live);
    const response = await start(w);
    expect(response.status).toBe(409);
    expect(JSON.stringify(response.body)).toMatch(new RegExp(`program_run_live.*${live.runId}`));
    expect(response.body).toMatchObject({
      error: { programId: w.scope.programId, liveRunId: live.runId },
    });
    expect((await runsOf(w)).map((run) => run.runId)).toEqual([live.runId]);
    expect(w.provisions).toEqual([]);
  });

  it("ends the run interrupted when admission is refused at the dispatch", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    w.hook = async () => {
      await w.stores.orgConfigs.put({
        ...defaultOrgConfig(w.orgId as never, NOW),
        version: 2,
        installations: [
          { installationId: 1, account: "wildorder", repositories: [REPOSITORY], recordedAt: NOW },
        ],
        compute: { ...DEFAULT_COMPUTE_CEILINGS, maxTier: "good" },
      });
    };
    const response = await start(w, { tier: "best" });
    expect(response.status).toBe(409);
    expect(JSON.stringify(response.body)).toMatch(/tier_over_ceiling/);
    const runs = await runsOf(w);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: "interrupted" });
    expect(runs[0]?.outcomeReason).toMatch(/not started/);
    expect(w.provisions).toEqual([]);
  });

  it("is a person's act: scoped tokens and execution principals get 403", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    const execution = {
      kind: "execution",
      projectId: w.scope.projectId,
      programId: w.scope.programId,
      runId: w.f.scope.runId,
      nodeId: w.f.rootNodeId,
      agentId: "agent_01J0000000000000000000000A",
      role: "orchestrator",
    } as Principal;
    for (const principal of [scoped, execution]) {
      const response = await start(w, {}, principal);
      expect(response.status).toBe(403);
    }
    expect(w.gh.refCreates).toEqual([]);
    expect(await runsOf(w)).toEqual([]);
  });

  it("never asks GitHub to update, force or delete a ref", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    const asked = Object.keys(w.deps.github ?? {}).filter((name) =>
      /update|force|delete/i.test(name),
    );
    expect(asked).toEqual([]);
  });
});
