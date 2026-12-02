/**
 * The promotion pull request's rules (P26): what the target has that the line
 * lacks, what the line holds that the target lacks, and the words of the pull
 * request that says so. All pure: the publisher reads GitHub and writes the
 * pull request; nothing here does either.
 */
import {
  type LineComposition,
  type LineRecord,
  type LineRepairRef,
  type LineWaiting,
  type ProgramId,
  ProgramIdSchema,
} from "@nightshift/contracts";

/** The most characters a promotion body may have; GitHub's own limit is 65536. */
export const MAX_PROMOTION_BODY_CHARS = 60_000;

/** One commit as a GitHub compare lists it. */
export interface PromotionCommit {
  readonly sha: string;
  readonly subject: string;
  readonly parents: readonly string[];
  /** The tree the commit records. */
  readonly tree: string;
}

/** A GitHub compare's result, as `GitHubPromotionClient.compare` returns it. */
export interface PromotionCompare {
  readonly aheadBy: number;
  readonly behindBy: number;
  readonly commits: readonly PromotionCommit[];
  readonly complete: boolean;
}

export interface DivergedCommits {
  readonly commits: readonly { readonly sha: string; readonly subject: string }[];
  readonly count: number;
  readonly complete: boolean;
}

/** The most diverged commits the warning names. */
const WARNING_COMMITS = 10;
/** The most characters of any one line's free text. */
const MAX_TEXT_CHARS = 300;
/** The room each list of the body may take; the sum plus the fixed lines stays under the bound. */
const WARNING_BUDGET = 6_000;
const PROGRAMS_BUDGET = 22_000;
const REVERTS_BUDGET = 8_000;
const REPAIRS_BUDGET = 12_000;
const VERIFICATION_BUDGET = 10_000;

const shortSha = (sha: string): string => sha.slice(0, 7);

const oneLine = (text: string, max = MAX_TEXT_CHARS): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/** How much of a program's objective one row of the body shows. */
const SUMMARY_CHARS = 200;

/**
 * The first sentence of a text, on one line; one longer than `max` is cut at a
 * word, never inside one, and ends in an ellipsis.
 */
