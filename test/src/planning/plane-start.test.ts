/**
 * The plane-side start (`program.start`) against the CLI's start.
 *
 * A start made through the HTTP surface of the local control plane, as a user,
 * with a scripted GitHub, writes the records a run started the CLI's way
 * (`startRun` with location remote, over the same ratified plan and the same
 * base) writes. Both are read back, normalised, and compared field by field.
 *
 * Differences that are inherent, and normalised:
 *  - every generated id (run, node, checkpoint, decision, event) is replaced by
 *    its ordinal of first appearance, and so are the ids inside keys and refs;
 *  - every timestamp is replaced by `<at>`: the two starts ran on two clocks;
 *  - the checkpoint's git ref is *named* identically (`refs/nightshift/
 *    checkpoints/<id>`) but only the CLI writes it into a clone; the plane has
 *    no clone and writes the record only. The test asserts that asymmetry;
 *  - the plane's run goes on to a dispatch, which the CLI's start does not make
 *    (the CLI dispatches in a later step); the dispatch is asserted apart.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type LocalControlPlane,
  type ScriptedGitHubStart,
  scriptedGitHubStart,
  startLocalControlPlane,
} from "@nightshift/api/testing";
import {
  type Checkpoint,
  type Decision,
  defaultOrgConfig,
  type Event,
  type ExecutionNode,
  type ProgramContract,
  type Run,
  StartProgramResponseSchema,
} from "@nightshift/contracts";
import {
  createFixedClock,
  createFixtures,
  createUlidIdGenerator,
  type Fixtures,
  type GitHubAppClient,
  makeJobContract,
  makeMembership,
  makeNode,
  makeProgramContract,
  makeProject,
  nextUserId,
  type RunScope,
} from "@nightshift/core";
import { nodeGitRunner, startRun } from "@nightshift/execution";
import { createInMemoryStores, type InMemoryStores } from "@nightshift/persistence/memory";
import { afterEach, describe, expect, it } from "vitest";

const NOW = "2026-10-23T10:00:00.000Z";
const REPOSITORY = "wildorder/fixture";
const BRANCH = "program/fixture";
const PLAN = "# Fixture\n\n## Strands\n\n### S-01 The API\n\nA route.\n";
const sha256 = (input: string): string => createHash("sha256").update(input).digest("hex");

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup().catch(() => {});
});

interface World {
  readonly f: Fixtures;
  readonly plane: LocalControlPlane;
  /** The plane's records. */
  readonly stores: InMemoryStores;
  /** The CLI's records, in a store of its own. */
  readonly cliStores: InMemoryStores;
  readonly gh: ScriptedGitHubStart;
  readonly provisions: string[];
  readonly repo: string;
  readonly scope: { projectId: string; programId: string };
  /** The commit the base branch stands at, in the clone and at the scripted GitHub. */
  readonly first: string;
  git(...args: string[]): string;
}

const setup = async (): Promise<World> => {
  const f = createFixtures();
  const clock = createFixedClock(Date.parse(NOW));
  const stores = createInMemoryStores({ now: () => NOW as never });
  const cliStores = createInMemoryStores({ now: () => NOW as never });
  const subject = nextUserId(f);
  const orgId = f.ids.next("org");
  await stores.memberships.put(makeMembership(subject, orgId));
  const project = makeProject(f, { orgId });
  await stores.projects.put(project);
  await cliStores.projects.put(project);
  const orgConfig = {
    ...defaultOrgConfig(orgId as never, NOW),
    version: 1,
    installations: [
      { installationId: 1, account: "wildorder", repositories: [REPOSITORY], recordedAt: NOW },
    ],
  };
  await stores.orgConfigs.put(orgConfig);
  await cliStores.orgConfigs.put(orgConfig);

  // The CLI's clone: main, and the program branch cut from it.
  const root = await mkdtemp(join(tmpdir(), "nightshift-plane-start-"));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const repo = join(root, "repo");
  const git = (...args: string[]): string =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.test", "-C", repo, ...args],
      { encoding: "utf8" },
    ).trim();
  execFileSync("git", ["init", "--initial-branch=main", repo]);
  git("commit", "--allow-empty", "-m", "the base");
  const first = git("rev-parse", "HEAD");

  // The scripted GitHub holds main where the clone has it.
  const gh = scriptedGitHubStart();
  gh.heads.set(gh.headKey(REPOSITORY, "main"), first);
  const provisions: string[] = [];
  const github = {
    ...gh,
    branchHead: async (_id: number, repository: string, branch: string) =>
      gh.heads.get(gh.headKey(repository, branch)),
    defaultBranch: async () => "main",
    readToken: async () => ({ token: "t", expiresAt: NOW }),
  } as unknown as GitHubAppClient;
  const plane = await startLocalControlPlane({
    stores,
    principal: { kind: "user", userId: subject, activeOrg: orgId } as never,
    clock,
    github: github as never,
    dispatcher: {
      provision: async (scope: { runId: string }) => void provisions.push(scope.runId),
    } as never,
  });
  cleanups.push(() => plane.close());
  return {
    f,
    plane,
    stores,
    cliStores,
    gh,
    provisions,
    repo,
    scope: { projectId: f.scope.projectId, programId: f.scope.programId },
    first,
    git,
  };
};

