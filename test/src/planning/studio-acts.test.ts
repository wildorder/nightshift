/**
 * The Studio's acts, against the local instance (S-02).
 *
 * The local control plane runs with a scripted GitHub and a recording
 * dispatcher, as `plane-start.test.ts` does. Every write below goes through the
 * clients `apps/studio/src/main.tsx` composes — `createHttpPlanActs` and
 * `createHttpDispatchControls` from `@nightshift/persistence/http/browser`, over
 * a fetch transport that carries a user's bearer — and every read through
 * `createHttpStores`. The test project may not import `apps/studio`, so the
 * pages are proven in jsdom elsewhere; this proves the same clients against the
 * real handler, `authorize` included.
 *
 * What is not driven through a Studio client, because it is not the Studio's:
 *  - the scoped token's own write of a version (the planner's act, not a person's);
 *  - the runner's heartbeats, sent as the execution principal the plane would
 *    have verified (`test-principal` bearer), and the dispatch Lambda's and the
 *    reconciler's writes (instance launched, snapshot retained), made on the
 *    plane's own stores as `handler-remote.test.ts` does;
 *  - the decisions an irreversible correction rests on, seeded in the plane's stores.
 */
import { createHash } from "node:crypto";
import {
  encodeTestPrincipal,
  type LocalControlPlane,
  type ScriptedGitHubStart,
  scriptedGitHubStart,
  startLocalControlPlane,
} from "@nightshift/api/testing";
import {
  type ComputeTier,
  CreateScopedTokenResponseSchema,
  type Dispatch,
  defaultOrgConfig,
  type PlanDraft,
  PlanDraftVersionResponseSchema,
  type ProgramContract,
  type Run,
} from "@nightshift/contracts";
import {
  createFixedClock,
  createFixtures,
  type Fixtures,
  type GitHubAppClient,
  makeDecision,
  makeMembership,
  makeProgramContract,
  makeProject,
  nextUserId,
  type RunScope,
} from "@nightshift/core";
import {
  ControlPlaneError,
  createFetchTransport,
  createHttpDispatchControls,
  createHttpPlanActs,
  createHttpStores,
  routes,
  send,
  type Transport,
} from "@nightshift/persistence/http/browser";
import { createInMemoryStores, type InMemoryStores } from "@nightshift/persistence/memory";
import { afterEach, describe, expect, it } from "vitest";

const NOW = "2026-10-23T10:00:00.000Z";
const REPOSITORY = "wildorder/fixture";
const BRANCH = "program/fixture";
const HEAD = "a".repeat(40);
const PLAN = "# Fixture\n\n## Strands\n\n### S-01 The API\n\nA route.\n";
const sha256 = (input: string): string => createHash("sha256").update(input).digest("hex");

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup().catch(() => {});
});

interface World {
  readonly f: Fixtures;
  readonly plane: LocalControlPlane;
  readonly stores: InMemoryStores;
  readonly gh: ScriptedGitHubStart;
  readonly provisions: string[];
  readonly orgId: string;
  readonly userId: string;
  readonly projectId: string;
  /** The Studio's clients, as `main.tsx` composes them, signed in as the user. */
  readonly acts: ReturnType<typeof createHttpPlanActs>;
  readonly dispatches: ReturnType<typeof createHttpDispatchControls>;
  readonly reads: ReturnType<typeof createHttpStores>;
  readonly transport: Transport;
}

const setup = async (): Promise<World> => {
  const f = createFixtures();
  const stores = createInMemoryStores({ now: () => NOW as never });
  const userId = nextUserId(f);
  const orgId = f.ids.next("org");
  await stores.memberships.put(makeMembership(userId, orgId));
  const project = makeProject(f, { orgId });
  await stores.projects.put(project);
  await stores.orgConfigs.put({
    ...defaultOrgConfig(orgId as never, NOW),
    version: 1,
    installations: [
      { installationId: 1, account: "wildorder", repositories: [REPOSITORY], recordedAt: NOW },
    ],
  });

  const gh = scriptedGitHubStart();
  gh.heads.set(gh.headKey(REPOSITORY, "main"), HEAD);
  const github = {
    ...gh,
    branchHead: async (_id: number, repository: string, branch: string) =>
      gh.heads.get(gh.headKey(repository, branch)),
    defaultBranch: async () => "main",
    readToken: async () => ({ token: "t", expiresAt: NOW }),
  } as unknown as GitHubAppClient;
  const provisions: string[] = [];
  const principal = { kind: "user", userId, activeOrg: orgId } as const;
  const plane = await startLocalControlPlane({
    stores,
    principal: principal as never,
    clock: createFixedClock(Date.parse(NOW)),
    github: github as never,
    dispatcher: {
      provision: async (scope: { runId: string }) => void provisions.push(scope.runId),
    } as never,
  });
  cleanups.push(() => plane.close());

  // The Studio's session: a bearer that names the user, as the local token does.
  const transport = createFetchTransport({
    endpoint: plane.url,
    tokens: { idToken: async () => encodeTestPrincipal(principal as never) },
  });
  return {
    f,
    plane,
    stores,
    gh,
    provisions,
    orgId,
    userId,
    projectId: f.scope.projectId,
    acts: createHttpPlanActs({ transport }),
    dispatches: createHttpDispatchControls({ transport }),
    reads: createHttpStores({ transport, actingOrg: orgId as never }),
    transport,
  };
};

