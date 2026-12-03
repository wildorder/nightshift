/** The line composer's revert and return batches against real git, with fake queue, publisher and repair. */
import {
  type CommitSha,
  type LineBatch,
  LineCompositionBodySchema,
  LineParkBodySchema,
  MAX_LINE_REPAIRS,
  type ProgramId,
  ProgramIdSchema,
} from "@nightshift/contracts";
import {
  createLineComposer,
  git,
  type LineComposerPorts,
  type LineRepairRequest,
  type LineSettlement,
  nodeGitRunner,
  type RepairOutcome,
} from "@nightshift/execution";
import { afterEach, describe, expect, it } from "vitest";
import { createLineRepo, type LineRepo, makeFakeVerifier } from "./line-repo.js";

const P1 = ProgramIdSchema.parse("prog_01J0000000000000000000000A");
const START = Date.parse("2026-10-01T00:00:00.000Z");
const AT = new Date(START).toISOString();
const REF = {
  runId: "run_01J0000000000000000000000A" as never,
  jobContractId: "job_01J0000000000000000000000A" as never,
};

const repos: LineRepo[] = [];
afterEach(async () => {
  await Promise.all(repos.splice(0).map((r) => r.close()));
});

interface Harness {
  lr: LineRepo;
  composer: ReturnType<typeof createLineComposer>;
  settled: LineSettlement[];
  events: string[];
  requests: LineRepairRequest[];
  batch?: LineBatch | undefined;
  lastComposed?: CommitSha;
  failRecord: boolean;
}

const setup = async (
  repair: (h: Harness, request: LineRepairRequest) => Promise<RepairOutcome>,
) => {
  const lr = await createLineRepo({ programs: ["p1"] });
  repos.push(lr);
  const verifier = makeFakeVerifier(lr, async (commit) => {
    const hit = await git(nodeGitRunner, ["grep", "-l", "-e", "RED", commit], {
      cwd: lr.repo,
    }).catch(() => "");
    return hit.trim() === "";
  });
  const h = { lr, settled: [], events: [], requests: [], failRecord: false } as unknown as Harness;
  const ports: LineComposerPorts = {
    queue: {
      takeBatch: async () => {
        const batch = h.batch;
        h.batch = undefined;
        return batch;
      },
      lastComposed: async () => h.lastComposed,
      settle: async (s) => {
        h.settled.push(s);
      },
      recordRevertAttempt: async (a) => {
        if (h.failRecord) throw new Error("the plane is down");
        h.events.push(`record:${a.repairs}`);
      },
    },
    checkout: lr.checkout(),
    verifier,
    publisher: {
      stage: async (input) => ({ bundleKey: `bundles/${input.head}` }),
      outcome: async ({ head }) => {
        await git(nodeGitRunner, ["update-ref", "refs/heads/line", head], { cwd: lr.repo });
        return { status: "published" };
      },
    },
    repair: async (request) => {
      h.events.push(`launch:${request.attempt}`);
      h.requests.push(request);
      return repair(h, request);
    },
    clock: { now: () => START },
  };
  h.composer = createLineComposer(ports, async () => ({ lineHead: await lr.tip("line") }));
  return h;
};

/** Puts `commit` on the line as program P1's merge, as the composer's own message has it. */
const publishRange = async (lr: LineRepo, commit: CommitSha): Promise<CommitSha> => {
  const wt = await lr.checkout().open(await lr.tip("line"));
  const checkout = lr.checkout();
  try {
    await checkout.merge(wt, commit, `Merge program ${P1} (start)..${commit} into the line`);
    const head = await checkout.head(wt);
    await git(nodeGitRunner, ["update-ref", "refs/heads/line", head], { cwd: lr.repo });
    return head;
  } finally {
    await checkout.close(wt);
  }
};

const revertBatch = (extra: Partial<NonNullable<LineBatch["revert"]>> = {}): LineBatch => ({
  batchId: "r1",
  entries: [],
  takenAt: AT,
  generation: 1,
  revert: {
    revertId: "rev1",
    program: P1,
    kind: "revert",
    by: "someone",
    requestedAt: AT,
    reason: "it broke things",
    status: "taken",
    ...extra,
  },
});

const assertSchemas = (h: Harness) => {
  for (const s of h.settled) {
    if (s.composition) {
      expect(
        LineCompositionBodySchema.safeParse({ batchId: s.batchId, ...s.composition }).success,
      ).toBe(true);
    }
    for (const p of s.parked)
      expect(LineParkBodySchema.safeParse({ batchId: s.batchId, ...p }).success).toBe(true);
  }
};