const firstSentence = (text: string, max: number): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  const end = flat.search(/[.!?](\s|$)/);
  const sentence = end === -1 ? flat : flat.slice(0, end + 1);
  if (sentence.length <= max) return sentence;
  const cut = sentence.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:–—-]+$/, "")}…`;
};

/** The non-first parents of a merge commit, when none is itself target-only; else none. */
export const lineParentsOf = (
  behind: Pick<PromotionCompare, "commits">,
  commit: PromotionCommit,
): readonly string[] => {
  if (commit.parents.length < 2) return [];
  const listed = new Set(behind.commits.map((candidate) => candidate.sha));
  const others = commit.parents.slice(1);
  return others.some((parent) => listed.has(parent)) ? [] : others;
};

/**
 * The target's commits the line lacks. `behind` is `compare(base = line head,
 * head = target)`: its `commits` are the target-only ones and `aheadBy` counts
 * them. A merge commit is not divergence only with evidence that it introduced
 * nothing: every non-first parent is on the line (absent from the list) and
 * the commit's tree equals the tree of one of them (`lineParentTrees`, by
 * sha), as the merge commit of an earlier promotion does. A merge with edits,
 * a squash or rebase merge, a direct commit, or a merge without that evidence
 * is divergence. An incomplete list cannot show the exclusion, so it counts
 * `aheadBy`, conservatively diverged.
 */
export const divergedCommits = (
  behind: PromotionCompare,
  lineParentTrees: ReadonlyMap<string, string> = new Map(),
): DivergedCommits => {
  const kept = behind.commits
    .filter((commit) => {
      const parents = lineParentsOf(behind, commit);
      return !(
        parents.length > 0 && parents.some((parent) => lineParentTrees.get(parent) === commit.tree)
      );
    })
    .map((commit) => ({ sha: commit.sha, subject: commit.subject }));
  return {
    commits: kept,
    count: behind.complete ? kept.length : behind.aheadBy,
    complete: behind.complete,
  };
};

const MERGE_SUBJECT = /^Merge program (\S+) .* into the line$/;
const REVERT_SUBJECT = /^Revert program (\S+) off the line$/;
const RETURN_SUBJECT = /^Return program (\S+) to the line$/;

/** A program taken off the line that the promotion's commits still concern, as the body says it. */
export interface PromotionRevert {
  readonly program: ProgramId;
  /** Absent when only a commit subject names the revert and its facts are evicted. */
  readonly by?: string;
  readonly requestedAt?: string;
  readonly reason?: string;
  /** The commits taken out; absent when unknown (subject only). */
  readonly merges?: readonly string[];
  /** The revert's commit on the line; absent when unknown. */
  readonly commit?: string;
  /** The repair the revert needed; absent when none was, or when unknown (`known` false). */
  readonly repair?: LineRepairRef;
  /** False when nothing but a commit subject remains, so whether a repair ran is not recorded. */
  readonly known: boolean;
}

interface PromotionWalk {
  readonly programs: ProgramId[];
  readonly reverts: PromotionRevert[];
}

/**
 * What the commits the target lacks say of the line, in the order the line
 * took them: the programs it holds (every range program of each kept
 * composition whose commit is in `ahead`, and the programs only a commit's
 * subject names), minus those a revert took off and no return put back. The
 * line record's door entries with an unreturned revert are durable and
 * decide which programs are reverted even when their composition is evicted.
 */
const walkPromotion = (
  record: LineRecord,
  ahead: Pick<PromotionCompare, "commits">,
): PromotionWalk => {
  const byCommit = new Map<string, LineComposition>();
  for (const composition of record.compositions) byCommit.set(composition.commit, composition);
  const accounted = new Set<string>();
  for (const { sha } of ahead.commits) {
    for (const range of byCommit.get(sha)?.ranges ?? []) accounted.add(range.program);
  }
  const programs: ProgramId[] = [];
  const reverts = new Map<ProgramId, PromotionRevert>();
  const add = (id: ProgramId): void => {
    reverts.delete(id);
    if (!programs.includes(id)) programs.push(id);
  };
  const take = (id: ProgramId, revert: PromotionRevert): void => {
    const at = programs.indexOf(id);
    if (at !== -1) programs.splice(at, 1);
    reverts.set(id, revert);
  };
  for (const { sha, subject } of ahead.commits) {
    const composition = byCommit.get(sha);
    if (composition !== undefined) {
      const { revert } = composition;
      if (revert?.kind === "revert") {
        take(revert.program, {
          program: revert.program,
          by: revert.by,
          requestedAt: revert.requestedAt,
          ...(revert.reason === undefined ? {} : { reason: revert.reason }),
          merges: revert.merges,
          commit: composition.commit,
          ...(composition.repair === undefined ? {} : { repair: composition.repair }),
          known: true,
        });
      } else if (revert?.kind === "return") {
        add(revert.program);
      }
      for (const range of composition.ranges) add(range.program);
      continue;
    }
    const merged = ProgramIdSchema.safeParse(MERGE_SUBJECT.exec(subject)?.[1]);
    if (merged.success && !accounted.has(merged.data)) {
      add(merged.data);
      continue;
    }
    const reverted = ProgramIdSchema.safeParse(REVERT_SUBJECT.exec(subject)?.[1]);
    if (reverted.success) {
      take(reverted.data, { program: reverted.data, commit: sha, known: false });
      continue;
    }
    const returned = ProgramIdSchema.safeParse(RETURN_SUBJECT.exec(subject)?.[1]);
    if (returned.success) add(returned.data);
  }
  const aheadShas = new Set(ahead.commits.map((commit) => commit.sha));
  for (const entry of record.door ?? []) {
    const { revert } = entry;
    if (entry.why !== "reverted" || revert === undefined || revert.returned !== undefined) continue;
    const at = programs.indexOf(entry.program);
    if (at !== -1) programs.splice(at, 1);
    // A revert whose commit the target already holds changes nothing in this pull request.
    if (!aheadShas.has(revert.commit) && ahead.commits.length > 0 && !reverts.has(entry.program)) {
      continue;
    }
    reverts.set(entry.program, {
      program: entry.program,
      by: revert.by,
      requestedAt: revert.requestedAt,
      reason: revert.reason,
      merges: revert.merges,
      commit: revert.commit,
      ...(revert.repair === undefined ? {} : { repair: revert.repair }),
      known: true,
    });
  }
  return { programs, reverts: [...reverts.values()] };
};

/**
 * The programs on the line the target lacks, in the order the line took them;
 * a program reverted off the line is not among them (see `promotionReverts`).
 */
export const promotionPrograms = (
  record: LineRecord,
  ahead: Pick<PromotionCompare, "commits">,
): readonly ProgramId[] => walkPromotion(record, ahead).programs;

/** The programs reverted off the line, not returned since, that this pull request concerns. */
export const promotionReverts = (
  record: LineRecord,
  ahead: Pick<PromotionCompare, "commits">,
): readonly PromotionRevert[] => walkPromotion(record, ahead).reverts;

export const promotionTitle = (record: LineRecord, to: string): string =>
  `Promote ${record.branch} to ${to}`;

export interface PromotionProgramFacts {
  /** The program's objective; the body shows its first sentence. */
  readonly objective?: string;
  /** Its run has ended succeeded; otherwise only part of it is on the line. */
  readonly whole: boolean;
  readonly programsDirectory: string;
  /**
   * The directory name a run publishes the program under (its plan draft's
   * name); absent when it has no draft, in which case nothing was published.
   */
  readonly name?: string;
}

/** The decision a line repair recorded, as the body words it. */
export interface PromotionRepairFacts {
  readonly cause?: string;
  readonly gates?: readonly string[];
  readonly choice: string;
  readonly rationale?: string;
}

export interface PromotionBodyInput {
  readonly record: LineRecord;
  readonly to: string;
  /** `owner/name`. */
  readonly repository: string;
  /** `compare(base = target, head = line)`. */
  readonly ahead: PromotionCompare;
  readonly diverged: DivergedCommits;
  readonly programs: ReadonlyMap<ProgramId, PromotionProgramFacts>;
  /** By repair job contract id; a repair absent here is worded "decision not recorded". */
  readonly repairs?: ReadonlyMap<string, PromotionRepairFacts>;
}

const divergedWords = (
  commits: readonly { readonly sha: string; readonly subject: string }[],
  count: number,
  limit: number,
): string[] => {
  const lines = commits
    .slice(0, limit)
    .map((commit) => `- \`${shortSha(commit.sha)}\` ${oneLine(commit.subject)}`);
  const more = count - Math.min(commits.length, limit);
  if (more > 0) lines.push(`- and ${more} more`);
  return lines;
};