const contractOf = (w: World): ProgramContract =>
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
      { id: "D-02", question: "Only one?", options: ["x"], touches: "all", answer: "x" },
    ],
  });

const programPath = (w: World): string =>
  `${w.plane.url}/projects/${w.scope.projectId}/programs/${w.scope.programId}`;

const call = async (url: string, method: string, body?: object) => {
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: (await response.json().catch(() => undefined)) as never };
};

/** A drafted plan, put as a person puts it: documents uploaded, then a version. */
const draft = async (w: World, contract: ProgramContract): Promise<void> => {
  const store = async (text: string): Promise<string> => {
    const hash = sha256(text);
    await w.plane.deps.plans?.put(
      w.scope as never,
      hash,
      new TextEncoder().encode(text),
      "text/plain",
    );
    return hash;
  };
  const put = await call(`${programPath(w)}/plan-draft/versions`, "POST", {
    contractSha256: await store(JSON.stringify(contract)),
    planSha256: await store(PLAN),
    basedOn: null,
  });
  expect(put.status).toBeLessThan(300);
};

const startOnPlane = async (w: World) => {
  const response = await call(`${programPath(w)}/starts`, "POST", {});
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return StartProgramResponseSchema.parse(response.body);
};

/** The CLI's start, over what the plane ratified, in the clone, with location remote. */
const startAsCli = async (w: World) => {
  const ratified = await w.stores.programContracts.get(
    w.scope.projectId as never,
    w.scope.programId as never,
  );
  if (ratified === undefined) throw new Error("the plane ratified nothing");
  await w.cliStores.programContracts.put(ratified);
  return startRun(
    {
      stores: w.cliStores,
      clock: createFixedClock(Date.parse(NOW)),
      ids: createUlidIdGenerator(createFixedClock(Date.parse(NOW))),
      git: nodeGitRunner,
    },
    { program: ratified, repoPath: w.repo, planText: PLAN, location: "remote" },
  );
};

const recordsOf = async (stores: InMemoryStores, scope: RunScope) => ({
  run: await stores.runs.get(scope, scope.runId),
  nodes: (await stores.executionNodes.listByRun(scope)).items,
  checkpoints: (await stores.checkpoints.listByRun(scope)).items,
  decisions: (await stores.decisions.listByRun(scope)).items,
  events: (await stores.events.listByRun(scope)).items,
});

interface Normalised {
  run: Run;
  nodes: ExecutionNode[];
  checkpoints: Checkpoint[];
  decisions: Decision[];
  events: Event[];
}

/** Ids by ordinal of first appearance, and every timestamp as `<at>`. */
const normalise = (value: unknown): Normalised => {
  const seen = new Map<string, string>();
  const text = JSON.stringify(value)
    .replace(/\b(run|node|ckpt|dec|evt)_[0-9A-Za-z]{20,}\b/g, (id, kind: string) => {
      if (!seen.has(id)) seen.set(id, `<${kind}-${seen.size + 1}>`);
      return seen.get(id) as string;
    })
    .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, "<at>");
  return JSON.parse(text);
};

