# P27 The Line's Door: Hold, Accept, Revert

## Overview

The line is the branch a project's work ships from (A-69), and for a line that
promotes, one pull request carries everything on it to `main` (A-70). Today
every program's work reaches the line as it lands. This program puts a door on
the line:

- **Hold.** A program can be planned to hold. It builds, verifies and publishes
  its branch as usual, and nothing of it reaches the line until the owner says
  so.
- **Accept or discard.** `nightshift line accept <program>` sends waiting work
  to the line, where it is composed and checked like any other.
  `nightshift line discard <program> --reason` records a no.
- **Revert.** `nightshift line revert <program> --reason` takes a program that
  already reached the line back off it. The line's run does the work, repairs
  and checks the line, pushes it and reports what happened (D-01).
- **Coming back.** A reverted program waits at the door like a held one, and
  `line accept` brings it back (D-02).

It is Pipkin's PK-21 and PK-22 (PIP-33, PIP-34), the first step of the direction
the owner ratified on 2026-12-02: the line stays one always-releasable branch,
and the decision about what ships is made at its door.

Not delivered here: picking selected programs off the line into a release, a
second line, sandbox deployments of a held branch, the check that unfinished
work is unreachable (PK-23), and M2 (snapshots, verify on demand, candidates).

## Who it is for

US-01 is an owner whose line is a development branch promoting to `main`, and
who builds some work in order to decide whether to ship it. Building is cheap
enough now that the decision often comes after the build. Today that undecided
work rides the same promotion pull request as work that must ship.

US-02 is the same owner when something already on the line should not ship.
Nothing can take it out today; the owner audits the line by hand.

## Architecture

What the code map (2026-12-01 and 2026-12-02) found:

- **Whether a run's work is owed to the line is decided in one place.** `owing`
  in `apps/api/src/runner/publisher.ts` sets `publication.lineOwed` on the
  run's dispatch whenever the program's contract has a `line`.
  `settleLineObligation` then queues `{ program, upTo }` on the line record
  (`appendQueueEntry`, `packages/core/src/rules/line.ts`) and starts the line's
  run. A local run never feeds the line (D-06 of P23); only a published remote
  run does.
- **The line record** (`LineRecordSchema`, `packages/contracts/src/v1/line.ts`)
  is one strict, compare-and-swapped record per (project, branch): `queue`,
  `held` (entries behind a repair), `batch`, the newest 50 `compositions` and
  `parked`, `push`, `promotion`. `held` and `waiting` are taken names.
- **The `line` setting** (`LineConfigSchema`, `line-config.ts`) is inherited
  whole from the config into each contract, and `promotionConfigOf` reads
  `promote` from the newest contract naming the branch. A program that restated
  `line` to differ in one field would restate all of it.
- **The composer** (`packages/execution/src/line/compose.ts`, `git.ts`) merges
  each range with `git merge --no-ff -m "Merge program <id> <from>..<upTo> into
  the line"`, one merge commit per range even inside a batch, and skips a head
  that is already an ancestor. A conflict or a failed check becomes a line
  repair job with a budget of three, recorded as the line run's decision; spent
  repairs park the range, and `nightshift line requeue` retries it.
- **A range composed once is never queued again** (`alreadyTaken`), so bringing
  reverted work back cannot be a re-queue of the same head.
- **The promotion body** (`packages/core/src/line/promotion.ts`) lists programs
  from the commits GitHub's compare returns: by the kept composition, or by
  parsing the merge subject. A reverted program's merges are still among those
  commits.
- **Only a person may requeue** (`postLineRequeue`, `apps/api/src/operations/line.ts`);
  the line's engine token reaches the line routes for its own project and
  branch. Routes need no CDK change; `infra/**` is out of scope.

Afterwards:

```
 plan: this program holds          ─► run builds, verifies, publishes its branch
                                       └─ publisher: at the door (not queued)
 nightshift line accept <program>  ─► queued ─► line run composes, checks, pushes
 nightshift line discard <program> ─► recorded no; never queued; branch kept

 nightshift line revert <program>  ─► recorded request, returns at once
                                       └─ line run: take the program's merges out
                                          ├─ clean and checks pass ─► push
                                          └─ conflict or checks fail ─► repair job ─► check ─► push
                                          └─ report: what was taken out, what the repair changed
                                       └─ the program is now at the door
 nightshift line accept <program>  ─► its work returns as a new commit, plus any newer head
```

## Strands

### S-01 The door: hold, accept, discard