const contractOf = (
  w: World,
  programId: string,
  overrides: Partial<ProgramContract> = {},
): ProgramContract =>
  makeProgramContract(w.f, {
    programId: programId as never,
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

const newProgram = (w: World): { projectId: never; programId: never } => ({
  projectId: w.projectId as never,
  programId: w.f.ids.next("prog") as never,
});

/** A version put as a planner puts it: documents uploaded, then `POST …/versions`, under `bearer`. */
const putVersion = async (
  w: World,
  scope: { projectId: never; programId: never },
  contract: ProgramContract,
  basedOn: number | null,
  bearer?: string,
): Promise<void> => {
  const store = async (text: string): Promise<string> => {
    const hash = sha256(text);
    await w.plane.deps.plans?.put(
      scope as never,
      hash,
      new TextEncoder().encode(text),
      "text/plain",
    );
    return hash;
  };
  const response = await fetch(`${w.plane.url}${routes.planDraftVersions(scope)}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(bearer === undefined ? {} : { authorization: `Bearer ${bearer}` }),
    },
    body: JSON.stringify({
      contractSha256: await store(JSON.stringify(contract)),
      planSha256: await store(PLAN),
      basedOn,
    }),
  });
  expect(response.status, await response.text()).toBeLessThan(300);
};

const refusal = async (promise: Promise<unknown>): Promise<ControlPlaneError> => {
  const error = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(ControlPlaneError);
  return error as ControlPlaneError;
};

const draftOf = async (w: World, scope: { projectId: never; programId: never }) => {
  const draft = await w.reads.planDrafts.get(scope.projectId, scope.programId);
  if (draft === undefined) throw new Error("no draft");
  return draft as PlanDraft;
};

const userIs = (w: World) => ({ kind: "user", userId: w.userId });

describe("a person's acts on a draft, through the Studio's clients", () => {
  it("answers a decision as a new version by the user, and re-reads the check", async () => {
    const w = await setup();
    const scope = newProgram(w);
    const open = contractOf(w, scope.programId, {
      decisions: [{ id: "D-01", question: "Which?", options: ["a", "b"], touches: "all" }],
    });
    await putVersion(w, scope, open, null);
    const before = PlanDraftVersionResponseSchema.parse(
      await send(w.transport, { method: "GET", path: routes.planDraftVersion(scope, 1) }),
    );
    expect(before.check.ready).toBe(false);

    const answered = await w.acts.answer(scope, {
      decisionId: "D-01",
      answer: "b",
      rationale: "because",
      basedOn: 1,
    });
    expect(answered.version).toMatchObject({
      version: 2,
      author: userIs(w),
      act: { kind: "answer", decisionId: "D-01", answer: "b", rationale: "because" },
    });
    expect(answered.check.ready).toBe(true);

    // Re-read as the Studio does: the stores and the version route.
    const stored = await w.reads.planDrafts.getVersion(scope.projectId, scope.programId, 2);
    expect(stored).toMatchObject({ author: userIs(w), act: { kind: "answer" } });
    const reread = PlanDraftVersionResponseSchema.parse(
      await send(w.transport, { method: "GET", path: routes.planDraftVersion(scope, 2) }),
    );
    expect(reread.check).toEqual(answered.check);
    expect((await draftOf(w, scope)).latestVersion).toBe(2);
  });

  it("records a request for changes and a decline, each by the user with its note", async () => {
    const w = await setup();
    const first = newProgram(w);
    await putVersion(w, first, contractOf(w, first.programId), null);
    const changed = await w.acts.requestChanges(first, 1, "tighten the scope");
    expect(changed.state).toBe("draft");
    expect(changed.acts.at(-1)).toMatchObject({
      kind: "changes_requested",
      version: 1,
      by: userIs(w),
      note: "tighten the scope",
    });
    expect((await draftOf(w, first)).acts.at(-1)).toMatchObject({
      kind: "changes_requested",
      by: userIs(w),
    });

    const second = newProgram(w);
    await putVersion(w, second, contractOf(w, second.programId), null);
    const declined = await w.acts.decline(second, 1, "not this quarter");
    expect(declined.state).toBe("declined");
    expect(declined.acts.at(-1)).toMatchObject({
      kind: "declined",
      version: 1,
      by: userIs(w),
      note: "not this quarter",
    });
    const read = await draftOf(w, second);
    expect(read.state).toBe("declined");
    expect(read.acts.at(-1)).toMatchObject({ by: userIs(w), note: "not this quarter" });
    // A declined draft cannot be started.
    const restarted = await w.acts.start(second, { version: 1 }).then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    expect(String((restarted as Error).message)).toContain("declined");
    expect(w.provisions).toEqual([]);
  });
});

/** A planner's scoped token, minted by the user (setup), granted this project. */
const mintScoped = async (w: World): Promise<string> => {
  const response = await fetch(`${w.plane.url}/orgs/${w.orgId}/tokens`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${encodeTestPrincipal({ kind: "user", userId: w.userId, activeOrg: w.orgId } as never)}`,
    },
    body: JSON.stringify({ name: "outside-planner", projectIds: [w.projectId], role: "planner" }),
  });
  expect(response.status, await response.clone().text()).toBe(201);
  return CreateScopedTokenResponseSchema.parse(await response.json()).token;
};

