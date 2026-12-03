/** The line checkout adapter's revert, undo, programMerges and touchedBy against a real repository. */
import { type CommitSha, type ProgramId, ProgramIdSchema } from "@nightshift/contracts";
import { git, type LineCheckoutPort, nodeGitRunner } from "@nightshift/execution";
import { afterEach, describe, expect, it } from "vitest";
import { createLineRepo, type LineRepo } from "./line-repo.js";

const P1 = ProgramIdSchema.parse("prog_01J0000000000000000000000A");
const P2 = ProgramIdSchema.parse("prog_01J0000000000000000000000B");

const repos: LineRepo[] = [];
afterEach(async () => {
  await Promise.all(repos.splice(0).map((r) => r.close()));
});
const setup = async () => {
  const lr = await createLineRepo({ programs: ["p1", "p2"] });
  repos.push(lr);
  return { lr, checkout: lr.checkout() };
};
const parents = async (lr: LineRepo, commit: string) =>
  (await git(nodeGitRunner, ["rev-list", "--parents", "-n", "1", commit], { cwd: lr.repo }))
    .trim()
    .split(" ")
    .slice(1);
const subject = async (lr: LineRepo, commit: string) =>
  (await git(nodeGitRunner, ["log", "-1", "--format=%s", commit], { cwd: lr.repo })).trim();

/** Merges `commits` onto `base` the way the composer does, and returns the new head. */
const mergeOnto = async (
  checkout: LineCheckoutPort,
  base: CommitSha,
  merges: { program: ProgramId; commit: CommitSha; from?: CommitSha }[],
): Promise<CommitSha> => {
  const wt = await checkout.open(base);
  try {
    for (const { program, commit, from } of merges) {
      const out = await checkout.merge(
        wt,
        commit,
        `Merge program ${program} ${from ?? "(start)"}..${commit} into the line`,
      );
      expect(out.kind).toBe("merged");
    }
    return await checkout.head(wt);
  } finally {
    await checkout.close(wt);
  }
};

