import type { LineComposition, LineRecord, ProgramId } from "@nightshift/contracts";
import { describe, expect, it } from "vitest";
import { createFixtures, makeLineRecord, makeLineVerification } from "../testing/index.js";
import {
  divergedCommits,
  lineWaitingReasons,
  MAX_PROMOTION_BODY_CHARS,
  type PromotionCompare,
  type PromotionProgramFacts,
  promotionBody,
  promotionPrograms,
  promotionReverts,
  promotionTitle,
} from "./promotion.js";

const AT = "2026-01-01T00:00:00.000Z";
const sha = (n: number): string => n.toString(16).padStart(7, "0").padEnd(40, "0");
const pid = (n: number): ProgramId => `prog_${n.toString().padStart(26, "0")}` as ProgramId;
const commit = (n: number, subject = `commit ${n}`, parents: string[] = [sha(n - 1)]) => ({
  sha: sha(n),
  subject,
  parents,
  tree: `tree${n}`,
});
const compare = (
  commits: ReturnType<typeof commit>[],
  over: Partial<PromotionCompare> = {},
): PromotionCompare => ({
  aheadBy: commits.length,
  behindBy: 0,
  commits,
  complete: true,
  ...over,
});

const f = createFixtures();
const JOB_X = `job_${"1".repeat(26)}` as never;
const JOB_Y = `job_${"2".repeat(26)}` as never;
const composition = (
  n: number,
  programs: number[],
  over: Partial<LineComposition> = {},
): LineComposition => ({
  compositionId: `c${n}`,
  commit: sha(n),
  parent: sha(n - 1),
  ranges: programs.map((p) => ({ program: pid(p), upTo: sha(1000 + p) })),
  verification: makeLineVerification(f, { commitSha: sha(n) }),
  composedAt: AT,
  ...over,
});
const line = (over: Partial<LineRecord> = {}): LineRecord =>
  makeLineRecord(f, { head: sha(3), ...over });
const facts = (ids: number[], over: Partial<PromotionProgramFacts> = {}) =>
  new Map(ids.map((i) => [pid(i), { whole: true, programsDirectory: "docs/programs", ...over }]));

describe("divergedCommits", () => {
  it("is empty when the target has nothing the line lacks", () => {
    expect(divergedCommits(compare([])).count).toBe(0);
  });

  it("does not count the merge commit of an earlier promotion (tree equals its line parent's)", () => {
    const merge = commit(5, "Merge pull request #1 from x/line", [sha(4), sha(100)]);
    const result = divergedCommits(compare([merge]), new Map([[sha(100), "tree5"]]));
    expect(result.commits).toEqual([]);
    expect(result.count).toBe(0);
  });

  it("counts a merge with edits beyond its line parent, even alone", () => {
    const merge = commit(5, "Merge line into main", [sha(4), sha(100)]);
    const result = divergedCommits(compare([merge]), new Map([[sha(100), "other"]]));
    expect(result.count).toBe(1);
  });

  it("counts a merge without tree evidence", () => {
    const merge = commit(5, "Merge line into main", [sha(4), sha(100)]);
    expect(divergedCommits(compare([merge])).count).toBe(1);
    expect(divergedCommits(compare([merge]), new Map()).count).toBe(1);
  });

  it("counts a squash merge and a direct commit", () => {
    const result = divergedCommits(compare([commit(5, "feat (#2)"), commit(6, "fix")]));
    expect(result.count).toBe(2);
    expect(result.commits.map((c) => c.subject)).toEqual(["feat (#2)", "fix"]);
  });

  it("counts a merge whose second parent is itself target-only", () => {
    const result = divergedCommits(
      compare([commit(5), commit(6, "Merge branch hotfix", [sha(5), sha(5)])]),
    );
    expect(result.count).toBe(2);
  });

  it("reports the target-only aheadBy for an incomplete compare, not behindBy", () => {
    const result = divergedCommits(
      compare([commit(5), commit(6)], { aheadBy: 400, behindBy: 7, complete: false }),
    );
    expect(result.count).toBe(400);
    expect(result.complete).toBe(false);
    expect(result.commits).toHaveLength(2);
    expect(
      divergedCommits(compare([commit(5)], { aheadBy: 30, behindBy: 0, complete: false })).count,
    ).toBe(30);
  });
});

