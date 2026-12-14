/**
 * The memory plan acts and dispatch controls `mountStudio` provides: they mirror
 * the plane's rules as far as a fake can, so page tests can lean on them.
 */
import {
  createFixtures,
  type Fixtures,
  makeDispatch,
  makePlanDraftVersion,
  makeProgramContract,
  makeRun,
  reconcilePlanDraftWrite,
  rejectionOf,
} from "@nightshift/core";
import type { InMemoryStores } from "@nightshift/persistence/memory";
import { describe, expect, it } from "vitest";
import { mountStudio } from "./test-support.js";

const sha = (c: string) => c.repeat(64);
const ref = (c: string) => ({ uri: `s3://plans/${c}`, sha256: sha(c), sizeBytes: 10 });
const decision = {
  id: "D-01",
  question: "Which store?",
  options: ["dynamo", "s3"],
  leaning: "dynamo",
  touches: "all",
};

const seedDraft = (documents: boolean) => async (stores: InMemoryStores, f: Fixtures) => {
  void documents;
  const at = "2026-09-01T10:00:00.000Z";
  await stores.planDrafts.appendVersion(
    makePlanDraftVersion(f, { contract: ref("1"), plan: ref("2"), planHash: sha("a") }),
    () => reconcilePlanDraftWrite({ scope: f.scope, basedOn: null, at }).draft,
  );
};

const documentsOf = (f: Fixtures) => ({
  [sha("1")]: JSON.stringify(makeProgramContract(f, { decisions: [decision] })),
  [sha("2")]: "# The plan\n\nBody.",
});

describe("the memory plan acts", () => {
  it("answers a decision as a new version by the signed-in user, readable again", async () => {
    const mounted = await mountStudio(seedDraft(true), {
      documents: documentsOf(createFixtures()),
    });
    const answered = await mounted.studio.planActs?.answer(mounted.f.scope, {
      decisionId: "D-01",
      answer: "s3",
      rationale: "cheaper",
      basedOn: 1,
    });
    expect(answered?.version).toMatchObject({
      version: 2,
      author: { kind: "user", userId: "u1" },
      act: { kind: "answer", decisionId: "D-01", answer: "s3", rationale: "cheaper" },
    });
    expect(answered?.version.planHash).toBeDefined();
    const text = await mounted.studio.documents?.planDocument(
      mounted.f.scope,
      answered?.version.contract.sha256 ?? "",
    );
    expect(JSON.parse(text ?? "{}").decisions[0]).toMatchObject({
      answer: "s3",
      rationale: "cheaper",
    });
    const stale = await rejectionOf(
      mounted.studio.planActs?.answer(mounted.f.scope, {
        decisionId: "D-01",
        answer: "dynamo",
        basedOn: 1,
      }) as Promise<unknown>,
    );
    expect(stale).toMatchObject({ code: "stale_base" });
  });

  it("records changes requested and declined by the user", async () => {
    const m = await mountStudio(seedDraft(false));
    await m.studio.planActs?.requestChanges(m.f.scope, 1, "tighten");
    expect((await m.stores.planDrafts.get(m.f.scope.projectId, m.f.scope.programId))?.acts).toEqual(
      [
        expect.objectContaining({
          kind: "changes_requested",
          note: "tighten",
          by: expect.objectContaining({ userId: "u1" }),
        }),
      ],
    );
    const declined = await m.studio.planActs?.decline(m.f.scope, 1);
    expect(declined?.state).toBe("declined");
  });

  it("records starts, refuses when scripted, and ratifies and dispatches on success", async () => {
    const m = await mountStudio(seedDraft(false));
    m.startRefusal.current = { code: "irreversible_unconfirmed", message: "confirm D-01" };
    const refused = await rejectionOf(m.studio.planActs?.start(m.f.scope, {}) as Promise<unknown>);
    expect(refused).toMatchObject({ code: "irreversible_unconfirmed", message: "confirm D-01" });
    m.startRefusal.current = undefined;
    const started = await m.studio.planActs?.start(m.f.scope, { version: 1 });
    expect(m.starts).toEqual([{}, { version: 1 }]);
    expect(started).toMatchObject({ version: 1, ratified: true, planHash: sha("a") });
    const draft = await m.stores.planDrafts.get(m.f.scope.projectId, m.f.scope.programId);
    expect(draft?.acts.at(-1)).toMatchObject({ kind: "ratified", version: 1, planHash: sha("a") });
    const scope = { ...m.f.scope, runId: started?.runId ?? m.f.scope.runId };
    expect((await m.stores.runs.get(scope, scope.runId))?.status).toBe("pending");
    expect((await m.stores.dispatches.get(scope))?.status).toBe("requested");
  });

  it("can be turned off", async () => {
    const m = await mountStudio(seedDraft(false), { planActs: false, dispatches: false });
    expect(m.studio.planActs).toBeUndefined();
    expect(m.studio.dispatches).toBeUndefined();
  });
});