**What will exist afterwards.** A plan can say its program holds, and a project
can make that its default. A holding program's run is an ordinary run; the only
difference is that its published branch is not queued to the line. The line
record has a **door**: the programs waiting for a decision, each with its newest
published head and since when, and the decisions taken. `nightshift line
accept` and `line discard` act on it, `line status` and the run's report show
it, and the Studio's line row counts what waits.

#### Approach

- **The setting.** The project default lives in the config's `line`
  (`entry: "flow" | "hold"`, absent means flow). The program's own choice is a
  top-level contract field (`lineEntry`), inherited from the config's default
  when the contract does not state it, so a program never restates `line`. It
  is optional with no zod default and is left out of the plan hash when absent,
  as `stories` is, so existing contracts hash as they did. `plan check` refuses
  hold where there is no line.
- **The door on the line record.** A new optional field (not `held`, not
  `waiting`): one entry per program, with `program`, `upTo` (its newest
  published head), `since`, why it is there (`held` by its plan, or `reverted`
  by S-02), and its decision once taken (`accepted` or `discarded`, by whom,
  when, and the reason for a discard). The rules are pure functions in
  `core/rules/line.ts` beside `appendQueueEntry`: put or refresh an entry at
  the door, accept, discard.
- **The publisher.** Where it queues today, it asks the rule: a program at the
  door and not accepted is refreshed there and not queued; an accepted one is
  queued as today. The dispatch still records that the publication was settled,
  so the reconciler does not retry it forever. The line record is created by a
  held program's first publication if it does not exist.
- **Accept and discard** are user-only operations beside `line.requeue`, with
  their cells in every authorisation table. Accept queues the door entry's
  head, marks the program accepted and starts the line's run, answering as
  requeue does. Discard records the no; a later accept is still allowed.
- **Telling the owner.** `line status` lists the door. The run report's
  `lineReach` gains "waiting for a decision", naming the program branch (what a
  sandbox deploy would be built from). The Studio's line row shows the count.
  `line accept` and `line discard` take the program's name or id, as
  `line requeue` does.
- **Tests.** The rules and their property that a held head is never in the
  queue; the publisher against the fake remote; the operations; the CLI; the
  line end-to-end test gains a held program accepted and one discarded, and
  must pass unchanged for a flowing one.

The publisher's change is the risky part: it decides what reaches the branch
that ships. Its jobs are high risk.

#### Considered and rejected

- **The choice inside the contract's `line` object.** `line` is inherited
  whole and the promotion setting is read from the newest contract naming the
  branch; a program differing in one field would restate the rest and could
  change the project's promotion by accident.
- **Holding in the queue with a flag.** The composer takes the whole queue as
  a batch and a replacement owner recovers from it; a held entry there would be
  one every reader has to skip.
- **Recording the hold on the program or the run.** The question "what is
  waiting to enter this line" is the line's, and `line status` and the
  promotion body already read one record.
- **Holding single strands.** A program holds or flows whole; a strand-level
  door would need PK-23's reachability rule to be safe.

### S-02 Revert, and coming back

**What will exist afterwards.** `nightshift line revert <program> --reason`
records a request and returns. The line's run takes every merge of that program
off the line as one new commit, checks the result, and pushes it. When taking
the work out conflicts with later work, or the checks fail without it, a line
repair job fixes the line and the revert still completes (D-01). The settlement,
the report, `line status` and the promotion pull request say what happened. The
program then waits at the door, and `line accept` brings it back (D-02).

#### Approach

- **The request** is a user-only operation beside requeue. It records on the
  line record who asked, when and why, and starts the line's run. The line has
  work when a revert is pending (`lineHasWork`), so the reconciler starts it
  too.
- **Finding the program's work.** The line's first-parent history holds one
  merge commit per range, named by the kept composition or by its subject. A
  program has one merge per range it ever landed; a repaired range's merge has
  the repair as its second parent. Reverting each merge against its first
  parent, newest first, takes out exactly what that merge brought to the line,
  repairs included.
- **One commit.** The composer's checkout port gains a revert: in a worktree at
  the line's head, revert those merges and commit the result once, with a
  subject of the same kind as a merge's (`Revert program <id> off the line`),
  which the promotion body can parse when the composition is no longer kept.
- **Repair, never refuse (D-01).** A conflict while reverting is handed to the
  line repair job the way an entry conflict is: the conflicted state committed
  as a candidate, the repair builds on it. A clean revert whose checks fail is
  handed to the same job with the failing checks. The existing budget, cause
  text, examination and decision apply. Spent repairs park the revert, and
  `line requeue` retries it.