/** A drafted plan by a scoped token, started by the user naming its version. */
const startedRun = async (
  w: World,
  tier: ComputeTier = "good",
): Promise<{ scope: RunScope; runId: string; program: { projectId: never; programId: never } }> => {
  const program = newProgram(w);
  const token = await mintScoped(w);
  await putVersion(w, program, contractOf(w, program.programId), null, token);
  const started = await w.acts.start(program, { version: 1, tier });
  const scope = { ...program, runId: started.runId } as unknown as RunScope;
  return { scope, runId: started.runId, program };
};

describe("starting a plan a scoped token wrote", () => {
  it("refuses a start that does not name the version, and accepts one that does", async () => {
    const w = await setup();
    const program = newProgram(w);
    const token = await mintScoped(w);
    await putVersion(w, program, contractOf(w, program.programId), null, token);
    const written = await w.reads.planDrafts.getVersion(program.projectId, program.programId, 1);
    expect(written?.author.kind).toBe("scoped");

    const unnamed = await refusal(w.acts.start(program, { tier: "good" }));
    expect(unnamed).toMatchObject({ status: 409, code: "scoped_version_unnamed" });
    expect(w.provisions).toEqual([]);
    expect(w.gh.refCreates).toEqual([]);
    expect((await draftOf(w, program)).state).not.toBe("ratified");

    const started = await w.acts.start(program, { version: 1, tier: "good" });
    expect(started).toMatchObject({
      version: 1,
      ratified: true,
      baseSha: HEAD,
      branch: { name: BRANCH, created: true },
      dispatch: { status: "requested", tier: "good" },
    });
    // The dispatch is accepted: the plane asked its dispatcher to provision.
    expect(w.provisions).toEqual([started.runId]);
    expect(w.gh.refCreates).toEqual([{ repository: REPOSITORY, branch: BRANCH, sha: HEAD }]);

    const draft = await draftOf(w, program);
    expect(draft.state).toBe("ratified");
    expect(draft.acts.at(-1)).toMatchObject({
      kind: "ratified",
      version: 1,
      by: userIs(w),
      planHash: started.planHash,
    });

    // The run exists at the returned id, and so does its dispatch.
    const run = await w.reads.runs.get(
      { ...program, runId: started.runId } as never,
      started.runId as never,
    );
    expect(run).toMatchObject({
      runId: started.runId,
      status: "pending",
      location: "remote",
    } satisfies Partial<Run>);
    const dispatch = await w.reads.dispatches.get({ ...program, runId: started.runId } as never);
    expect(dispatch).toMatchObject({ status: "requested", generation: 1 });
  });

  it("refuses an unconfirmed irreversible correction, and starts once it is confirmed", async () => {
    const w = await setup();
    // An earlier run's irreversible decision, and the human decision that reverses it.
    const earlierNode = w.f.ids.next("node") as never;
    const original = makeDecision(w.f, earlierNode, { reversibility: "irreversible" });
    const reversal = makeDecision(w.f, earlierNode, {
      authority: "human",
      supersedesDecisionId: original.decisionId,
    });
    await w.stores.decisions.put(original);
    await w.stores.decisions.put(reversal);

    const program = newProgram(w);
    await putVersion(
      w,
      program,
      contractOf(w, program.programId, {
        corrects: [
          {
            programId: w.f.scope.programId,
            runId: w.f.scope.runId,
            decisionId: original.decisionId,
            reversedBy: reversal.decisionId,
          },
        ],
      }),
      null,
    );
    const refused = await refusal(w.acts.start(program, { version: 1 }));
    expect(refused).toMatchObject({ status: 422, code: "irreversible_unconfirmed" });
    expect(refused.message).toContain(original.decisionId);
    expect(w.provisions).toEqual([]);
    expect(w.gh.refCreates).toEqual([]);
    expect((await draftOf(w, program)).state).not.toBe("ratified");

    const started = await w.acts.start(program, {
      version: 1,
      confirmIrreversible: [original.decisionId],
    });
    expect(started.dispatch.status).toBe("requested");
    expect(w.provisions).toEqual([started.runId]);
  });
});