/** Both sides' records, normalised, compared one named piece at a time. */
const expectEquivalent = async (w: World, planeRun: RunScope, cliRun: RunScope): Promise<void> => {
  const plane = await recordsOf(w.stores, planeRun);
  const cli = await recordsOf(w.cliStores, cliRun);
  const both = { plane: normalise(plane), cli: normalise(cli) };

  const planeRecord = both.plane.run;
  const cliRecord = both.cli.run;
  // run: status, location, policy, carriedStrands, and the rest of the record.
  expect(planeRecord.status).toBe("pending");
  expect(planeRecord.location).toBe("remote");
  expect(planeRecord.status).toBe(cliRecord.status);
  expect(planeRecord.location).toBe(cliRecord.location);
  expect(planeRecord.policy).toEqual(cliRecord.policy);
  expect(planeRecord.carriedStrands).toEqual(cliRecord.carriedStrands);
  expect(both.plane.run).toEqual(both.cli.run);

  // root node and its plan stamp.
  expect(both.plane.nodes).toHaveLength(1);
  expect(both.plane.nodes[0]?.plan).toBeDefined();
  expect(both.plane.nodes[0]?.plan).toEqual(both.cli.nodes[0]?.plan);
  expect(both.plane.nodes).toEqual(both.cli.nodes);

  // checkpoint: the same commit, label and ref name.
  expect(both.plane.checkpoints).toHaveLength(1);
  expect(both.plane.checkpoints[0]?.commitSha).toBe(both.cli.checkpoints[0]?.commitSha);
  expect(both.plane.checkpoints[0]?.label).toBe("run start");
  expect(both.plane.checkpoints).toEqual(both.cli.checkpoints);

  // planned decisions: context, choice, authority, and the rest.
  expect(both.plane.decisions).toHaveLength(2);
  expect(both.plane.decisions.map((d) => d.context)).toEqual(
    both.cli.decisions.map((d) => d.context),
  );
  expect(both.plane.decisions.map((d) => d.choice)).toEqual(["a", "x"]);
  for (const d of both.plane.decisions) expect(d.authority).toBe("human");
  expect(both.plane.decisions).toEqual(both.cli.decisions);

  // start events.
  expect(both.plane.events.map((e) => e.type)).toEqual(["run.created", "checkpoint.created"]);
  expect(both.plane.events).toEqual(both.cli.events);
};

/** The git ref the CLI wrote and the plane, with no clone, does not. */
const cliWroteRef = (w: World, started: { checkpoint: { ref: string } }): void => {
  expect(w.git("rev-parse", started.checkpoint.ref)).toMatch(/^[0-9a-f]{40}$/);
  expect(w.gh.refCreates.map((made) => made.branch)).not.toContain(started.checkpoint.ref);
};

describe("a plane-side start against a CLI start", () => {
  it("writes the records a remote CLI run writes, cutting the program branch at the base", async () => {
    const w = await setup();
    await draft(w, contractOf(w));
    const started = await startOnPlane(w);
    expect(started).toMatchObject({
      ratified: true,
      baseSha: w.first,
      carriedStrands: [],
      branch: { name: BRANCH, head: w.first, created: true },
      dispatch: { status: "requested" },
    });
    // The plane cut the branch at GitHub, create-only, and dispatched once.
    expect(w.gh.refCreates).toEqual([{ repository: REPOSITORY, branch: BRANCH, sha: w.first }]);
    expect(w.provisions).toEqual([started.runId]);

    // The CLI's side: the program branch the clone has is cut at the same base.
    w.git("branch", BRANCH, w.first);
    const cli = await startAsCli(w);
    expect(cli.baseCommit).toBe(w.first);
    expect(cli.program.planHash).toBe(started.planHash);

    await expectEquivalent(
      w,
      { ...w.scope, runId: started.runId } as RunScope,
      cli.run as RunScope,
    );
    cliWroteRef(w, cli);
  });

  it("uses an existing program branch where it stands, writing no ref", async () => {
    const w = await setup();
    await draft(w, contractOf(w));
    // The branch exists, ahead of main.
    w.git("checkout", "-b", BRANCH);
    w.git("commit", "--allow-empty", "-m", "ahead of main");
    const head = w.git("rev-parse", "HEAD");
    w.gh.heads.set(w.gh.headKey(REPOSITORY, BRANCH), head);

    const started = await startOnPlane(w);
    expect(started).toMatchObject({
      baseSha: head,
      branch: { name: BRANCH, head, created: false },
    });
    expect(w.gh.refCreates).toEqual([]);
    expect(w.gh.heads.get(w.gh.headKey(REPOSITORY, BRANCH))).toBe(head);

    const cli = await startAsCli(w);
    expect(cli.baseCommit).toBe(head);
    await expectEquivalent(
      w,
      { ...w.scope, runId: started.runId } as RunScope,
      cli.run as RunScope,
    );
    const events = (await recordsOf(w.stores, { ...w.scope, runId: started.runId } as RunScope))
      .events;
    expect(events[0]?.payload).toMatchObject({ baseCommit: head });
  });
});