describe("promotionPrograms", () => {
  it("lists every range program of kept compositions in ahead, in order", () => {
    const record = line({ compositions: [composition(1, [1]), composition(2, [2, 3])] });
    expect(promotionPrograms(record, compare([commit(1), commit(2)]))).toEqual([
      pid(1),
      pid(2),
      pid(3),
    ]);
  });

  it("omits compositions whose commit the target already has", () => {
    const record = line({ compositions: [composition(1, [1]), composition(2, [2])] });
    expect(promotionPrograms(record, compare([commit(2)]))).toEqual([pid(2)]);
  });

  it("names an evicted composition's program from its subject only", () => {
    const record = line({ compositions: [composition(2, [2])] });
    const ahead = compare([
      commit(1, `Merge program ${pid(9)} (start)..abc123 into the line`),
      commit(2),
      commit(3, `Merge program ${pid(2)} aaa..bbb into the line`),
      commit(4, "unrelated"),
    ]);
    expect(promotionPrograms(record, ahead)).toEqual([pid(9), pid(2)]);
  });
});

describe("promotionTitle", () => {
  it("names the line and target", () => {
    expect(promotionTitle(line(), "main")).toBe("Promote nightshift/develop to main");
  });
});

const body = (over: Partial<Parameters<typeof promotionBody>[0]> = {}): string => {
  const record = over.record ?? line({ compositions: [composition(3, [1, 2])] });
  const ahead = over.ahead ?? compare([commit(3)]);
  return promotionBody({
    record,
    to: "main",
    repository: "acme/app",
    ahead,
    diverged: divergedCommits(compare([])),
    programs: facts([1, 2]),
    ...over,
  });
};