describe("the line checkout's revert", () => {
  it("takes two ranges of one program out as one commit", async () => {
    const { lr, checkout } = await setup();
    const a1 = await lr.commit("p1", { "a.txt": "a1\n" });
    const b = await lr.commit("p2", { "b.txt": "b\n" });
    const a2 = await lr.commit("p1", { "a2.txt": "a2\n" });
    const head = await mergeOnto(checkout, lr.initial, [
      { program: P1, commit: a1 },
      { program: P2, commit: b },
      { program: P1, commit: a2, from: a1 },
    ]);
    const merges = await checkout.programMerges(head, P1);
    expect(merges).toHaveLength(2);
    const wt = await checkout.open(head);
    const out = await checkout.revert(wt, merges, "Revert program P1 off the line");
    expect(out.kind).toBe("reverted");
    if (out.kind !== "reverted") return;
    expect(await parents(lr, out.head)).toEqual([head]);
    expect(await subject(lr, out.head)).toBe("Revert program P1 off the line");
    expect(await lr.readFileAtCommit(out.head, "a.txt")).toBeUndefined();
    expect(await lr.readFileAtCommit(out.head, "a2.txt")).toBeUndefined();
    expect(await lr.readFileAtCommit(out.head, "b.txt")).toBe("b\n");
    await checkout.close(wt);
  });

  it("takes a repaired range's merge out with the repair content", async () => {
    const { lr, checkout } = await setup();
    const line0 = await lr.commit("line", { "shared.txt": "line\n" });
    const p1 = await lr.commit("p1", { "shared.txt": "p1\n" });
    // The repair commit descends from the candidate and resolves the conflict.
    const wt0 = await checkout.open(line0);
    const candidate = await checkout.conflictCandidate(wt0, p1, "Candidate");
    await checkout.close(wt0);
    await git(nodeGitRunner, ["branch", "repair", candidate], { cwd: lr.repo });
    const fixed = await lr.commit("repair", { "shared.txt": "resolved\n", "extra.txt": "x\n" });
    const head = await mergeOnto(checkout, line0, [{ program: P1, commit: fixed }]);
    expect(await checkout.programMerges(head, P1)).toHaveLength(1);
    const wt = await checkout.open(head);
    const out = await checkout.revert(wt, await checkout.programMerges(head, P1), "Revert");
    expect(out.kind).toBe("reverted");
    if (out.kind !== "reverted") return;
    expect(await lr.readFileAtCommit(out.head, "shared.txt")).toBe("line\n");
    expect(await lr.readFileAtCommit(out.head, "extra.txt")).toBeUndefined();
    await checkout.close(wt);
  });

  it("gives a candidate with markers and the paths when a revert conflicts", async () => {
    const { lr, checkout } = await setup();
    const base = await lr.commit("line", { "f.txt": "base\n" });
    await git(nodeGitRunner, ["branch", "-f", "p1", base], { cwd: lr.repo });
    const a = await lr.commit("p1", { "f.txt": "one\n", "g.txt": "g\n" });
    const merged = await mergeOnto(checkout, base, [{ program: P1, commit: a }]);
    // A newer change to the same file, on top of the merge.
    await git(nodeGitRunner, ["branch", "top", merged], { cwd: lr.repo });
    const top = await lr.commit("top", { "f.txt": "two\n", "h.txt": "h\n" });
    const wt = await checkout.open(top);
    const out = await checkout.revert(wt, await checkout.programMerges(top, P1), "Revert");
    expect(out.kind).toBe("conflict");
    if (out.kind !== "conflict") return;
    expect(out.paths).toEqual(["f.txt"]);
    expect(await parents(lr, out.candidate)).toEqual([top]);
    expect(await lr.readFileAtCommit(out.candidate, "f.txt")).toContain("<<<<<<<");
    expect(await lr.readFileAtCommit(out.candidate, "g.txt")).toBeUndefined();
    expect(await lr.readFileAtCommit(out.candidate, "h.txt")).toBe("h\n");
    expect(await checkout.head(wt)).toBe(top);
    await checkout.close(wt);
  });

  it("undoes a revert composition with a repair commit on top", async () => {
    const { lr, checkout } = await setup();
    const a = await lr.commit("p1", { "a.txt": "a\n" });
    const head = await mergeOnto(checkout, lr.initial, [{ program: P1, commit: a }]);
    const wt = await checkout.open(head);
    const reverted = await checkout.revert(wt, await checkout.programMerges(head, P1), "Revert");
    if (reverted.kind !== "reverted") throw new Error("expected a clean revert");
    await checkout.close(wt);
    // A repair commit on top of the revert, as a repaired revert would be published.
    await git(nodeGitRunner, ["branch", "fix", reverted.head], { cwd: lr.repo });
    const fixed = await lr.commit("fix", { "note.txt": "n\n" });
    const wt2 = await checkout.open(fixed);
    const out = await checkout.undo(wt2, head, fixed, "Return program P1 to the line");
    expect(out.kind).toBe("reverted");
    if (out.kind !== "reverted") return;
    expect(await parents(lr, out.head)).toEqual([fixed]);
    expect(await subject(lr, out.head)).toBe("Return program P1 to the line");
    expect(await lr.readFileAtCommit(out.head, "a.txt")).toBe("a\n");
    expect(await lr.readFileAtCommit(out.head, "note.txt")).toBeUndefined();
    await checkout.close(wt2);
  });

  it("joins a repaired revert into one commit with the repair as its second parent", async () => {
    const { lr, checkout } = await setup();
    const base = await lr.commit("line", { "f.txt": "base\n" });
    await git(nodeGitRunner, ["branch", "-f", "p1", base], { cwd: lr.repo });
    const a = await lr.commit("p1", { "f.txt": "one\n", "g.txt": "g\n" });
    const merged = await mergeOnto(checkout, base, [{ program: P1, commit: a }]);
    await git(nodeGitRunner, ["branch", "top", merged], { cwd: lr.repo });
    const top = await lr.commit("top", { "f.txt": "two\n" });
    const wt = await checkout.open(top);
    const out = await checkout.revert(wt, await checkout.programMerges(top, P1), "Revert");
    if (out.kind !== "conflict") throw new Error("expected a conflict");
    await git(nodeGitRunner, ["branch", "repair", out.candidate], { cwd: lr.repo });
    const fixed = await lr.commit("repair", { "f.txt": "resolved\n" });
    const joined = await checkout.joinRepair(wt, fixed, top, `Revert program ${P1} off the line`);
    expect(await parents(lr, joined)).toEqual([top, fixed]);
    expect(await subject(lr, joined)).toBe(`Revert program ${P1} off the line`);
    expect(await lr.readFileAtCommit(joined, "f.txt")).toBe("resolved\n");
    expect(await checkout.sameTree(joined, fixed)).toBe(true);
    expect(await checkout.head(wt)).toBe(joined);
    const firstParent = (
      await git(nodeGitRunner, ["rev-list", "--first-parent", `${top}..${joined}`], {
        cwd: lr.repo,
      })
    )
      .trim()
      .split("\n");
    expect(firstParent).toEqual([joined]);
    await checkout.close(wt);
  });

  it("takes a repaired return's whole change out in a later revert", async () => {
    const { lr, checkout } = await setup();
    const base = await lr.commit("line", { "f.txt": "base\n" });
    await git(nodeGitRunner, ["branch", "-f", "p1", base], { cwd: lr.repo });
    const a = await lr.commit("p1", { "f.txt": "one\n", "a.txt": "a\n" });
    const head = await mergeOnto(checkout, base, [{ program: P1, commit: a }]);
    const wt = await checkout.open(head);
    const reverted = await checkout.revert(
      wt,
      await checkout.programMerges(head, P1),
      `Revert program ${P1} off the line`,
    );
    if (reverted.kind !== "reverted") throw new Error("expected a clean revert");
    // The return's repair: the program's work back, with an extra file the repair added.
    await git(nodeGitRunner, ["branch", "repair", reverted.head], { cwd: lr.repo });
    const fixed = await lr.commit("repair", { "f.txt": "one\n", "a.txt": "a\n", "x.txt": "x\n" });
    const returned = await checkout.joinRepair(
      wt,
      fixed,
      reverted.head,
      `Return program ${P1} to the line`,
    );
    expect(await checkout.programMerges(returned, P1)).toEqual([returned]);
    const again = await checkout.revert(
      wt,
      await checkout.programMerges(returned, P1),
      `Revert program ${P1} off the line`,
    );
    expect(again.kind).toBe("reverted");
    if (again.kind !== "reverted") return;
    expect(await lr.readFileAtCommit(again.head, "f.txt")).toBe("base\n");
    expect(await lr.readFileAtCommit(again.head, "a.txt")).toBeUndefined();
    expect(await lr.readFileAtCommit(again.head, "x.txt")).toBeUndefined();
    await checkout.close(wt);
  });

  it("names the programs whose merges last touched a path", async () => {
    const { lr, checkout } = await setup();
    const base = await lr.commit("line", { "shared.txt": "a\n", "only1.txt": "1\n" });
    await git(nodeGitRunner, ["branch", "-f", "p2", base], { cwd: lr.repo });
    const c = await lr.commit("p2", { "shared.txt": "a\nb\n" });
    const head = await mergeOnto(checkout, base, [{ program: P2, commit: c }]);
    expect(await checkout.touchedBy(head, ["shared.txt", "only1.txt"], P1)).toEqual([
      { path: "shared.txt", programs: [P2] },
      { path: "only1.txt", programs: [] },
    ]);
    expect(await checkout.touchedBy(head, ["shared.txt"], P2)).toEqual([
      { path: "shared.txt", programs: [] },
    ]);
  });

  it("stops programMerges at a previous revert and includes a return", async () => {
    const { lr, checkout } = await setup();
    const a = await lr.commit("p1", { "a.txt": "a\n" });
    const head1 = await mergeOnto(checkout, lr.initial, [{ program: P1, commit: a }]);
    const wt = await checkout.open(head1);
    const reverted = await checkout.revert(
      wt,
      await checkout.programMerges(head1, P1),
      `Revert program ${P1} off the line`,
    );
    if (reverted.kind !== "reverted") throw new Error("expected a clean revert");
    expect(await checkout.programMerges(reverted.head, P1)).toEqual([]);
    const returned = await checkout.undo(
      wt,
      head1,
      reverted.head,
      `Return program ${P1} to the line`,
    );
    if (returned.kind !== "reverted") throw new Error("expected a clean return");
    expect(await checkout.programMerges(returned.head, P1)).toEqual([returned.head]);
    await checkout.close(wt);
  });
});