/** An earlier run of the plan that built S-01 and had the merge queue land its job at `first`. */
const landEarlier = async (w: World) => {
  const earlier = await startOnPlane(w);
  const earlierScope = { ...w.scope, runId: earlier.runId } as RunScope;
  const strandJob = makeJobContract(w.f, {
    ...earlierScope,
    kind: "orchestrate",
    strandId: "S-01",
  });
  await w.stores.jobContracts.put(strandJob);
  const root = (await w.stores.executionNodes.listByRun(earlierScope)).items[0];
  if (root === undefined) throw new Error("no root node");
  const strand = makeNode(w.f, root.executionNodeId, {
    ...earlierScope,
    kind: "sub-program",
    status: "integrated",
    jobContractId: strandJob.jobContractId,
  });
  const job = makeNode(w.f, strand.executionNodeId, {
    ...earlierScope,
    kind: "job",
    depth: 2,
    status: "integrated",
    commitSha: w.first,
  });
  await w.stores.executionNodes.put(strand);
  await w.stores.executionNodes.put(job);
  const open = (await w.stores.runs.get(earlierScope, earlier.runId)) as Run;
  const finished: Run = { ...open, status: "failed", endedAt: NOW as never };
  await w.stores.runs.put(finished);
  // The branch has since moved on, and holds the landed commit.
  w.git("branch", BRANCH, w.first);
  w.git("checkout", BRANCH);
  w.git("commit", "--allow-empty", "-m", "moved on");
  const head = w.git("rev-parse", "HEAD");
  w.gh.heads.set(w.gh.headKey(REPOSITORY, BRANCH), head);
  return { earlier, finished, root, strandJob, strand, job, head };
};

describe("carry-over through compare", () => {
  it("carries nothing while GitHub does not say the landed commit is on the base", async () => {
    const w = await setup();
    await draft(w, contractOf(w));
    await landEarlier(w);
    const second = await startOnPlane(w);
    expect(second.carriedStrands).toEqual([]);
    const run = await w.stores.runs.get(
      { ...w.scope, runId: second.runId } as RunScope,
      second.runId,
    );
    expect(run?.carriedStrands).toBeUndefined();
  });

  it("carries a strand an earlier run landed, as the CLI does over the same base", async () => {
    const w = await setup();
    await draft(w, contractOf(w));
    const { earlier, finished, root, strandJob, strand, job, head } = await landEarlier(w);
    // GitHub's compare says the landed commit is behind the base's head.
    w.gh.ancestry.set(w.gh.ancestryKey(REPOSITORY, w.first, head), 1);
    const second = await startOnPlane(w);
    expect(second.ratified).toBe(false);
    expect(second.carriedStrands).toEqual([
      { strandId: "S-01", fromRunId: earlier.runId, landed: [w.first] },
    ]);

    // The CLI over the same earlier records and the same base carries the same.
    await w.cliStores.runs.put(finished);
    await w.cliStores.executionNodes.put(root);
    await w.cliStores.jobContracts.put(strandJob);
    await w.cliStores.executionNodes.put(strand);
    await w.cliStores.executionNodes.put(job);
    const cli = await startAsCli(w);
    expect(cli.run.carriedStrands).toEqual(second.carriedStrands);
    expect(cli.baseCommit).toBe(head);
    await expectEquivalent(w, { ...w.scope, runId: second.runId } as RunScope, cli.run as RunScope);
  });
});