const parentsOf = async (lr: LineRepo, commit: string) =>
  (await git(nodeGitRunner, ["rev-list", "--parents", "-n", "1", commit], { cwd: lr.repo }))
    .trim()
    .split(" ")
    .slice(1);
const subjectOf = async (lr: LineRepo, commit: string) =>
  (await git(nodeGitRunner, ["log", "-1", "--format=%s", commit], { cwd: lr.repo })).trim();

/** A repair that answers with a commit on the candidate made by `files`. */
const repairWith =
  (files: Record<string, string | null>) =>
  async (h: Harness, request: LineRepairRequest): Promise<RepairOutcome> => {
    const branch = `repair${request.attempt}`;
    await git(nodeGitRunner, ["branch", "-f", branch, request.base], { cwd: h.lr.repo });
    return { kind: "repaired", commit: await h.lr.commit(branch, files), repair: REF };
  };

describe("the line composer's revert", () => {
  it("takes the program off the line as one commit and publishes it", async () => {
    const h = await setup(async () => ({ kind: "failed", words: "unused" }));
    const a = await h.lr.commit("p1", { "a.txt": "a\n" });
    const head = await publishRange(h.lr, a);
    h.batch = revertBatch();
    const step = await h.composer.step();
    const composition = h.settled[0]?.composition;
    expect(composition?.ranges).toEqual([]);
    expect(composition?.parent).toBe(head);
    expect(await parentsOf(h.lr, composition?.commit as string)).toEqual([head]);
    expect(await subjectOf(h.lr, composition?.commit as string)).toBe(
      `Revert program ${P1} off the line`,
    );
    expect(composition?.revert).toEqual({
      revertId: "rev1",
      program: P1,
      kind: "revert",
      merges: [head],
      by: "someone",
      requestedAt: AT,
      reason: "it broke things",
    });
    expect(composition?.verification.outcome).toBe("passed");
    expect(h.settled[0]?.push?.expectedPredecessor).toBe(head);
    expect(await h.lr.readFileAtCommit(await h.lr.tip("line"), "a.txt")).toBeUndefined();
    expect(step.outcome?.head).toBe(composition?.commit);
    expect(h.events).toEqual([]);
    assertSchemas(h);
  });

  it("parks a revert when nothing of the program is on the line", async () => {
    const h = await setup(async () => ({ kind: "failed", words: "unused" }));
    h.batch = revertBatch();
    await h.composer.step();
    expect(h.settled[0]?.composition).toBeUndefined();
    expect(h.settled[0]?.parked[0]?.ranges).toEqual([]);
    expect(h.settled[0]?.parked[0]?.reason).toBe(`nothing of ${P1} is on the line`);
    expect(h.settled[0]?.parked[0]?.revert?.merges).toEqual([]);
    assertSchemas(h);
  });

  it("repairs a conflicting revert, charging the attempt before it launches", async () => {
    const h = await setup(repairWith({ "f.txt": "resolved\n" }));
    const base = await h.lr.commit("line", { "f.txt": "base\n" });
    await git(nodeGitRunner, ["branch", "-f", "p1", base], { cwd: h.lr.repo });
    const a = await h.lr.commit("p1", { "f.txt": "one\n" });
    await publishRange(h.lr, a);
    const top = await h.lr.commit("line", { "f.txt": "two\n" });
    h.batch = revertBatch();
    await h.composer.step();
    expect(h.events).toEqual(["record:1", "launch:1"]);
    const request = h.requests[0] as LineRepairRequest;
    expect(request.cause).toBe("line_conflict");
    expect(request.paths).toEqual(["f.txt"]);
    expect(request.revert?.kind).toBe("revert");
    expect(request.range).toEqual({ program: P1, upTo: request.base });
    expect(await parentsOf(h.lr, request.base)).toEqual([top]);
    const composition = h.settled[0]?.composition;
    expect(composition?.repair).toEqual(REF);
    expect(composition?.ranges).toEqual([]);
    expect(composition?.revert?.touched).toEqual([{ path: "f.txt", programs: [] }]);
    expect(await h.lr.readFileAtCommit(composition?.commit as string, "f.txt")).toBe("resolved\n");
    assertSchemas(h);
  });

  it("repairs a red revert from a fresh candidate when the first repair is red too", async () => {
    let calls = 0;
    const h = await setup(async (hh, request) => {
      calls++;
      return calls === 1
        ? repairWith({ "still.txt": "RED\n" })(hh, request)
        : repairWith({ "keep.txt": null })(hh, request);
    });
    const a = await h.lr.commit("p1", { "a.txt": "a\n" });
    await publishRange(h.lr, a);
    await h.lr.commit("line", { "keep.txt": "RED\n" });
    h.batch = revertBatch();
    await h.composer.step();
    expect(h.requests.map((r) => r.cause)).toEqual(["line_red", "line_red"]);
    expect(h.requests[0]?.base).toBe(h.requests[1]?.base);
    expect(h.requests[0]?.checks.length).toBeGreaterThan(0);
    expect(h.events).toEqual(["record:1", "launch:1", "record:2", "launch:2"]);
    expect(h.settled[0]?.composition?.revert?.touched?.map((t) => t.path)).toEqual(["keep.txt"]);
    assertSchemas(h);
  });

  it("parks a revert whose repairs are spent", async () => {
    const h = await setup(async () => ({ kind: "failed", words: "could not", repair: REF }));
    const a = await h.lr.commit("p1", { "a.txt": "a\n" });
    await publishRange(h.lr, a);
    await h.lr.commit("line", { "keep.txt": "RED\n" });
    h.batch = revertBatch();
    await h.composer.step();
    expect(h.requests).toHaveLength(MAX_LINE_REPAIRS);
    expect(h.events.filter((e) => e.startsWith("record"))).toHaveLength(MAX_LINE_REPAIRS);
    expect(h.settled[0]?.composition).toBeUndefined();
    const parked = h.settled[0]?.parked[0];
    expect(parked?.ranges).toEqual([]);
    expect(parked?.revert?.program).toBe(P1);
    expect(parked?.reason).toContain(`${MAX_LINE_REPAIRS} repairs were spent`);
    expect(parked?.reason).toContain("could not");
    expect(parked?.repair).toEqual(REF);
    // Each retry is told every attempt before it and why it was turned down.
    expect(h.requests.map((request) => request.recentRepairs.length)).toEqual([0, 1, 2]);
    expect(h.requests[2]?.recentRepairs.every((tried) => tried.words === "could not")).toBe(true);
    assertSchemas(h);
  });

  it("tells the first repair of a new owner what the last owner's repair failed with", async () => {
    const h = await setup(async () => ({ kind: "failed", words: "could not", repair: REF }));
    const a = await h.lr.commit("p1", { "a.txt": "a\n" });
    await publishRange(h.lr, a);
    await h.lr.commit("line", { "keep.txt": "RED\n" });
    h.batch = revertBatch({ repairs: 1, lastWords: "kept the program's code" });
    await h.composer.step();
    expect(h.requests[0]?.recentRepairs).toEqual([
      expect.objectContaining({ outcome: "failed", words: "kept the program's code" }),
    ]);
  });

  it("launches nothing when the attempt cannot be charged", async () => {
    const h = await setup(repairWith({ "keep.txt": null }));
    const a = await h.lr.commit("p1", { "a.txt": "a\n" });
    await publishRange(h.lr, a);
    await h.lr.commit("line", { "keep.txt": "RED\n" });
    h.failRecord = true;
    h.batch = revertBatch();
    await expect(h.composer.step()).rejects.toThrow("the plane is down");
    expect(h.requests).toEqual([]);
  });

  it("parks without launching when a batch arrives with its repairs already spent", async () => {
    const h = await setup(repairWith({ "keep.txt": null }));
    const a = await h.lr.commit("p1", { "a.txt": "a\n" });
    await publishRange(h.lr, a);
    await h.lr.commit("line", { "keep.txt": "RED\n" });
    h.batch = revertBatch({ repairs: MAX_LINE_REPAIRS, lastWords: "gave up" });
    await h.composer.step();
    expect(h.requests).toEqual([]);
    expect(h.events).toEqual([]);
    expect(h.settled[0]?.parked[0]?.reason).toContain("gave up");
  });
});