describe("promotionBody", () => {
  it("opens with the warning, commits and remedy when diverged", () => {
    const diverged = divergedCommits(compare([commit(5, "feat (#2)"), commit(6, "fix")]));
    const lines = body({ diverged }).split("\n");
    expect(lines[0]).toMatch(/Warning/);
    expect(lines.slice(0, 8).join("\n")).toContain("`0000005` feat (#2)");
    expect(lines.slice(0, 8).join("\n")).toContain("Merge `main` into `nightshift/develop`");
    expect(lines.slice(0, 8).join("\n")).toContain("protect `main`");
  });

  it("says 'and N more' from the count when commits are capped", () => {
    const many = Array.from({ length: 40 }, (_, i) => commit(100 + i));
    const text = body({ diverged: divergedCommits(compare(many)) });
    expect(text).toContain("- and 30 more");
  });

  it("has no warning when not diverged, and names head, merge advice", () => {
    const text = body();
    expect(text).not.toContain("Warning");
    expect(text).toContain(sha(3));
    expect(text).toContain("Merge with a merge commit");
  });

  it("links each program's report and says whole or part", () => {
    const programs = new Map<ProgramId, PromotionProgramFacts>([
      [
        pid(1),
        {
          whole: true,
          programsDirectory: "docs/programs",
          objective: "Bill each tenant monthly: invoices from usage. Then email them.",
          name: "p1-billing",
        },
      ],
      [pid(2), { whole: false, programsDirectory: "docs/programs" }],
    ]);
    const text = body({ programs });
    expect(text).toContain(
      `- **p1-billing** (\`${pid(1)}\`), whole: Bill each tenant monthly: invoices from usage. [report](https://github.com/acme/app/blob/nightshift/develop/docs/programs/p1-billing/report.md)`,
    );
    expect(text).not.toContain(`/${pid(1)}/report.md`);
    expect(text).toContain(`- \`${pid(2)}\`, part: no report published`);
  });

  it("shows a long objective's first sentence cut at a word", () => {
    const objective = `${"Sort the cached homepage by each restaurant's availability window ".repeat(5)}today. More.`;
    const text = body({ programs: facts([1], { whole: true, objective, name: "p1" }) });
    const row = text.split("\n").find((line) => line.includes("**p1**")) ?? "";
    const summary = row.slice(row.indexOf("whole: ") + "whole: ".length, row.indexOf(" [report]"));
    expect(summary.endsWith("…")).toBe(true);
    expect(summary.length).toBeLessThanOrEqual(200);
    const kept = summary.slice(0, -1);
    expect(objective.startsWith(kept)).toBe(true);
    expect(objective[kept.length]).toBe(" ");
  });

  it("calls a program missing from the map part", () => {
    expect(body({ programs: new Map() })).toContain(`\`${pid(1)}\`, part:`);
  });

  it("gives an evicted composition's program a link and whole/part", () => {
    const record = line({ compositions: [] });
    const ahead = compare([commit(1, `Merge program ${pid(7)} (start)..abc into the line`)]);
    const text = body({ record, ahead, programs: facts([7], { whole: false, name: "p7-x" }) });
    expect(text).toContain(
      `**p7-x** (\`${pid(7)}\`), part: [report](https://github.com/acme/app/blob/nightshift/develop/docs/programs/p7-x/report.md)`,
    );
  });

  it("states the repairs made on the line", () => {
    const job = f.ids.next("job");
    const record = line({
      compositions: [
        composition(3, [1], {
          resolver: { decision: "resolved", attempts: 1, detail: "kept both imports" },
          repair: { runId: f.scope.runId, jobContractId: job },
        }),
      ],
    });
    const text = body({ record });
    expect(text).toContain("## Repairs made on the line");
    expect(text).toContain("resolver resolved: kept both imports");
    expect(text).toContain(`repair run ${f.scope.runId}, job ${job}`);
  });

  it("states each repair's decision, or that none was recorded", () => {
    const [jobA, jobB] = [f.ids.next("job"), f.ids.next("job")];
    const record = line({
      compositions: [
        composition(3, [1], { repair: { runId: f.scope.runId, jobContractId: jobA } }),
        composition(4, [2], { repair: { runId: f.scope.runId, jobContractId: jobB } }),
      ],
    });
    const text = body({
      record,
      ahead: compare([commit(3), commit(4)]),
      repairs: new Map([
        [
          jobA,
          {
            cause: "gate_failure",
            gates: ["npm test", "npm run lint"],
            choice: "Delegate repair attempt 1 of 3",
            rationale: "only this range waits",
          },
        ],
      ]),
    });
    expect(text).toContain("cause gate_failure; gates npm test, npm run lint;");
    expect(text).toContain(
      "decided: Delegate repair attempt 1 of 3, because only this range waits",
    );
    expect(text).toContain(`job ${jobB}; decision not recorded`);
  });

  it("omits repairs when none were made", () => {
    expect(body()).not.toContain("Repairs");
  });

  it("states the head composition's verification", () => {
    const text = body();
    expect(text).toContain("**passed**");
    expect(text).toContain("`npm test`: exit 0");
  });

  it("says how many commits an incomplete ahead compare did not list", () => {
    const text = body({ ahead: compare([commit(3)], { aheadBy: 251, complete: false }) });
    expect(text).toContain("250 commits the line holds were not listed");
  });

  it("stays within the bound with 50 large compositions and over 250 commits", () => {
    const big = "x".repeat(5000);
    const compositions = Array.from({ length: 50 }, (_, i) =>
      composition(i + 1, [i * 3 + 1, i * 3 + 2, i * 3 + 3], {
        resolver: { decision: "resolved", attempts: 1, detail: big },
        repair: { runId: f.scope.runId, jobContractId: f.ids.next("job") },
        verification: makeLineVerification(f, {
          commands: Array.from({ length: 40 }, (_, c) => ({
            stepId: `s${c}`,
            command: big,
            exitCode: 0,
            durationMs: 1,
          })),
        }),
      }),
    );
    const record = line({ compositions, head: sha(50) });
    const commits = Array.from({ length: 300 }, (_, i) => commit(i + 1, big));
    const text = promotionBody({
      record,
      to: "main",
      repository: "acme/app",
      ahead: compare(commits, { complete: false, aheadBy: 400 }),
      diverged: divergedCommits(compare(commits.map((c) => ({ ...c, parents: [sha(0)] })))),
      programs: facts(
        Array.from({ length: 150 }, (_, i) => i + 1),
        { objective: big },
      ),
      repairs: new Map(
        compositions.map((c) => [
          c.repair?.jobContractId ?? "",
          { cause: big, gates: [big], choice: big, rationale: big },
        ]),
      ),
    });
    expect(text.length).toBeLessThanOrEqual(MAX_PROMOTION_BODY_CHARS);
    expect(text).toMatch(/- and \d+ more/);
    expect(text.endsWith("\n")).toBe(false);
    expect(text).toContain("Merge with a merge commit");
  });
});

