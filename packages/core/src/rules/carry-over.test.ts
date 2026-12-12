import type { CommitSha, ProgramContract, Run } from "@nightshift/contracts";
import { describe, expect, it } from "vitest";
import type { ProjectStores } from "../ports/stores.js";
import {
  createFixtures,
  type Fixtures,
  makeJobContract,
  makeNode,
  makeRootNode,
  makeRun,
} from "../testing/factories.js";
import { carriedStrandsOf } from "./carry-over.js";

const HASH = "a".repeat(64);
const sha = (c: string) => c.repeat(40) as CommitSha;

/** An earlier run whose strand S-01 ended `integrated` with one job commit. */
const earlier = (
  f: Fixtures,
  options: {
    startedAt: string;
    planHash?: string;
    commit: CommitSha;
    carried?: Run["carriedStrands"];
  },
) => {
  const run = makeRun(f, {
    runId: f.ids.next("run"),
    status: "failed",
    startedAt: options.startedAt,
    ...(options.carried === undefined ? {} : { carriedStrands: options.carried }),
  });
  const scope = { projectId: run.projectId, programId: run.programId, runId: run.runId };
  const planHash = options.planHash ?? HASH;
  const root = makeRootNode(f, {
    ...scope,
    executionNodeId: run.rootNodeId,
    plan: { planHash, planDocument: { uri: "plan.md", sha256: planHash, sizeBytes: 1 } },
  });
  const nodes = [root];
  const jobs = [];
  if (options.carried === undefined) {
    const strandJob = makeJobContract(f, { ...scope, kind: "orchestrate", strandId: "S-01" });
    const strand = makeNode(f, root.executionNodeId, {
      ...scope,
      kind: "sub-program",
      status: "integrated",
      jobContractId: strandJob.jobContractId,
    });
    const job = makeNode(f, strand.executionNodeId, {
      ...scope,
      kind: "job",
      depth: 2,
      status: "integrated",
      commitSha: options.commit,
    });
    nodes.push(strand, job);
    jobs.push(strandJob);
  }
  return { run, nodes, jobs };
};

type Earlier = ReturnType<typeof earlier>;

const storesOf = (earlierRuns: readonly Earlier[]) =>
  ({
    runs: { listByProgram: async () => ({ items: earlierRuns.map((e) => e.run) }) },
    executionNodes: {
      get: async (scope: { runId: string }, id: string) =>
        earlierRuns
          .find((e) => e.run.runId === scope.runId)
          ?.nodes.find((n) => n.executionNodeId === id) ?? null,
      listByRun: async (scope: { runId: string }) => ({
        items: earlierRuns.find((e) => e.run.runId === scope.runId)?.nodes ?? [],
      }),
    },
    jobContracts: {
      listByRun: async (scope: { runId: string }) => ({
        items: earlierRuns.find((e) => e.run.runId === scope.runId)?.jobs ?? [],
      }),
    },
  }) as unknown as ProjectStores;

const programOf = (f: Fixtures, planHash: string | null = HASH) =>
  ({
    projectId: f.scope.projectId,
    programId: f.scope.programId,
    ...(planHash === null ? {} : { planHash }),
    strands: [{ id: "S-01" }, { id: "S-02" }],
  }) as unknown as ProgramContract;

const onBase = (...commits: CommitSha[]) => {
  const asked: CommitSha[] = [];
  return {
    asked,
    isOnBase: async (commit: CommitSha) => {
      asked.push(commit);
      return commits.includes(commit);
    },
  };
};

describe("carriedStrandsOf", () => {
  it("carries a strand whose every landed commit is on the base", async () => {
    const f = createFixtures();
    const e = earlier(f, { startedAt: "2026-10-01T00:00:00.000Z", commit: sha("1") });
    const answer = onBase(sha("1"));
    const carried = await carriedStrandsOf(
      storesOf([e]),
      { program: programOf(f) },
      answer.isOnBase,
    );
    expect(carried).toEqual([{ strandId: "S-01", fromRunId: e.run.runId, landed: [sha("1")] }]);
  });

  it("does not carry a strand with a landed commit off the base", async () => {
    const f = createFixtures();
    const e = earlier(f, { startedAt: "2026-10-01T00:00:00.000Z", commit: sha("1") });
    const answer = onBase();
    expect(
      await carriedStrandsOf(storesOf([e]), { program: programOf(f) }, answer.isOnBase),
    ).toEqual([]);
  });

  it("carries nothing from a run of a different plan hash", async () => {
    const f = createFixtures();
    const e = earlier(f, {
      startedAt: "2026-10-01T00:00:00.000Z",
      commit: sha("1"),
      planHash: "b".repeat(64),
    });
    const answer = onBase(sha("1"));
    expect(
      await carriedStrandsOf(storesOf([e]), { program: programOf(f) }, answer.isOnBase),
    ).toEqual([]);
  });

  it("carries nothing for an unplanned program", async () => {
    const f = createFixtures();
    const e = earlier(f, { startedAt: "2026-10-01T00:00:00.000Z", commit: sha("1") });
    const answer = onBase(sha("1"));
    expect(
      await carriedStrandsOf(storesOf([e]), { program: programOf(f, null) }, answer.isOnBase),
    ).toEqual([]);
  });

  it("carries from the newest success", async () => {
    const f = createFixtures();
    const older = earlier(f, { startedAt: "2026-10-01T00:00:00.000Z", commit: sha("1") });
    const newer = earlier(f, { startedAt: "2026-10-02T00:00:00.000Z", commit: sha("2") });
    const answer = onBase(sha("1"), sha("2"));
    const carried = await carriedStrandsOf(
      storesOf([older, newer]),
      { program: programOf(f) },
      answer.isOnBase,
    );
    expect(carried).toEqual([{ strandId: "S-01", fromRunId: newer.run.runId, landed: [sha("2")] }]);
  });

  it("falls back to an older success when the newest is off the base", async () => {
    const f = createFixtures();
    const older = earlier(f, { startedAt: "2026-10-01T00:00:00.000Z", commit: sha("1") });
    const newer = earlier(f, { startedAt: "2026-10-02T00:00:00.000Z", commit: sha("2") });
    const answer = onBase(sha("1"));
    const carried = await carriedStrandsOf(
      storesOf([older, newer]),
      { program: programOf(f) },
      answer.isOnBase,
    );
    expect(carried).toEqual([{ strandId: "S-01", fromRunId: older.run.runId, landed: [sha("1")] }]);
  });

  it("carries on a strand the earlier run itself carried", async () => {
    const f = createFixtures();
    const inherited = { strandId: "S-01", fromRunId: f.ids.next("run"), landed: [sha("3")] };
    const e = earlier(f, {
      startedAt: "2026-10-01T00:00:00.000Z",
      commit: sha("9"),
      carried: [inherited],
    });
    const answer = onBase(sha("3"));
    const carried = await carriedStrandsOf(
      storesOf([e]),
      { program: programOf(f) },
      answer.isOnBase,
    );
    expect(carried).toEqual([inherited]);
  });
});