- **Settling.** A composition gains an optional `reverts` entry: the program,
  the merge commits taken out, who asked and why. Its `ranges` may then be
  empty; that is the one relaxation of the stored shape, and a composition with
  neither is refused. The push, the bundle, the settlement events and the
  compare-and-swap are the existing ones. A revert is composed on its own, not
  in a batch with ranges, so its verification is its own.
- **At the door.** Settling a revert puts the program at the door as
  `reverted`. Its later publications are held like any program's there.
- **Coming back.** Accepting a `reverted` program queues a return, not the same
  head again. The composer reverts the revert commit, which restores the work
  as a new commit, then merges the branch's newest head if it has moved. Both
  are checked and repaired like any entry.
- **Saying what happened.** The promotion body drops a reverted program from
  what it promotes and adds a section for what was reverted off the line: who,
  why, and whether a repair was needed. When the program had already been
  promoted, the section says the pull request removes it from the target. The
  line run's report gains a section per revert; for a repair it lists the files
  changed and, for each, the other programs whose merges last touched it.
  `line status` shows a revert queued, in progress, done or parked.
- **Tests** run against real git in the line end-to-end test: the cases in the
  strand's acceptance, including a program with two ranges and one whose range
  was itself repaired.

The composer's revert and the settlement shape are high risk: they write the
branch that ships and change a stored record every reader parses strictly.

#### Considered and rejected

- **Refusing a revert that conflicts or fails its checks.** My leaning; the
  owner chose repair (D-01), because the answer arrives long after the command
  and a refusal then is the wrong experience.
- **Resetting or force-pushing the line to before the program.** It rewrites a
  shipped branch and drops everything that landed after.
- **Bringing work back by rebuilding the program's commits under new ids.** It
  rewrites verified commits. Reverting the revert keeps every commit as
  published.
- **Re-queueing the same head to bring it back.** Git sees it as already
  merged and merges nothing, and `alreadyTaken` refuses it.
- **A revert in the same batch as ranges.** One verification would then cover
  both, and a failure could not be laid at either.
- **Reverting dependants automatically.** The owner reverts what they name;
  the repair makes the rest stand without it, and the report says what it
  touched.

### S-03 Saying it: architecture, skills, AGENTS.md

**What will exist afterwards.** `docs/architecture.md` has row A-72 (the door:
hold, accept, discard) and row A-73 (revert and return, repairing and
reporting), each naming what it amends in A-69 and A-70 and what was rejected.
The plan-program skill asks whether a program holds and says held work is built
on only after it is accepted. The run-program and nightshift skills and
AGENTS.md say how held work is accepted or discarded and how a program is
reverted and brought back.

#### Approach

- `docs/architecture.md`: two rows in the file's style, with this plan's
  decisions and rejected alternatives.
- `skills/plan-program/SKILL.md`: the question to ask in planning, the contract
  field, and the consequence for a program that wants to build on held work.
- `skills/run-program/SKILL.md`, `skills/nightshift/SKILL.md` and `AGENTS.md`
  where they describe the line: the three commands and what each does.

The names it writes are the ones this plan fixes: `line.entry` in the config,
`lineEntry` in the contract, `nightshift line accept | discard | revert`.

#### Considered and rejected

- **Leaving it to the command help.** A planner decides hold or flow before
  any command is run, so the planning skill has to ask.

## Decisions

D-01 to D-03 are in the contract, answered by the owner on 2026-12-01 and
2026-12-02. On D-01 the owner chose against my leaning.

## Risks

- **A change to what reaches the branch that ships.** The door is opt-in and
  the default is today's behaviour; the line end-to-end test must pass
  unchanged for a flowing program.
- **A repair after a revert edits other programs' work without review.** That
  is D-01's cost, accepted by the owner. It is bounded by the repair budget,
  examined as line repairs are, recorded as a decision, and reported with the
  files it touched.
- **A stored record every reader parses strictly.** The reconciler stopped for
  six days in November on records a strict schema refused. Every new field is
  optional, the one relaxation (`ranges` may be empty beside `reverts`) is read
  by code deployed in the same release, and the smoke's reconciler tick runs
  after the deploy.
- **A long-held program goes stale.** The line moves while it waits. Accepting
  it composes it onto the line as it then is, and a conflict is repaired there,
  once.
- **The trial needs a line that promotes.** It is
  `wildorder/nightshift-line-sandbox` (`develop` promoting to `main`), after
  this ships with a new runner image, since the composer changes.