describe("lineWaitingReasons", () => {
  it("is empty for a line with no promotion and nothing waiting", () => {
    expect(lineWaitingReasons(line())).toEqual([]);
  });

  it("keeps the line's own waiting first", () => {
    const waiting = { reason: "monthly_cap" as const, detail: "cap", since: AT };
    expect(lineWaitingReasons(line({ waiting }))).toEqual([waiting]);
  });

  it("adds promotion_diverged with the commits and remedy", () => {
    const record = line({
      promotion: {
        to: "main",
        updatedAt: AT,
        diverged: { commits: [{ sha: sha(5), subject: "feat" }], count: 1, since: AT },
      },
    });
    const [reason] = lineWaitingReasons(record);
    expect(reason?.reason).toBe("promotion_diverged");
    expect(reason?.detail).toContain("0000005 feat");
    expect(reason?.detail).toContain("Merge `main` into `nightshift/develop`");
  });

  it("adds promotion_forbidden with the grant", () => {
    const record = line({
      promotion: {
        to: "main",
        updatedAt: AT,
        blocked: { reason: "pull_requests_permission", detail: "403", since: AT, at: AT },
      },
    });
    const [reason] = lineWaitingReasons(record);
    expect(reason?.reason).toBe("promotion_forbidden");
    expect(reason?.detail).toContain("Pull requests: Read and write");
  });

  it("ignores other blocked reasons", () => {
    const record = line({
      promotion: {
        to: "main",
        updatedAt: AT,
        blocked: { reason: "error", detail: "x", since: AT, at: AT },
      },
    });
    expect(lineWaitingReasons(record)).toEqual([]);
  });
});

