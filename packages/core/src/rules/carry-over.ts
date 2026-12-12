/**
 * The record side of carrying a strand over from an earlier run of the same
 * plan. Which strands an earlier run of the **same plan hash** finished, and
 * kept when, and only when, every commit they landed is on the new run's base.
 * "On the base" is the caller's to answer (local git, or GitHub): this rule
 * reads only records, so the CLI and the control plane share it.
 */
import type {
  CarriedStrand,
  CommitSha,
  ExecutionNode,
  ProgramContract,
  Run,
} from "@nightshift/contracts";
import type { Page, PageRequest, ProjectStores } from "../ports/stores.js";
import { buildTree, descendantsOf } from "./execution-tree.js";
import { isPlanned, strandAttempts, strandOutcomes, strandsOf } from "./plan.js";

/**
 * The commits of the jobs in `nodes` that reached the program branch: a job
 * the merge queue integrated, or a strand's job merged onto a strand that then
 * landed (D-P18-04). A merged job of a strand that never landed reached nothing.
 */
export const landedJobCommits = (nodes: readonly ExecutionNode[]): CommitSha[] => {
  const byId = new Map(nodes.map((node) => [node.executionNodeId as string, node]));
  return nodes.flatMap((node) => {
    if (node.kind !== "job" || node.commitSha === null) return [];
    if (node.status === "integrated") return [node.commitSha];
    const strand = node.parentNodeId === null ? undefined : byId.get(node.parentNodeId);
    return node.status === "merged" && strand?.status === "integrated" ? [node.commitSha] : [];
  });
};

const everyPage = async <T>(
  list: (page: PageRequest) => Promise<Page<T>>,
): Promise<readonly T[]> => {
  const items: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await list(cursor === undefined ? {} : { cursor });
    items.push(...page.items);
    cursor = page.cursor;
  } while (cursor !== undefined);
  return items;
};

/** True when every commit is on the base. */
const allOnBase = async (
  commits: readonly CommitSha[],
  isOnBase: (commit: CommitSha) => Promise<boolean>,
): Promise<boolean> => {
  for (const commit of commits) {
    if (!(await isOnBase(commit))) return false;
  }
  return true;
};

/** What one strand landed in `run`: the commits of the jobs under its latest attempt that reached the branch. */
const landedBy = (
  nodes: readonly ExecutionNode[],
  strandNode: ExecutionNode,
): readonly CommitSha[] => {
  const tree = buildTree(nodes);
  const subtree = [strandNode.executionNodeId, ...descendantsOf(tree, strandNode.executionNodeId)]
    .map((id) => tree.nodes.get(id))
    .filter((node): node is ExecutionNode => node !== undefined);
  return landedJobCommits(subtree);
};

/** One earlier run's finished strands, as they would carry: the run's own, or what it carried itself. */
const finishedIn = async (
  stores: Pick<ProjectStores, "executionNodes" | "jobContracts">,
  program: ProgramContract,
  run: Run,
): Promise<readonly CarriedStrand[]> => {
  const scope = { projectId: run.projectId, programId: run.programId, runId: run.runId };
  const nodes = await everyPage((page) => stores.executionNodes.listByRun(scope, page));
  const jobs = await everyPage((page) => stores.jobContracts.listByRun(scope, page));
  const strandOfJob = new Map(
    jobs.flatMap((job) => (job.strandId === undefined ? [] : [[job.jobContractId, job.strandId]])),
  );
  const outcomes = strandOutcomes(strandAttempts(nodes, strandOfJob), run.carriedStrands ?? []);
  return strandsOf(program).flatMap((strand): CarriedStrand[] => {
    if (outcomes[strand.id] !== "succeeded") return [];
    const attempts = nodes
      .filter(
        (node) => node.jobContractId !== null && strandOfJob.get(node.jobContractId) === strand.id,
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const latest = attempts.at(-1);
    if (latest === undefined) {
      // Not built here: carried into this run, so it carries on as it came.
      const inherited = run.carriedStrands?.find((carried) => carried.strandId === strand.id);
      return inherited === undefined ? [] : [inherited];
    }
    return [{ strandId: strand.id, fromRunId: run.runId, landed: [...landedBy(nodes, latest)] }];
  });
};

/**
 * The strands a new run of `program` need not build, in the plan's order.
 * Earlier runs are read newest first, so a strand finished twice carries from
 * its latest success. `isOnBase` says whether a commit is the new run's base or
 * one of its ancestors.
 */
export const carriedStrandsOf = async (
  stores: Pick<ProjectStores, "runs" | "executionNodes" | "jobContracts">,
  input: { readonly program: ProgramContract },
  isOnBase: (commit: CommitSha) => Promise<boolean>,
): Promise<readonly CarriedStrand[]> => {
  const { program } = input;
  if (!isPlanned(program) || program.planHash === undefined) return [];
  const runs = [
    ...(await everyPage((page) =>
      stores.runs.listByProgram(
        { projectId: program.projectId, programId: program.programId },
        page,
      ),
    )),
  ].sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  const carried = new Map<string, CarriedStrand>();
  for (const run of runs) {
    const root = await stores.executionNodes.get(
      { projectId: run.projectId, programId: run.programId, runId: run.runId },
      run.rootNodeId,
    );
    if (root?.plan?.planHash !== program.planHash) continue;
    for (const candidate of await finishedIn(stores, program, run)) {
      if (carried.has(candidate.strandId)) continue;
      if (await allOnBase(candidate.landed, isOnBase)) carried.set(candidate.strandId, candidate);
    }
  }
  return strandsOf(program).flatMap((strand) => {
    const found = carried.get(strand.id);
    return found === undefined ? [] : [found];
  });
};