const remedy = (to: string, line: string): string =>
  `Merge \`${to}\` into \`${line}\`, or protect \`${to}\` so only this promotion merges into it. Nightshift never merges \`${to}\` into the line.`;

/** Lines that fit `budget` characters, then an "and N more" line for the rest. */
const withinBudget = (lines: readonly string[], budget: number): string[] => {
  const out: string[] = [];
  let used = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    // Leave room for the "and N more" line.
    if (used + line.length + 1 + 40 > budget) {
      out.push(`- and ${lines.length - index} more`);
      return out;
    }
    out.push(line);
    used += line.length + 1;
  }
  return out;
};

const repairDecisionWords = (facts: PromotionRepairFacts | undefined): string => {
  if (facts === undefined) return "decision not recorded";
  const why: string[] = [];
  if (facts.cause !== undefined) why.push(`cause ${oneLine(facts.cause, 60)}`);
  if (facts.gates !== undefined && facts.gates.length > 0) {
    why.push(`gates ${oneLine(facts.gates.join(", "), 120)}`);
  }
  const decided = `decided: ${oneLine(facts.choice, 200)}`;
  const rationale =
    facts.rationale === undefined ? "" : `, because ${oneLine(facts.rationale, 200)}`;
  return [...why, `${decided}${rationale}`].join("; ");
};