/** A heartbeat as the runner sends it, under the engine's execution principal. */
const beat = async (
  w: World,
  scope: RunScope,
  dispatch: Dispatch,
  extra: Record<string, unknown> = {},
) => {
  const engine = {
    kind: "execution",
    ...scope,
    nodeId: (await w.stores.executionNodes.listByRun(scope)).items[0]?.executionNodeId,
    agentId: dispatch.engineAgentId,
    role: "engine",
    generation: dispatch.generation,
  };
  const response = await fetch(`${w.plane.url}${routes.dispatchHeartbeat(scope)}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${encodeTestPrincipal(engine as never)}`,
    },
    body: JSON.stringify({
      generation: dispatch.generation,
      meteredSeconds: 60,
      samples: [{ memoryPct: 20, cpuPct: 30, diskPct: 10, swapUsed: false, oomKills: 0 }],
      ...extra,
    }),
  });
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  return body as { status: string; stop: boolean };
};

const dispatchOf = async (w: World, scope: RunScope): Promise<Dispatch> => {
  const dispatch = await w.stores.dispatches.get(scope);
  if (dispatch === undefined) throw new Error("no dispatch");
  return dispatch;
};

/** The dispatch Lambda having launched the machine for the generation at hand. */
const launched = async (w: World, scope: RunScope): Promise<Dispatch> => {
  const next: Dispatch = {
    ...(await dispatchOf(w, scope)),
    status: "provisioning",
    instanceId: "i-1",
    volumeId: "vol-1",
    availabilityZone: "us-west-2a",
  };
  await w.stores.dispatches.put(next);
  return next;
};

/** The runner reporting ready, then running. */
const bringToRunning = async (w: World, scope: RunScope): Promise<void> => {
  const dispatch = await launched(w, scope);
  expect(await beat(w, scope, dispatch, { report: "ready", setupSeconds: 12 })).toMatchObject({
    status: "ready",
  });
  expect(await beat(w, scope, dispatch, { report: "running" })).toMatchObject({
    status: "running",
    stop: false,
  });
};

/** The runner reporting the machine stopped, as it does when told to stop. */
const runnerStops = async (w: World, scope: RunScope) =>
  beat(w, scope, await dispatchOf(w, scope), { report: "stopped" });

/** The reconciler, once the machine is gone: the volume snapshotted and deleted. */
const retainSnapshot = async (w: World, scope: RunScope, snapshotId: string): Promise<void> => {
  const dispatch = await dispatchOf(w, scope);
  await w.stores.dispatches.put({
    ...dispatch,
    cleanup: { snapshotId, snapshotTakenAt: NOW as never, volumeDeleted: true, failures: [] },
  });
};

const runStatus = async (w: World, scope: RunScope) =>
  (await w.reads.runs.get(scope, scope.runId))?.status;