describe("the line composer's return", () => {
  const revertedLine = async (h: Harness) => {
    const a = await h.lr.commit("p1", { "a.txt": "a\n" });
    const head = await publishRange(h.lr, a);
    h.batch = revertBatch();
    await h.composer.step();
    const reverted = h.settled[0]?.composition?.commit as CommitSha;
    return { a, head, reverted };
  };
  const returnBatch = (
    parent: CommitSha,
    commit: CommitSha,
    upTo?: CommitSha,
    program: ProgramId = P1,
  ): LineBatch => ({
    ...revertBatch(),
    batchId: "r2",
    revert: {
      revertId: "ret1",
      program,
      kind: "return",
      by: "someone",
      requestedAt: AT,
      undo: { parent, commit },
      ...(upTo === undefined ? {} : { upTo }),
      status: "taken",
    },
  });

  it("undoes the revert composition as one commit", async () => {
    const h = await setup(async () => ({ kind: "failed", words: "unused" }));
    const { head, reverted } = await revertedLine(h);
    h.batch = returnBatch(head, reverted);
    await h.composer.step();
    const composition = h.settled[1]?.composition;
    expect(await subjectOf(h.lr, composition?.commit as string)).toBe(
      `Return program ${P1} to the line`,
    );
    expect(await parentsOf(h.lr, composition?.commit as string)).toEqual([reverted]);
    expect(composition?.ranges).toEqual([]);
    expect(composition?.revert?.kind).toBe("return");
    expect(composition?.revert?.merges).toEqual([reverted]);
    expect(await h.lr.readFileAtCommit(composition?.commit as string, "a.txt")).toBe("a\n");
    assertSchemas(h);
  });

  it("merges a newer head after the undo", async () => {
    const h = await setup(async () => ({ kind: "failed", words: "unused" }));
    const { a, head, reverted } = await revertedLine(h);
    await git(nodeGitRunner, ["branch", "-f", "p1", a], { cwd: h.lr.repo });
    const newer = await h.lr.commit("p1", { "b.txt": "b\n" });
    h.lastComposed = a;
    h.batch = returnBatch(head, reverted, newer);
    await h.composer.step();
    const composition = h.settled[1]?.composition;
    expect(composition?.ranges).toEqual([{ program: P1, from: a, upTo: newer }]);
    const commit = composition?.commit as string;
    expect((await parentsOf(h.lr, commit))[1]).toBe(newer);
    expect(await h.lr.readFileAtCommit(commit, "a.txt")).toBe("a\n");
    expect(await h.lr.readFileAtCommit(commit, "b.txt")).toBe("b\n");
    expect(composition?.revert?.merges).toEqual([reverted]);
    assertSchemas(h);
  });

  it("repairs a conflicting return", async () => {
    const h = await setup(repairWith({ "a.txt": "merged\n" }));
    const { head, reverted } = await revertedLine(h);
    // The line changed a.txt since the revert, so taking the revert out conflicts.
    await h.lr.commit("line", { "a.txt": "other\n" });
    h.batch = returnBatch(head, reverted);
    await h.composer.step();
    expect(h.events).toEqual(["record:1", "launch:1"]);
    expect(h.requests[0]?.revert?.kind).toBe("return");
    expect(h.settled[1]?.composition?.revert?.kind).toBe("return");
    expect(h.settled[1]?.composition?.repair).toEqual(REF);
    assertSchemas(h);
  });

  it("merges the newer head after a conflicting undo is repaired", async () => {
    const h = await setup(repairWith({ "a.txt": "merged\n" }));
    const { a, head, reverted } = await revertedLine(h);
    const otherHead = await h.lr.commit("line", { "a.txt": "other\n" });
    await git(nodeGitRunner, ["branch", "-f", "p1", a], { cwd: h.lr.repo });
    const newer = await h.lr.commit("p1", { "b.txt": "b\n" });
    h.lastComposed = a;
    h.batch = returnBatch(head, reverted, newer);
    await h.composer.step();
    expect(h.events).toEqual(["record:1", "launch:1"]);
    const composition = h.settled[1]?.composition;
    expect(composition?.ranges).toEqual([{ program: P1, from: a, upTo: newer }]);
    expect(composition?.repair).toEqual(REF);
    const commit = composition?.commit as string;
    const [first, second] = await parentsOf(h.lr, commit);
    expect(second).toBe(newer);
    // The first parent is the one commit naming the program, on the head the return began from.
    expect(await subjectOf(h.lr, first as string)).toBe(`Return program ${P1} to the line`);
    expect((await parentsOf(h.lr, first as string))[0]).toBe(otherHead);
    expect(await h.lr.readFileAtCommit(commit, "a.txt")).toBe("merged\n");
    expect(await h.lr.readFileAtCommit(commit, "b.txt")).toBe("b\n");
    assertSchemas(h);
  });
});