const repairLines = (
  record: LineRecord,
  aheadShas: ReadonlySet<string>,
  repairs: ReadonlyMap<string, PromotionRepairFacts>,
): string[] =>
  record.compositions
    .filter(
      (composition) =>
        aheadShas.has(composition.commit) &&
        (composition.resolver?.decision === "resolved" || composition.repair !== undefined),
    )
    .map((composition) => {
      const parts = [`\`${shortSha(composition.commit)}\``];
      if (composition.resolver !== undefined) {
        const detail =
          composition.resolver.detail === undefined
            ? ""
            : `: ${oneLine(composition.resolver.detail)}`;
        parts.push(`resolver ${composition.resolver.decision}${detail}`);
      }
      if (composition.repair !== undefined) {
        parts.push(
          `repair run ${composition.repair.runId}, job ${composition.repair.jobContractId}; ${repairDecisionWords(repairs.get(composition.repair.jobContractId))}`,
        );
      }
      return `- ${parts.join("; ")}`;
    });

const revertLines = (
  reverts: readonly PromotionRevert[],
  aheadShas: ReadonlySet<string>,
  to: string,
  programs: ReadonlyMap<ProgramId, PromotionProgramFacts>,
  repairs: ReadonlyMap<string, PromotionRepairFacts>,
): string[] =>
  reverts.map((revert) => {
    const name = programs.get(revert.program)?.name;
    const label =
      name === undefined ? `\`${revert.program}\`` : `**${name}** (\`${revert.program}\`)`;
    const asked =
      revert.by === undefined
        ? "who asked and why are no longer recorded"
        : `asked by ${revert.by}${revert.requestedAt === undefined ? "" : ` at ${revert.requestedAt}`}${revert.reason === undefined ? "" : `: ${oneLine(revert.reason)}`}`;
    const repair = !revert.known
      ? "whether a repair was needed is no longer recorded"
      : revert.repair === undefined
        ? "no repair was needed"
        : `a repair was needed (repair run ${revert.repair.runId}, job ${revert.repair.jobContractId}; ${repairDecisionWords(repairs.get(revert.repair.jobContractId))})`;
    const merges = revert.merges;
    const unpromoted = merges === undefined ? 0 : merges.filter((sha) => aheadShas.has(sha)).length;
    const reach =
      merges === undefined || merges.length === 0
        ? `if its work is already on \`${to}\`, this pull request removes it from \`${to}\``
        : unpromoted === 0
          ? `its work is already on \`${to}\`; this pull request removes it from \`${to}\``
          : unpromoted === merges.length
            ? `its work never reached \`${to}\`, so this pull request does not add it`
            : `part of its work is already on \`${to}\` (${merges.length - unpromoted} of its ${merges.length} merges were already promoted); this pull request removes that part from \`${to}\``;
    return `- ${label}: reverted off the line, ${asked}; ${repair}; ${reach}.`;
  });

const verificationLines = (record: LineRecord): string[] => {
  const composition =
    record.compositions.find((candidate) => candidate.commit === record.head) ??
    record.compositions[record.compositions.length - 1];
  if (composition === undefined) return [];
  const { verification } = composition;
  const lines = [
    `Verification of \`${shortSha(verification.commitSha)}\`: **${verification.outcome}**`,
  ];
  const commands = verification.commands.map((command) => {
    const result =
      command.exitCode !== undefined
        ? `exit ${command.exitCode}`
        : command.deferred !== undefined
          ? "deferred"
          : "skipped";
    return `- \`${oneLine(command.command, 200)}\`: ${result}`;
  });
  return [...lines, ...withinBudget(commands, VERIFICATION_BUDGET)];
};