describe("the dispatch lifecycle, as the plane runs it", () => {
  it("pauses to stopping, settles to stopped, resumes as a replacement, pauses again", async () => {
    const w = await setup();
    const { scope, runId } = await startedRun(w);
    expect(w.provisions).toEqual([runId]);
    await bringToRunning(w, scope);

    const paused = await w.dispatches.pause(scope);
    expect(paused).toMatchObject({ status: "stopping", failure: { code: "paused" } });
    expect(await runStatus(w, scope)).toBe("pending");

    // The runner finds it must stop and says so; the reconciler keeps a snapshot.
    expect(await runnerStops(w, scope)).toMatchObject({ status: "stopped", stop: true });
    await retainSnapshot(w, scope, "snap-1");
    const stopped = await w.reads.dispatches.get(scope);
    expect(stopped).toMatchObject({
      status: "stopped",
      failure: { code: "paused" },
      cleanup: { snapshotId: "snap-1" },
    });
    expect(await runStatus(w, scope)).toBe("pending");

    const resumed = await w.dispatches.resume(scope);
    expect(resumed).toMatchObject({ status: "provisioning", generation: 2 });
    expect(resumed.attempts.at(-1)).toMatchObject({ generation: 2, reason: "resume" });
    expect(w.provisions).toEqual([runId, runId]);

    // The replacement machine comes up, and is paused again.
    await bringToRunning(w, scope);
    expect(await w.dispatches.pause(scope)).toMatchObject({
      status: "stopping",
      generation: 2,
      failure: { code: "paused" },
    });
    expect(await runnerStops(w, scope)).toMatchObject({ status: "stopped", stop: true });
    await retainSnapshot(w, scope, "snap-2");
    expect(await w.reads.dispatches.get(scope)).toMatchObject({
      status: "stopped",
      generation: 2,
      failure: { code: "paused" },
      cleanup: { snapshotId: "snap-2" },
    });
    expect(await runStatus(w, scope)).toBe("pending");
  });

  it("cancels a run whose paused dispatch has stopped, and then refuses to resume it", async () => {
    const w = await setup();
    const { scope } = await startedRun(w);
    await bringToRunning(w, scope);
    await w.dispatches.pause(scope);
    await runnerStops(w, scope);
    await retainSnapshot(w, scope, "snap-1");

    // The dispatch had already stopped, so it answers as it stands (its failure
    // still says `paused`); the run, though, ends cancelled at once.
    const cancelled = await w.dispatches.cancel(scope);
    expect(cancelled.status).toBe("stopped");
    expect(await w.reads.runs.get(scope, scope.runId)).toMatchObject({
      status: "cancelled",
      outcomeReason: "Cancelled by the operator.",
    });

    const refused = await refusal(w.dispatches.resume(scope));
    expect(refused).toMatchObject({ status: 409, code: "cannot_resume" });
    expect(refused.message).toContain("nightshift run");
    expect(w.provisions).toHaveLength(1);
  });

  it("refuses to resume a stopped dispatch with no retained snapshot, and cancel ends the run", async () => {
    const w = await setup();
    const { scope } = await startedRun(w);
    await bringToRunning(w, scope);
    await w.dispatches.pause(scope);
    await runnerStops(w, scope);
    expect(await w.reads.dispatches.get(scope)).toMatchObject({ status: "stopped" });

    const refused = await refusal(w.dispatches.resume(scope));
    expect(refused).toMatchObject({
      status: 409,
      code: "cannot_resume",
      message: "no snapshot was retained for this run",
    });
    expect(w.provisions).toHaveLength(1);
    expect(await runStatus(w, scope)).toBe("pending");

    await w.dispatches.cancel(scope);
    expect(await w.reads.runs.get(scope, scope.runId)).toMatchObject({ status: "cancelled" });
  });

  it("cancels a run before its machine exists, ending it at once", async () => {
    const w = await setup();
    const { scope } = await startedRun(w);
    const cancelled = await w.dispatches.cancel(scope);
    expect(cancelled).toMatchObject({ status: "stopped", failure: { code: "cancelled" } });
    expect(await runStatus(w, scope)).toBe("cancelled");
  });

  it("answers stopping to a cancel of a running dispatch, and ends the run once the machine has stopped", async () => {
    const w = await setup();
    const { scope } = await startedRun(w);
    await bringToRunning(w, scope);

    const cancelled = await w.dispatches.cancel(scope);
    expect(cancelled).toMatchObject({ status: "stopping", failure: { code: "cancelled" } });
    expect(await runStatus(w, scope)).toBe("pending");

    expect(await runnerStops(w, scope)).toMatchObject({ status: "stopped", stop: true });
    expect(await w.reads.dispatches.get(scope)).toMatchObject({
      status: "stopped",
      failure: { code: "cancelled" },
    });
    // The run ends cancelled when the plane next follows the settled dispatch
    // (the reconciler's sweep); nothing here resumes it meanwhile.
    expect((await refusal(w.dispatches.resume(scope))).code).toBe("cannot_resume");
  });
});
