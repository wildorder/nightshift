import type { CommitSha, ProgramId } from "@nightshift/contracts";
import type { LineRepairRequest } from "@nightshift/execution";
import { describe, expect, it } from "vitest";
import { decisionOf, lineRepairBrief } from "./line-repair.js";

const sha = (c: string) => c.repeat(40) as CommitSha;
const PROGRAM = "prog_a" as ProgramId;

const request = (
  kind: "revert" | "return",
  extra: Partial<LineRepairRequest> = {},
): LineRepairRequest => ({
  cause: "line_conflict",
  range: { program: PROGRAM, upTo: sha("b") },
  base: sha("b"),
  lineHead: sha("c"),
  paths: ["shared.txt"],
  held: [],
  checks: [],
  landedSince: [],
  recentRepairs: [],
  attempt: 1,
  revert: { program: PROGRAM, kind, merges: [sha("1"), sha("2")] },
  ...extra,
});

describe("the repair brief of a revert or a return", () => {
  it("names the program, the merges and the conflicting paths for a revert", () => {
    const brief = lineRepairBrief(request("revert"));
    expect(brief).toContain(`reverting program ${PROGRAM}`);
    expect(brief).toContain(`${"1".repeat(12)}, ${"2".repeat(12)}`);
    expect(brief).toContain(`line with program ${PROGRAM}'s merges taken out`);
    expect(brief).toContain(`stand without program ${PROGRAM}'s work`);
    expect(brief).toContain("keeping the intent of the work that came after it");
    expect(brief).toContain("Conflicting paths:\n  shared.txt");
    expect(brief).not.toContain("Range being composed");
  });

  it("says put back and with for a return, and lists the failing checks for a red one", () => {
    const brief = lineRepairBrief(
      request("return", {
        cause: "line_red",
        checks: [{ stepId: "test", command: "npm test", exitCode: 1, tail: "boom" }],
      }),
    );
    expect(brief).toContain(`returning program ${PROGRAM}`);
    expect(brief).toContain(`line with program ${PROGRAM}'s merges put back`);
    expect(brief).toContain(`stand with program ${PROGRAM}'s work`);
    expect(brief).toContain("--- test: npm test (exit 1)\nboom");
  });

  it("says a revert must not keep the program's code, and lists the attempts already turned down", () => {
    const brief = lineRepairBrief(
      request("revert", {
        recentRepairs: [
          {
            range: { program: PROGRAM, upTo: sha("c") },
            cause: "the revert conflicted in shared.txt",
            outcome: "failed",
            words: "the program has not been removed",
          },
        ],
      }),
    );
    expect(brief).toContain(
      "Keeping the program's code so the later work still runs is not a repair",
    );
    expect(brief).toContain("Earlier attempts at this revert");
    expect(brief).toContain("the program has not been removed");
  });

  it("keeps the range wording when nothing is being reverted", () => {
    const { revert: _revert, ...plain } = request("revert");
    const brief = lineRepairBrief(plain);
    expect(brief).toContain("Range being composed");
  });

  it("records a decision that names the program, the merges and the cause", () => {
    const conflict = decisionOf(request("revert"), ["shared.txt"]);
    expect(conflict.context).toContain(`revert of program ${PROGRAM}`);
    expect(conflict.context).toContain(`merges ${"1".repeat(12)}, ${"2".repeat(12)}`);
    expect(conflict.context).toContain("conflicted in shared.txt");
    expect(conflict.choice).toContain("line_conflict");
    const red = decisionOf(request("return", { cause: "line_red" }), ["test"]);
    expect(red.context).toContain(`return of program ${PROGRAM}`);
    expect(red.context).toContain("is red: test failed");
  });
});