describe("the memory dispatch controls", () => {
  const seedRun =
    (dispatch: Parameters<typeof makeDispatch>[1]) =>
    async (stores: InMemoryStores, f: Fixtures) => {
      await stores.runs.put(makeRun(f, { location: "remote", status: "pending" }));
      await stores.dispatches.put(makeDispatch(f, dispatch));
      await stores.runs.put(makeRun(f, { location: "remote" }));
    };

  it("answers a pause of a running dispatch with stopping, then a cancel ends a stopped one at once", async () => {
    const m = await mountStudio(seedRun({ status: "running" }));
    const paused = await m.studio.dispatches?.pause(m.f.scope);
    expect(paused).toMatchObject({ status: "stopping", failure: { code: "paused" } });
    const stored = await m.stores.dispatches.get(m.f.scope);
    // The runner reports the machine gone.
    await m.stores.dispatches.put({
      ...(stored as NonNullable<typeof stored>),
      status: "stopped",
      cleanup: { volumeDeleted: false, failures: [], snapshotId: "snap-1" },
    });
    const cancelled = await m.studio.dispatches?.cancel(m.f.scope);
    expect(cancelled?.status).toBe("stopped");
    expect((await m.stores.runs.get(m.f.scope, m.f.scope.runId))?.status).toBe("cancelled");
    expect(m.dispatchCalls.map((call) => call.kind)).toEqual(["pause", "cancel"]);
  });

  it("cancels a live dispatch as stopping, leaving the run live", async () => {
    const m = await mountStudio(seedRun({ status: "running" }));
    expect((await m.studio.dispatches?.cancel(m.f.scope))?.status).toBe("stopping");
    expect((await m.stores.runs.get(m.f.scope, m.f.scope.runId))?.status).toBe("running");
  });

  it("resumes only a settled dispatch with a snapshot, of a run still live", async () => {
    const live = await mountStudio(seedRun({ status: "running" }));
    expect(
      await rejectionOf(live.studio.dispatches?.resume(live.f.scope) as Promise<unknown>),
    ).toMatchObject({
      code: "cannot_resume",
    });
    const m = await mountStudio(
      seedRun({
        status: "stopped",
        cleanup: {
          volumeDeleted: false,
          failures: [],
          snapshotId: "snap-1",
          snapshotTakenAt: "2026-09-28T11:00:00.000Z",
        },
      }),
    );
    const resumed = await m.studio.dispatches?.resume(m.f.scope);
    expect(resumed?.attempts.at(-1)?.reason).toBe("resume");
    expect(resumed?.generation).toBe(2);
    const ended = await mountStudio(async (stores, f) => {
      await stores.runs.put(makeRun(f, { location: "remote", status: "pending" }));
      await stores.dispatches.put(
        makeDispatch(f, {
          status: "stopped",
          cleanup: {
            volumeDeleted: false,
            failures: [],
            snapshotId: "snap-1",
            snapshotTakenAt: "2026-09-28T11:00:00.000Z",
          },
        }),
      );
      await stores.runs.put(
        makeRun(f, {
          location: "remote",
          status: "cancelled",
          endedAt: "2026-09-28T11:30:00.000Z",
          outcomeReason: "cancelled",
        }),
      );
    });
    expect(
      await rejectionOf(ended.studio.dispatches?.resume(ended.f.scope) as Promise<unknown>),
    ).toMatchObject({
      code: "cannot_resume",
    });
  });
});