describe("promotionBody: reverted programs", () => {
  const entry = (
    n: number,
    program: number,
    over: Partial<NonNullable<LineComposition["revert"]>> = {},
  ): NonNullable<LineComposition["revert"]> => ({
    revertId: `rv${n}`,
    program: pid(program),
    kind: "revert",
    merges: [sha(1)],
    by: "usr_alice",
    requestedAt: AT,
    reason: "it broke checkout",
    ...over,
  });
  const revertComposition = (
    n: number,
    program: number,
    over: Partial<NonNullable<LineComposition["revert"]>> = {},
    comp: Partial<LineComposition> = {},
  ): LineComposition => composition(n, [], { revert: entry(n, program, over), ...comp });
  const door = (program: number, over: Record<string, unknown> = {}) => ({
    program: pid(program),
    upTo: sha(1000 + program),
    since: AT,
    why: "reverted" as const,
    revert: {
      compositionId: "c4",
      parent: sha(3),
      commit: sha(4),
      merges: [sha(1)],
      by: "usr_alice",
      requestedAt: AT,
      reason: "it broke checkout",
      at: AT,
      ...over,
    },
  });

  it("drops the reverted program from the list and sections who, why and no repair", () => {
    const record = line({
      head: sha(4),
      compositions: [composition(1, [1, 2]), revertComposition(4, 1)],
    });
    const text = body({ record, ahead: compare([commit(1), commit(4)]) });
    const programs = text.slice(text.indexOf("## Programs"), text.indexOf("## Reverted"));
    expect(programs).not.toContain(pid(1));
    expect(programs).toContain(pid(2));
    const section = text.slice(text.indexOf("## Reverted off the line"));
    expect(section).toContain(pid(1));
    expect(section).toContain("asked by usr_alice");
    expect(section).toContain("it broke checkout");
    expect(section).toContain("no repair was needed");
    expect(section).toContain("never reached `main`");
  });

  it("says the pull request removes work already on the target, with the repair's decision", () => {
    const record = line({
      head: sha(4),
      compositions: [
        revertComposition(4, 1, {}, { repair: { runId: f.scope.runId, jobContractId: JOB_X } }),
      ],
    });
    const text = body({
      record,
      ahead: compare([commit(4)]),
      repairs: new Map([[JOB_X, { choice: "restore the helper", cause: "line_conflict" }]]),
    });
    const section = text.slice(text.indexOf("## Reverted off the line"));
    expect(section).toContain("already on `main`; this pull request removes it from `main`");
    expect(section).toContain("a repair was needed");
    expect(section).toContain("decided: restore the helper");
  });

  it("says a program with one range promoted and one not is partly promoted", () => {
    const record = line({
      head: sha(4),
      compositions: [revertComposition(4, 1, { merges: [sha(1), sha(2)] })],
    });
    const text = body({ record, ahead: compare([commit(2), commit(4)]) });
    const section = text.slice(text.indexOf("## Reverted off the line"));
    expect(section).toContain("part of its work is already on `main`");
    expect(section).toContain("1 of its 2 merges were already promoted");
    expect(section).toContain("removes that part from `main`");
    expect(section).not.toContain("never reached");
  });

  it("stays complete from the door once the revert composition is evicted", () => {
    const record = line({
      head: sha(4),
      compositions: [],
      door: [door(1, { repair: { runId: f.scope.runId, jobContractId: JOB_Y } })],
    });
    const text = body({
      record,
      ahead: compare([commit(4, "Revert program x off the line")]),
      repairs: new Map([[JOB_Y, { choice: "keep the shim" }]]),
    });
    const section = text.slice(text.indexOf("## Reverted off the line"));
    expect(section).toContain("asked by usr_alice");
    expect(section).toContain("it broke checkout");
    expect(section).toContain("decided: keep the shim");
    expect(section).toContain("removes it from `main`");
  });

  it("parses revert and return subjects, and lists a returned program again", () => {
    const id = pid(7);
    const record = line({ head: sha(6), compositions: [] });
    const reverted = compare([
      commit(4, `Merge program ${id} (a..b) into the line`),
      commit(5, `Revert program ${id} off the line`),
    ]);
    expect(promotionPrograms(record, reverted)).toEqual([]);
    expect(promotionReverts(record, reverted).map((r) => r.program)).toEqual([id]);
    const text = body({ record, ahead: reverted, programs: facts([7]) });
    expect(text).toContain("no longer recorded");
    const returned = compare([
      commit(4, `Merge program ${id} (a..b) into the line`),
      commit(5, `Revert program ${id} off the line`),
      commit(6, `Return program ${id} to the line`),
    ]);
    expect(promotionPrograms(record, returned)).toEqual([id]);
    expect(promotionReverts(record, returned)).toEqual([]);
    expect(body({ record, ahead: returned, programs: facts([7]) })).not.toContain(
      "## Reverted off the line",
    );
  });

  it("does not section a door entry whose revert was returned", () => {
    const record = line({
      head: sha(5),
      compositions: [composition(1, [1])],
      door: [door(1, { returned: AT })],
    });
    const text = body({ record, ahead: compare([commit(1)]) });
    expect(text).not.toContain("## Reverted off the line");
    expect(promotionPrograms(record, compare([commit(1)]))).toEqual([pid(1)]);
  });
});