/** The pull request body: the warning if the target diverged, then what the line holds. */
export const promotionBody = (input: PromotionBodyInput): string => {
  const { record, to, repository, ahead, diverged, programs } = input;
  const out: string[] = [];

  if (diverged.commits.length > 0 || diverged.count > 0) {
    out.push(
      `> **Warning: \`${to}\` has ${diverged.count} commit${diverged.count === 1 ? "" : "s"} the line \`${record.branch}\` lacks.**`,
      "",
      ...withinBudget(
        divergedWords(diverged.commits, diverged.count, WARNING_COMMITS),
        WARNING_BUDGET,
      ),
      "",
      remedy(to, record.branch),
      "",
    );
  }

  out.push(
    `Promotes line \`${record.branch}\` to \`${to}\`.`,
    "",
    record.head === undefined
      ? "Head: not yet known."
      : `This describes head \`${shortSha(record.head)}\` (${record.head}).`,
    "",
  );

  const aheadShas = new Set(ahead.commits.map((commit) => commit.sha));
  const { programs: ids, reverts } = walkPromotion(record, ahead);
  out.push("## Programs", "");
  if (ids.length === 0) {
    out.push("No program is named by the commits the target lacks.");
  } else {
    const rows = ids.map((id) => {
      const facts = programs.get(id);
      const name = facts?.name;
      const link =
        name === undefined
          ? "no report published"
          : `[report](https://github.com/${repository}/blob/${record.branch}/${facts?.programsDirectory ?? "docs/programs"}/${name}/report.md)`;
      const label = name === undefined ? `\`${id}\`` : `**${name}** (\`${id}\`)`;
      const summary =
        facts?.objective === undefined ? "" : ` ${firstSentence(facts.objective, SUMMARY_CHARS)}`;
      return `- ${label}, ${facts?.whole === true ? "whole" : "part"}:${summary} ${link}`;
    });
    out.push(...withinBudget(rows, PROGRAMS_BUDGET));
  }
  if (!ahead.complete) {
    const unlisted = Math.max(ahead.aheadBy - ahead.commits.length, 0);
    out.push(
      "",
      `${unlisted} commit${unlisted === 1 ? "" : "s"} the line holds were not listed by GitHub, so programs they carry may be missing above.`,
    );
  }

  if (reverts.length > 0) {
    out.push(
      "",
      "## Reverted off the line",
      "",
      ...withinBudget(
        revertLines(reverts, aheadShas, to, programs, input.repairs ?? new Map()),
        REVERTS_BUDGET,
      ),
    );
  }

  const repairs = repairLines(record, aheadShas, input.repairs ?? new Map());
  if (repairs.length > 0) {
    out.push("", "## Repairs made on the line", "", ...withinBudget(repairs, REPAIRS_BUDGET));
  }

  const verification = verificationLines(record);
  if (verification.length > 0) out.push("", "## Verification", "", ...verification);

  out.push(
    "",
    "Merge with a merge commit, not squash or rebase: either of those makes the target diverge from the line.",
  );

  // The shares above keep this far under the bound; this is the guarantee, cutting whole lines only.
  while (out.join("\n").length > MAX_PROMOTION_BODY_CHARS && out.length > 1) out.pop();
  return out.join("\n");
};

/** What the line waits for: its own, plus what its promotion adds. */
export const lineWaitingReasons = (record: LineRecord): LineWaiting[] => {
  const reasons: LineWaiting[] = record.waiting === undefined ? [] : [record.waiting];
  const promotion = record.promotion;
  if (promotion?.diverged !== undefined) {
    const { commits, count, since } = promotion.diverged;
    const named = commits
      .slice(0, 3)
      .map((commit) => `${shortSha(commit.sha)} ${oneLine(commit.subject, 80)}`)
      .join("; ");
    reasons.push({
      reason: "promotion_diverged",
      detail: `${promotion.to} has ${count} commit${count === 1 ? "" : "s"} the line lacks${named === "" ? "" : ` (${named}${count > 3 ? "; …" : ""})`}. ${remedy(promotion.to, record.branch)}`,
      since,
    });
  }
  if (promotion?.blocked?.reason === "pull_requests_permission") {
    reasons.push({
      reason: "promotion_forbidden",
      detail:
        "Give the Nightshift GitHub App 'Pull requests: Read and write' and have the installation accept it.",
      since: promotion.blocked.since,
    });
  }
  return reasons;
};
