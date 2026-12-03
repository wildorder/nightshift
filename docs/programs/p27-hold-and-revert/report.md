# Report: A program can hold at the line's door: it builds, verifies and publishes its branch as usual, and its work reaches the l

Run `run_01M8W27WCRHEVF0VDEAR08674G` of plan `e278aebcf880`: **succeeded**. All three strands of P27 integrated. S-01 (the door: hold, accept, discard) landed 24107e37 after seven jobs; verification and examination passed. S-03 (architecture rows A-72/A-73, plan-program, run-program, nightshift skills, AGENTS.md) landed bd4fa807; the examiner raised 1 non-blocking finding. S-02 (revert and coming back) landed c29761cc on its third attempt: its own orchestrator fixed 4 examiner findings in round 1 (a repaired return could drop a newer head; a revert accepted for queued-but-unlanded work; others) and 2 in round 2 (a revert now requires actual landing evidence; a parked revert stays retryable). The examination then passed. S-02 recorded departures from the plan's wording, which are in its decisions: one `revert` per composition rather than a `reverts` list; a return undoes the revert composition's net change; a revert's conflict or failing checks are repaired inline within its own batch while the queue waits behind it. No retries by the root orchestrator, no parked or deferred strands, no skipped or raised steps.

3 of 3 strands succeeded; 0 deferred; 0 parked. Wall clock 127 min 3 s.

## Completion histories

none recorded: nightshift completion create ... groups the runs that delivered one outcome. This run's own outcome is not completion.

GitHub has every landing: `program/p27-hold-and-revert` is at `c29761cc5d5d`.

## Stories

### US-01 A program they have not decided on waits on its own branch, where they can look at it; it reaches the line when they acc: done

- **Who:** An owner whose line is a development or staging branch that promotes to main, and who builds some work in order to decide whether to ship it
- **Today:** Every program's work reaches the line as it lands, so work they are only trying out sits in the same promotion pull request as work that must ship, and they audit the line by hand before every merge.
- **Afterwards:** A program they have not decided on waits on its own branch, where they can look at it; it reaches the line when they accept it and never if they discard it, so the line and its promotion pull request hold only work they said yes to.
> "there will be nightshift work that is spun up in order to see and make a decision - not after a decision"
> "so there's some crazy stuff I'm just trying out, but other stuff that's mission critical. they're all landing in one PR"

Criteria: SC-01 met, SC-02 met, SC-03 met, SC-07 met. Strands: S-01, S-03.

### US-02 One command takes the program off the line. Nightshift repairs and checks the line without it and reports what it did; t: done

- **Who:** The same owner, when a program that already reached the line should not ship
- **Today:** Nothing can take a program back off the line. They either ship it with everything else or untangle it by hand.
- **Afterwards:** One command takes the program off the line. Nightshift repairs and checks the line without it and reports what it did; the program's work is kept and can be accepted back later.
> "i'm actually going through an audit now on a bunch of nightshift work on foodfly to figure out if there's any speculative work we'd be shipping to main"

Criteria: SC-04 met, SC-05 met, SC-06 met, SC-07 met. Strands: S-02, S-03.

## Departures from the plan

**S-02 Revert, and coming back**

- **the plan says a composition gains an optional `reverts` entry, and that accepting a reverted program has the composer revert the revert commit. Instead the composition gains a single `revert` object (a revert is always composed alone, so there is never more than one), and a return takes out the whole settled revert composition (parent..commit: the revert commit plus any repair on top), found through a `revert` pointer on the door entry. The door also changes when the revert's push publishes, not at settle.**
  Chose: composition.revert (single), return undoes the revert composition's net change, door set on publish
  Why: Same behaviour the plan describes (one commit out, work restored as a new commit without rewriting anything), with fewer cases and correct when a repair was needed.
- **the plan hands a revert's conflict or red checks to the line repair job "the way an entry conflict is". The composer's repair machinery for entries (lineages, held entries, path reservations) is keyed on ranges and keeps composing while a repair runs. For a revert the composer instead awaits the repair inline, inside the revert's own batch, with the same repair job, budget (MAX_LINE_REPAIRS), cause text, examination and decision, and the attempts recorded on the revert request.**
  Chose: Inline repair of a revert inside its own batch; the queue waits behind it
  Why: A revert should come off before later ranges compose on top of it anyway; inline keeps the range path unchanged.

## Gate health

Audit: **healthy** at `ec4bd064`, 2026-10-09T17:29:07.301Z.

### Verification time

33m 01s across 5 verifications and 0 landings.

Retained rerun time: 0.0s across 0 flaky first run(s) and failed rerun(s), included in the totals.

| Step | Runs | Total | Reruns | Per run | Quiet start | Queue / candidate / end | Forecast per run |
|------|------|-------|--------|---------|-------------|-------------------------|------------------|
| `setup:install` | 5 | 0.0s | none | 0.0s | 0.0s | 5 / 0 / 0 | — |
| `build` | 5 | 24.1s | none | 4.8s | 0.1s | 5 / 0 / 0 | — |
| `typecheck` | 5 | 18.3s | none | 3.7s | 0.1s | 5 / 0 / 0 | — |
| `lint` | 5 | 6.2s | none | 1.2s | 0.1s | 5 / 0 / 0 | — |
| `test` | 5 | 30m 23s | none | 6m 05s | 0.1s | 5 / 0 / 0 | — |
| `synth` | 5 | 1m 48s | none | 21.7s | 0.1s | 5 / 0 / 0 | — |
| `sterility` | 5 | 0.9s | none | 0.2s | 0.1s | 5 / 0 / 0 | — |

No recommendations: run `nightshift gates <program> --record` before a run to keep what the gates resolve to, and the report prices them here.

## Strands

### S-01 The door: hold, accept, discard: succeeded

Acceptance, as planned:
- nightshift.config.json accepts a project default of hold or flow for its line, and a contract can state either for its program; absent means flow; plan check refuses hold for a project with no line, with the fix in the message
- A contract that does not hold has the plan hash it has today (the golden hash test still passes)
- When a holding program's branch is published, nothing is queued to the line; the line record's door has one entry for the program with its newest published head and since when
- nightshift line accept <program> queues the program's newest published head, starts the line's run, and from then on the program's later publications flow; it answers what it queued and what the line's run is doing
- nightshift line discard <program> --reason records who, when and why; the program leaves the waiting list, its later publications are not queued, and its branch is untouched; a discarded program can still be accepted later
- Accept and discard are refused for an execution token, for a program that is not waiting, and for a program of another project, each with a reason
- nightshift line status lists what waits at the door with its program name, branch, head and age, and what was discarded; the run report's line reach says 'waiting for a decision' for a held run; the Studio's line row shows the count waiting
- A line record and a contract written before this program parse unchanged, and the line end-to-end test passes unchanged for a program that does not hold
- Tests cover the rules in core, the publisher (flow, hold, accepted then published again, discarded then published again), the operations and their authorisation cells, the CLI commands, and a held program accepted and one discarded in the line end-to-end test
- build, typecheck, lint, test, synth and sterility are green

| Job | Status | Commit | Attempts |
|---|---|---|---|
| J1 — Foundation schemas, config inheritance, plan check and authorisation cells for the line's door (program S-01: a pro | merged | 11d6cfcc | 1 |
| J2 — The line door's pure rules (program S-01) in packages/core/src/rules/line.ts beside appendQueueEntry, using the `do | merged | e9184869 | 1 |
| J5 — CLI for the line's door (program S-01). A previous job added to contracts: LineRecord.door (entries {program, upTo, | merged | 6fc5de43 | 1 |
| J6 — Telling the owner about the line's door in the run report and the Studio (program S-01). A previous job added LineR | merged | 0a842356 | 1 |
| J3 — The publisher asks the line's door rule where it queues today (program S-01; the risky part: it decides what reache | merged | 5434b285 | 1 |
| J4 — `line.accept` and `line.discard` operations (program S-01), beside `postLineRequeue` in apps/api/src/operations/lin | merged | 8ba218f2 | 1 |
| J7 — Line end-to-end test for the door, and the strand's whole verification (program S-01). Previous jobs built: contrac | merged | 24107e37 | 1 |

- J1 — Foundation schemas, config inheritance, plan check and authorisation cells for the line's door (program S-01: a pro
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J2 — The line door's pure rules (program S-01) in packages/core/src/rules/line.ts beside appendQueueEntry, using the `do
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J5 — CLI for the line's door (program S-01). A previous job added to contracts: LineRecord.door (entries {program, upTo,
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J6 — Telling the owner about the line's door in the run report and the Studio (program S-01). A previous job added LineR
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J3 — The publisher asks the line's door rule where it queues today (program S-01; the risky part: it decides what reache
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J4 — `line.accept` and `line.discard` operations (program S-01), beside `postLineRequeue` in apps/api/src/operations/lin
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J7 — Line end-to-end test for the door, and the strand's whole verification (program S-01). Previous jobs built: contrac
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded

### S-02 Revert, and coming back: succeeded

**Departed from the plan's approach:**

- **the plan says a composition gains an optional `reverts` entry, and that accepting a reverted program has the composer revert the revert commit. Instead the composition gains a single `revert` object (a revert is always composed alone, so there is never more than one), and a return takes out the whole settled revert composition (parent..commit: the revert commit plus any repair on top), found through a `revert` pointer on the door entry. The door also changes when the revert's push publishes, not at settle.**
  Chose: composition.revert (single), return undoes the revert composition's net change, door set on publish
  Why: Same behaviour the plan describes (one commit out, work restored as a new commit without rewriting anything), with fewer cases and correct when a repair was needed.
- **the plan hands a revert's conflict or red checks to the line repair job "the way an entry conflict is". The composer's repair machinery for entries (lineages, held entries, path reservations) is keyed on ranges and keeps composing while a repair runs. For a revert the composer instead awaits the repair inline, inside the revert's own batch, with the same repair job, budget (MAX_LINE_REPAIRS), cause text, examination and decision, and the attempts recorded on the revert request.**
  Chose: Inline repair of a revert inside its own batch; the queue waits behind it
  Why: A revert should come off before later ranges compose on top of it anyway; inline keeps the range path unchanged.

Acceptance, as planned:
- nightshift line revert <program> --reason <why> is refused without a reason, for a program with nothing on the line, and for an execution token; otherwise it records the request with who, when and why, starts the line's run and returns at once saying so
- The line's run takes every merge of that program off the line, newest first, as one new commit whose subject names the program, and never rewrites or force-pushes the line or touches the program's branch
- The reverted line is checked with the line's checks before it is pushed; a conflict while taking the work out, or a failing check afterwards, starts a line repair job under the existing repair budget, and its result is checked the same way
- A revert settles as a composition that names the program reverted, the commits taken out, who asked and why, its verification, and its repair when there was one; a revert whose repairs are all spent is parked with its reason and line requeue retries it
- A reverted program is at the door (S-01): its later publications are not queued; nightshift line accept brings its work back as a new commit, then composes any newer head of its branch, checked and repaired like any entry
- The promotion pull request body does not list a reverted program as promoted and says, in its own section, what was reverted off the line, by whom and why, and whether a repair was needed
- The line run's report has a section per revert: the program, the commits taken out, the verification, and for a repair its decision, the files it changed and the other programs whose merges last touched those files
- nightshift line status shows a revert that is queued, in progress, done or parked, and lists a reverted program among those waiting at the door
- Tests cover: an independent program reverted cleanly; a program reverted that later work depends on, repaired; a program with two ranges on the line; a program whose range was itself a repaired one; revert then accept back, with and without a newer head; the body, status and report text; the authorisation cells; all against real git in the line end-to-end test
- build, typecheck, lint, test, synth and sterility are green

| Job | Status | Commit | Attempts |
|---|---|---|---|
| J1 — Foundation of the line revert (program S-02): the stored shapes, routes, authorisation cells and the plane's pure r | merged | 26ac95f5 | 1 |
| J2 — The composer takes a program off the line, and brings it back (program S-02), in packages/execution/src/line/**. A  | merged | 00955075 | 1 |
| J3 — The plane's revert operation and its wiring (program S-02), in apps/api. A previous job (J1) added the contracts (L | merged | bbb70566 | 1 |
| J4 — `nightshift line revert` and the revert in `line status` (program S-02), in apps/cli. A previous job (J1) added the | merged | db851c92 | 1 |
| J5 — Saying what a revert did: the promotion pull request body and the line run's report (program S-02). A previous job  | merged | 98d46ddf | 1 |
| J6 — The line owner runs reverts (program S-02), in apps/mcp/src/runner. Previous jobs added: in @nightshift/contracts L | merged | 62b62f58 | 1 |
| J7 — End-to-end tests of the line revert against real git (program S-02), and the strand's final gate. Previous jobs bui | merged | 4e3114ba | 1 |
| Fix B (program S-02, fix round 1): plane rules and operation for the line revert. Two examiner findings. | merged | 5ba2ae70 | 1 |
| Fix C (program S-02, fix round 1): the promotion body when only part of a reverted program was promoted. | merged | 435ebc58 | 1 |
| Fix A (program S-02, fix round 1): the composer's revert and return in packages/execution/src/line (compose.ts, git.ts)  | merged | 2fe1fe5f | 1 |
| Fix (program S-02, fix round 2), in packages/core/src/rules/line.ts and apps/api/src/operations/line.ts, with tests. Two | merged | c29761cc | 1 |

- J1 — Foundation of the line revert (program S-02): the stored shapes, routes, authorisation cells and the plane's pure r
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J2 — The composer takes a program off the line, and brings it back (program S-02), in packages/execution/src/line/**. A 
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J3 — The plane's revert operation and its wiring (program S-02), in apps/api. A previous job (J1) added the contracts (L
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J4 — `nightshift line revert` and the revert in `line status` (program S-02), in apps/cli. A previous job (J1) added the
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J5 — Saying what a revert did: the promotion pull request body and the line run's report (program S-02). A previous job 
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J6 — The line owner runs reverts (program S-02), in apps/mcp/src/runner. Previous jobs added: in @nightshift/contracts L
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J7 — End-to-end tests of the line revert against real git (program S-02), and the strand's final gate. Previous jobs bui
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Fix B (program S-02, fix round 1): plane rules and operation for the line revert. Two examiner findings.
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Fix C (program S-02, fix round 1): the promotion body when only part of a reverted program was promoted.
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Fix A (program S-02, fix round 1): the composer's revert and return in packages/execution/src/line (compose.ts, git.ts) 
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Fix (program S-02, fix round 2), in packages/core/src/rules/line.ts and apps/api/src/operations/line.ts, with tests. Two
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded

### S-03 Saying it: architecture, skills, AGENTS.md: succeeded

Acceptance, as planned:
- docs/architecture.md records the door (hold, accept, discard) as row A-72 and revert and return as row A-73, each naming what it amends in A-69 and A-70 and what was rejected
- The plan-program skill tells a planner to ask whether a program holds, how to state it in the contract, and that held work is built on only after it is accepted; the run-program and nightshift skills and AGENTS.md say how held work is accepted or discarded, how a program is reverted and brought back, and that a revert repairs and reports
- build, typecheck, lint, test, synth and sterility are green

| Job | Status | Commit | Attempts |
|---|---|---|---|
| Add rows A-72 and A-73 to the decision table in docs/architecture.md, after A-71, in the file's style (bold claim, prove | merged | ec07a892 | 1 |
| Teach the plan-program skill (skills/plan-program/SKILL.md) about the line's door. In the section that describes the pro | merged | 1fbe89de | 1 |
| Describe the line's door and revert in skills/run-program/SKILL.md (the paragraph starting 'A project's line is the bran | merged | c1012150 | 1 |

- Add rows A-72 and A-73 to the decision table in docs/architecture.md, after A-71, in the file's style (bold claim, prove
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Teach the plan-program skill (skills/plan-program/SKILL.md) about the line's door. In the section that describes the pro
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Describe the line's door and revert in skills/run-program/SKILL.md (the paragraph starting 'A project's line is the bran
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded

## Success criteria

| Criterion | State | By |
|---|---|---|
| SC-01 A program planned to hold runs to its end and publishes its program branch, and the line does not move: nothing of it is queued, composed or shown in the promotion pull request, and nightshift line status and the run's report say it is waiting for a decision, since when, and on which branch. | met | S-01 |
| SC-02 nightshift line accept sends a waiting program's work to the line, where it is composed and checked like any other and a conflict is resolved once, on the line; nightshift line discard records a no with its reason, and that work never reaches the line while its branch stays at GitHub. | met | S-01 |
| SC-03 A project that never asks for hold behaves exactly as it does today; a project can make hold its default in nightshift.config.json, and a plan can say otherwise for one program. | met | S-01 |
| SC-04 nightshift line revert with a reason returns at once, and the line's run takes every part of that program off the line in one new commit, checks the result with the line's checks and pushes it; when taking it out conflicts with later work or the checks fail without it, a line repair job fixes the line and the revert still completes. | met | S-02 |
| SC-05 The line run's report, nightshift line status and the promotion pull request say what a revert did: which program was taken off, by whom and why, and, when a repair was needed, what it changed and which other programs' work it touched; the promotion pull request no longer lists the program as promoted. | met | S-02 |
| SC-06 A reverted program waits at the door like a held one: its later published work does not reach the line, and nightshift line accept brings it back together with any newer work on its branch. | met | S-02 |
| SC-07 The architecture record, the skills and AGENTS.md say how a program holds, how it is accepted or discarded, how a program is reverted off the line and brought back, and that a revert repairs and reports. | met | S-03 |

## Parked

Nothing was parked.

## Deferred

Nothing was deferred.

## Human prerequisites still pending

None.

## Decision graph

Every decision the run recorded: what was weighed, what it produced, and whether you
reversed it. To reverse one: `nightshift decision reverse <program> <decisionId> --choice … --reason …`.

- **Plan:** D-01: A program is reverted off the line and taking it out conflicts with later work, or the line's checks fail without it. What does Nightshift do? (`dec_01M8W27X1KGQZM5EFJPGYQ1T0T`)
  Chose: Repair on the line: a line repair job fixes the line so the revert completes, and the report says what it changed. The owner, 2026-12-02: a revert takes a while to find out what downstream work it affects, and refusing the whole revert twenty minutes after the command is the wrong experience; repair it automatically, then report what happened.
  Weighed: Refuse and report: the revert is not pushed, and Nightshift names the checks that failed and the later programs involved
  Reversible.
  Produced: nothing that landed.
- **Plan:** D-02: A reverted program's work is kept on its branch. How is it brought back to the line? (`dec_01M8W27X4WYGTQKCXGFG15454V`)
  Chose: The same as a held program: it waits at the door and nightshift line accept brings it back. One concept, work waiting at the door, and one list to read. The owner's choice, 2026-12-02.
  Weighed: A separate nightshift line restore command with its own state
  Reversible.
  Produced: nothing that landed.
- **Plan:** D-03: Is hold chosen per program when it is planned, with a project default, and is the default for a project that says nothing hold or flow? (`dec_01M8W27X74KP9H71T05FHA2E2V`)
  Chose: Per program at plan time, a project default in the config, and flow when nothing is said. It has to be known before a run starts, because work reaches the line in parts while the run is going; flow as the default leaves every existing project unchanged. Agreed with the owner on 2026-12-01 and ratified with the direction on 2026-12-02.
  Weighed: Hold when nothing is said
  Reversible.
  Produced: nothing that landed.
- **Strand S-03:** STRAND PLAN: round 1 — 3 jobs, 3 starting at once (`dec_01M8W2GYS4RW68Q13HBMDQ3STZ`)
  Chose: J1: Add rows A-72 and A-73 to the decision table in docs/architecture.md, after A-71, in the file's style (bold claim, provenance in parentheses naming the owner and date and what it amends, body, then a rationale column with **Rejected:** alternatives). A-72, the door: hold, accept, discard (amends A-69: work no longer always reaches the line as it lands; amends A-70: the promotion pull request describes only accepted work). A program can hold at the line's door: it builds, verifies and publishes its branch as usual, and its work reaches the line only when the owner runs `nightshift line accept`, or never when they run `nightshift line discard` (its branch is kept). Hold or flow is chosen per program at plan time as `lineEntry` in the contract, with a project default `line.entry` in nightshift.config.json, and `flow` when nothing is said, so existing projects are unchanged (D-03, owner 2026-12-01, ratified 2026-12-02). The line holds only accepted work; a program that wants to build on held work does so only once it is accepted. `nightshift line status` lists what waits at the door. Rejected: choosing hold when the run starts or at publish time (work reaches the line in parts while the run goes, so it must be known before); hold as the default (would change every existing project); leaving it to the command help (a planner decides before any command runs). A-73, revert and return (amends A-69: the line can lose a program's work as well as gain it; amends A-70: the promotion pull request body says what was reverted). `nightshift line revert` asks the line's run to take a program's work out of the line on the line's machine; when taking it out conflicts with later work or the line's checks fail without it, a line repair job repairs the line so the revert completes, the line is checked and pushed, and the line run's report says what the repair changed (D-01, owner 2026-12-02). The reverted program's work is kept on its branch and waits at the door like a held program; `nightshift line accept` brings it back (D-02, owner 2026-12-02). Rejected: refusing the revert when it conflicts or breaks checks (found out twenty minutes after the command, the wrong experience); a separate restore command or list for reverted work (one concept, work waiting at the door, one list).
  depends on: nothing (starts at once)
  touches: docs/architecture.md
  - docs/architecture.md has a row A-72 and a row A-73 immediately after A-71, each a single markdown table row matching the existing columns
  - A-72 names `line.entry`, `lineEntry`, flow as default, `nightshift line accept` and `nightshift line discard`, says what it amends in A-69 and in A-70, and has at least one **Rejected:** alternative
  - A-73 names `nightshift line revert`, the line repair job and the report of what it changed, the return through the door with `nightshift line accept`, says what it amends in A-69 and A-70, and has at least one **Rejected:** alternative
  - A-69 and A-70 rows carry an '(amended by A-72 ...)' / '(amended by A-73 ...)' note in the way A-66 notes its amendments
  - npm run lint passes

J2: Teach the plan-program skill (skills/plan-program/SKILL.md) about the door. In the section that describes the project's line (around 'If the project names a line', section 4), add: ask the human whether the program holds at the line's door or flows onto it; state it in the contract as `lineEntry: "hold"` or `"flow"` (inherited from `line.entry` in nightshift.config.json when unstated, and `flow` when neither says); a held program builds, verifies and publishes its branch as usual but its work reaches the line only after the owner runs `nightshift line accept` (or never, with `nightshift line discard`); so a program that wants to build on a held program's work can plan to do so only once that work has been accepted, and must not assume it is on the line. Also mention briefly that a program already on the line can be reverted with `nightshift line revert` and comes back through the door. If skills/plan-program/templates/contract.json or the skill's contract field list enumerates line-related fields, add `lineEntry` there only if the contract schema S-01 adds accepts it; otherwise leave templates alone so test/src/skills/plan-program.test.ts stays green.
  depends on: nothing (starts at once)
  touches: skills/plan-program/**
  - skills/plan-program/SKILL.md tells the planner to ask whether the program holds or flows, names `lineEntry` in the contract and `line.entry` in the config with flow as the default
  - It says held work is built on only after it is accepted with `nightshift line accept`, and that `nightshift line discard` keeps it off the line
  - npm run test -- test/src/skills passes and npm run lint passes

J3: Describe the door and revert in skills/run-program/SKILL.md (the line paragraph and the `nightshift line status` paragraph), skills/nightshift/SKILL.md (the 'A project may name a line' bullet) and AGENTS.md (the 'A project's line' bullet near line 690). Say: a program whose contract says `lineEntry: "hold"` (or whose project's `line.entry` is hold) publishes its branch as usual but waits at the line's door instead of being queued; `nightshift line accept` queues it onto the line, `nightshift line discard` leaves it off for good (its branch is kept); `nightshift line revert` asks the line's run to take a program's work back out; where that conflicts with later work or the line's checks fail without it, a line repair job repairs the line so the revert completes, and the line run's report says what it changed; the reverted program then waits at the door like a held one and `nightshift line accept` brings it back; `nightshift line status` lists what waits at the door; the line holds only accepted work. When relaying a run's report, an orchestrator relays that held work is waiting at the door rather than on the line. Reference A-72/A-73 in AGENTS.md as the file references A-69/A-70. Keep each file's voice and wrapping.
  depends on: nothing (starts at once)
  touches: skills/run-program/SKILL.md, skills/nightshift/SKILL.md, AGENTS.md
  - skills/run-program/SKILL.md, skills/nightshift/SKILL.md and AGENTS.md each name `nightshift line accept`, `nightshift line discard` and `nightshift line revert` and say what each does
  - Each says a revert repairs the line when needed and reports what the repair changed, and that a reverted program comes back through the door with accept
  - npm run lint passes. Pure documentation strand; three jobs on disjoint files so all run at once. Architecture rows, the planning skill (the only file with a test reading its directory), and the three run-time descriptions of the line. Names fixed by the plan (line.entry, lineEntry, nightshift line accept|discard|revert) are spelled out in each objective so the jobs don't depend on S-01/S-02's code landing first.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-03:** STRAND PLAN REVIEW: round 1 of 2 — revise (`dec_01M8W2KCDSH36TPBMMPDE9NCXD`)
  Chose: The three jobs divide the documentation into genuinely disjoint files and can run concurrently without waiting for S-01 or S-02. They cover the requested behavior, but their acceptance checks do not cover the strand's explicit full-verification criterion.
- [MATERIAL] Acceptance criterion 3 is unassigned: J1/J3 require only lint, and J2 requires only the skills tests and lint. None requires build, typecheck, the full test suite, synth or sterility, although package.json configures all of them and provides npm run verify to run the complete set. Assign the complete verification of the assembled strand explicitly; the current job acceptances can all pass without establishing this strand criterion. (J1, J2, J3)
- [minor] The prescribed wording says a program holds when its contract says hold 'or' its project's line.entry is hold. That leaves the explicit lineEntry: "flow" override of a hold project default described incorrectly. State that the project setting applies only when the contract field is absent, consistent with D-03 and J2. (J3). An independent examiner reviewed decision dec_01M8W2GYS4RW68Q13HBMDQ3STZ against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-03:** Plan review round 1 asked that full verification (build, typecheck, test, synth, sterility) be assigned to a job. (`dec_01M8W2KJS1SBWSA5EDQ25JY0MK`)
  Chose: Keep the plan: criterion 3 is met by the landing gates Nightshift runs once on the whole strand. Each job additionally runs npm run test (the full suite, cheap and offline) besides lint. The minor finding is taken: J3's objective says the project's line.entry applies only when the contract states no lineEntry.. The changes are prose; the only code that reads them is test/src/skills and lint/format. The landing gates are the authoritative check of criterion 3.
  Weighed: Make every docs job run npm run verify, rejected because Three markdown-only jobs would each run the full suite and synth for changes no TypeScript reads except the plan-program test; the strand's landing runs every gate on the assembled strand anyway, which is the criterion.
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN: round 1 — 7 jobs, 1 starting at once (`dec_01M8W2M449YZ2PDWHMXJWYQTE6`)
  Chose: J1: Foundation schemas, config inheritance, plan check and authorisation cells for the line's door (S-01). In packages/contracts: (a) `LineEntrySchema = z.enum(["flow","hold"])` in line-config.ts; `LineConfigSchema` gains optional `entry: LineEntrySchema` (absent = flow). (b) ProgramContract gains a top-level optional `lineEntry: LineEntrySchema` (no zod default). (c) `inheritFromConfig` sets `lineEntry` from `config.line.entry` when the contract does not state `lineEntry`, and drops `entry` from the `line` object it copies into the contract, so the contract's `line` never carries the choice (the project default reaches the program only via `lineEntry`). (d) In line.ts: `LineDoorEntrySchema = strictObject({ program: ProgramId, upTo: CommitSha, since: IsoTimestamp, why: enum["held","reverted"], decision: strictObject({ kind: enum["accepted","discarded"], by: string.min(1), at: IsoTimestamp, reason: string.min(1).max(MAX_LINE_WORDS_CHARS).optional() }).optional() })` with a refine that a discarded decision has a reason; LineRecord gains optional `door: z.array(LineDoorEntrySchema)` (one entry per program; doc comment says why it is not in `queue`/`held`). (e) `LineAcceptBodySchema {program}`, `LineAcceptResponseSchema {program, queued: {program, upTo}, run: string}`, `LineDiscardBodySchema {program, reason (min1, max MAX_LINE_WORDS_CHARS)}`, `LineDiscardResponseSchema {program, upTo, discarded: {by, at, reason}}`, exported from the index. (f) packages/persistence/src/http/routes.ts: `lineAccept` and `lineDiscard` beside `lineRequeue` (`/accept`, `/discard`). (g) packages/core/src/rules/authorize.ts: operations `line.accept` and `line.discard` with a cell in every table, exactly as `line.requeue` (forbidden for every execution principal, the line engine included; a user within their org), and the authorize*.test.ts files updated to cover the new cells. (h) packages/core/src/rules/plan.ts `checkPlan`: a new refusal kind `hold_without_line` when `lineEntry === "hold"` and the contract has no `line`, with the fix in the message (add `line` to nightshift.config.json or remove `lineEntry`); and a refusal when a contract's `line` states `entry` (say `lineEntry` instead). `approvedContent` needs no change since undefined keys are dropped by `canonical`; confirm so.
  depends on: nothing (starts at once)
  touches: packages/contracts/src/v1/line-config.ts, packages/contracts/src/v1/line.ts, packages/contracts/src/v1/config.ts, packages/contracts/src/v1/program-contract.ts, packages/contracts/src/v1/*.test.ts, packages/contracts/src/index.ts, packages/persistence/src/http/routes.ts, packages/core/src/rules/authorize.ts, packages/core/src/rules/authorize*.test.ts, packages/core/src/rules/plan.ts, packages/core/src/rules/plan*.test.ts, test/src/planning/**
  - A nightshift.config.json with line.entry 'hold' or 'flow' parses; an unknown value is refused
  - A contract with lineEntry 'hold' or 'flow' parses; inheritFromConfig fills lineEntry from config.line.entry when unstated and the stated one wins; the contract's inherited line carries no entry
  - A LineRecord written before this change (no door) parses unchanged, and one with a door entry round-trips; a discarded decision without a reason is refused
  - checkPlan refuses lineEntry hold with no line (kind hold_without_line, message names the fix) and passes hold with a line and flow/absent without one; tests in packages/core/src/rules/plan*.test.ts or test/src/planning
  - test/src/planning/hash-compat.test.ts passes unchanged (golden hash of a contract without lineEntry unchanged); a test shows a contract with lineEntry hashes differently from one without
  - line.accept and line.discard exist in every authorisation table, forbidden for execution principals including the line engine, allowed for a user in their org; authorize tests cover them
  - routes.lineAccept / routes.lineDiscard exist; npm run typecheck, lint and the touched tests pass

J2: The door's pure rules in packages/core/src/rules/line.ts beside appendQueueEntry, with tests in line.test.ts and a property test. Functions: `programHolds(contract)` (line present and lineEntry === 'hold'); `doorEntryOf(record, program)`; `waitingAtDoor(record)` (entries with no decision) and `discardedAtDoor(record)`; `putAtDoor(record, {program, upTo}, why, at)` (adds or replaces the program's entry with a fresh undecided one; `since` kept when an undecided entry is only refreshed; for S-02's revert, `why: 'reverted'` replaces any earlier decision); `enterLine(record, {program, upTo}, holds, at)` – the publisher's one decision: if the program has an accepted door entry, queue via appendQueueEntry and refresh the entry's upTo; if it has an undecided or discarded entry, refresh upTo only and queue nothing (a discarded entry stays discarded); if none and holds, put it at the door with why 'held'; otherwise appendQueueEntry exactly as today; `acceptAtDoor(record, program, by, at)` – LineChange: refuses a new reason `not_at_door` when the program has no entry or is already accepted; otherwise queues the entry's upTo via appendQueueEntry and records decision {kind:'accepted', by, at}; a discarded entry may be accepted; `discardAtDoor(record, program, by, reason, at)` – refuses `not_at_door` unless the entry is undecided; records {kind:'discarded', by, at, reason}; touches nothing else. Every function bumps nothing the store bumps itself (follow the existing rules' conventions on version/updatedAt).
  depends on: J1
  touches: packages/core/src/rules/line.ts, packages/core/src/rules/line.test.ts, packages/core/src/rules/line*.property.test.ts, packages/core/src/index.ts
  - Unit tests for each function, including: flow with no entry queues as today; hold with no entry adds a door entry and leaves queue unchanged; refresh keeps since and moves upTo; accepted then entered again queues the new head; discarded then entered again queues nothing and stays discarded; accept of discarded allowed; accept/discard of absent or wrong-state entry refused with not_at_door
  - A fast-check property: over any sequence of enterLine(holds=true) and discardAtDoor calls for a program never accepted, no queue entry (nor batch entry) of that program exists
  - A record without door behaves exactly as before for flowing programs (existing line.test.ts passes unchanged)
  - npm run typecheck and the core tests pass

J3: The publisher asks the door rule where it queues today (apps/api/src/runner/publisher.ts `settleLineObligation`): replace the direct appendQueueEntry with `enterLine(record, {program, upTo}, programHolds(program), at)`. A held, undecided or discarded program is refreshed at the door and not queued, and the line run is NOT started for it (nothing was queued); the dispatch still records `lineQueuedUpTo` so the reconciler does not retry. A held program's first publication creates the line record (with promotion seeding) if absent, as a flowing program's does today. An accepted program is queued and the line run started as today. Tests in apps/api/src/runner/publisher-line.test.ts against its existing fake remote.
  depends on: J2
  touches: apps/api/src/runner/publisher.ts, apps/api/src/runner/publisher-line.test.ts
  - Tests: flowing program queues and starts the line run as before (existing tests unchanged and passing)
  - Holding program's publication: nothing queued, the door has one entry with the newest head and since, lineQueuedUpTo recorded, no line run started; record created when absent
  - Holding program published again: entry's upTo moves, since unchanged, still nothing queued
  - Accepted then published again: the new head is queued and the line run started
  - Discarded then published again: nothing queued, entry stays discarded, upTo refreshed
  - npm run typecheck and apps/api tests pass

J4: `line.accept` and `line.discard` operations beside `postLineRequeue` in apps/api/src/operations/line.ts, routed in apps/api/src/handler.ts at `${LINE}/accept` and `${LINE}/discard`. Both refuse a non-user principal with 403 execution_forbidden_operation (as requeue does). Both check the program belongs to the target project (programContracts.get(projectId, program)); unknown → 404 with a reason. Accept applies `acceptAtDoor` through applyLineChange (not_at_door → 409 with a reason saying the program is not waiting at the door), then starts the line run as requeue does (naming = the program) and answers LineAcceptResponse {program, queued, run}. Discard applies `discardAtDoor` with the user's id and the body's reason and answers LineDiscardResponse; it never touches the program's branch or queue. Tests in apps/api/src/handler-line.test.ts.
  depends on: J2
  touches: apps/api/src/operations/line.ts, apps/api/src/handler.ts, apps/api/src/handler-line.test.ts
  - Accept of a waiting program queues its door head, marks it accepted by the user, starts the line run, and answers queued and run
  - Discard records by, at and reason; queue and program branch untouched; a later accept of the discarded program succeeds
  - Both refused for an execution token (403), for a program not at the door or already decided as per the rules (409 with reason), and for a program of another project (404 with reason)
  - npm run typecheck and apps/api tests pass

J5: CLI: `nightshift line accept <program>` and `nightshift line discard <program> --reason <text>` in apps/cli/src/commands/line.ts and apps/cli/src/cli.ts (usage text included), taking the program's name or id via the existing `resolveProgram` as `line requeue` does, posting to routes.lineAccept / routes.lineDiscard and printing the answer (what was queued and what the line's run is doing; for discard who/when/why). `--reason` required for discard. `nightshift line status` gains a door section: each waiting program with its name, program branch (repository.programBranch of its contract), short head and age since `since`, and why (held/reverted); and a list of discarded programs with who, when and reason. Nothing printed when the door is empty/absent.
  depends on: J1
  touches: apps/cli/src/commands/line.ts, apps/cli/src/cli.ts, apps/cli/src/commands/line.test.ts, test/src/cli/**
  - apps/cli/src/commands/line.test.ts covers accept and discard (name and id resolution, unknown program, missing --reason usage error, printed answers) and status with waiting, discarded and empty door
  - Existing line status/requeue tests pass unchanged
  - npm run typecheck, lint and the CLI tests pass

J6: Telling the owner in the report and the Studio. packages/core/src/report/report.ts: `LineReachState` gains `{ kind: 'waiting'; branch: string; since: string; why }` for a published head whose program has an undecided door entry with that upTo (and `discarded` likewise if simple), rendered as 'waiting for a decision' naming the program branch (what a sandbox deploy would be built from) in renderLineReach. apps/studio/src/components/line-row.tsx: the line row shows the count of programs waiting at the door (undecided entries) when non-zero, e.g. '2 waiting for a decision'. Add the waiting case to the Studio preview scenarios if line records appear there.
  depends on: J1
  touches: packages/core/src/report/report.ts, packages/core/src/report/plan-line-reach.test.ts, apps/studio/src/components/line-row.tsx, apps/studio/src/pages/project.test.tsx, apps/studio/src/components/line-row.test.tsx, apps/studio/src/preview/scenarios.ts
  - packages/core/src/report/plan-line-reach.test.ts covers a held run's head reported as waiting with the program branch, and the rendered text contains 'waiting for a decision'; existing cases unchanged
  - A Studio test (project.test.tsx or a new line-row test) shows the waiting count for a line record with two undecided entries and none for an empty door
  - npm run typecheck, lint and the touched tests pass

J7: Line end-to-end test (test/src/line/line-e2e.test.ts): add cases where a program holds (lineEntry 'hold'): its publication reaches the door and not the queue; one held program is accepted through the line.accept operation and its head is then composed and pushed onto the line, and a later publication of it flows; another is discarded and its later publication is not queued and its branch is untouched. Existing flowing cases must pass unchanged.
  depends on: J3, J4
  touches: test/src/line/line-e2e.test.ts
  - New e2e cases for a held program accepted and a held program discarded pass
  - Existing line e2e cases pass without modification of their assertions
  - npm run test for test/src/line passes. J1 is the foundation every other job builds on (schemas, config inheritance, plan check, route names and authorisation cells, all small and type-coupled). J2 the pure door rules, which the publisher (J3) and the operations (J4) both call, so they wait for it; J5 (CLI) and J6 (report/Studio) need only J1's schemas and run alongside J2. J3 and J4 touch different apps/api files and run in parallel. J7 is the end-to-end test, needing the publisher and the operations. Design choices within the plan's approach: the contract's inherited `line` drops `entry` so the program's choice lives only in `lineEntry` (avoiding the rejected 'choice inside line'); a discarded entry stays at the door (marked discarded) so later publications refresh its head and a later accept queues the newest one; accept/discard each refuse a wrong state as `not_at_door`. S-02 will reuse putAtDoor(why: 'reverted'); expect conflicts with S-02 in contracts/line.ts, rules/line.ts, operations/line.ts, handler.ts and the CLI.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN REVIEW: round 1 of 2 — revise (`dec_01M8W2NX37TWATYP74G4CWEVQB`)
  Chose: The schema/rules split and most dependencies support useful parallel work, and the planned tests cover the principal door transitions. However, the first held publication can leave Studio with no line row at all, and no job owns the complete verification required by acceptance criterion 10.
- [MATERIAL] The Studio count is missing for a project's first held publication. ProjectPage (apps/studio/src/pages/project.tsx) renders LineRow only for contracts with kind === 'line'; that contract is created by ensureLineProgram inside startLineRun (apps/api/src/runner/line-run.ts). J3 explicitly skips startLineRun for held publications and creates only the line record, while J6 changes only the existing row's display. Thus a project whose first programs hold has a door but no row showing its waiting count, violating criterion 7. Cover this path in a project-page test with no pre-existing line program, and assign the necessary discovery/rendering or line-program creation work without starting a held line run. (J3, J6)
- [MATERIAL] No job acceptance owns criterion 10's full merged verification. The jobs require selected tests, typecheck and some lint, but none requires build, the full test suite, synth or sterility; J7 also need not wait for J5/J6, so its successful line e2e run cannot verify the completed strand. Assign an explicit final verification responsibility after all seven jobs are integrated, using the configured npm run verify (or its six constituent checks) and fixing resulting failures. (J7)
- [minor] J2 places its fast-check property test under packages/core/src/rules/line*.property.test.ts, contrary to the repository instruction that property generators and suites needing fast-check live in @nightshift/test. Put the property suite under test/src and include that suite in J2's verification; ordinary rule unit tests can remain beside core code. (J2). An independent examiner reviewed decision dec_01M8W2M449YZ2PDWHMXJWYQTE6 against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN: round 2 — 7 jobs, 1 starting at once (`dec_01M8W2Q6B6MB05NCQQQNT0V4RA`)
  Chose: J1: Foundation schemas, config inheritance, plan check and authorisation cells for the line's door (S-01). In packages/contracts: (a) `LineEntrySchema = z.enum(["flow","hold"])` in line-config.ts; `LineConfigSchema` gains optional `entry: LineEntrySchema` (absent = flow). (b) ProgramContract gains a top-level optional `lineEntry: LineEntrySchema` (no zod default). (c) `inheritFromConfig` sets `lineEntry` from `config.line.entry` when the contract does not state `lineEntry`, and drops `entry` from the `line` object it copies into the contract, so the contract's `line` never carries the choice (the project default reaches the program only via `lineEntry`). (d) In line.ts: `LineDoorEntrySchema = strictObject({ program: ProgramId, upTo: CommitSha, since: IsoTimestamp, why: enum["held","reverted"], decision: strictObject({ kind: enum["accepted","discarded"], by: string.min(1), at: IsoTimestamp, reason: string.min(1).max(MAX_LINE_WORDS_CHARS).optional() }).optional() })` with a refine that a discarded decision has a reason; LineRecord gains optional `door: z.array(LineDoorEntrySchema)` (one entry per program; doc comment says why it is not in `queue`/`held`). (e) `LineAcceptBodySchema {program}`, `LineAcceptResponseSchema {program, queued: {program, upTo}, run: string}`, `LineDiscardBodySchema {program, reason (min1, max MAX_LINE_WORDS_CHARS)}`, `LineDiscardResponseSchema {program, upTo, discarded: {by, at, reason}}`, exported from the index. (f) packages/persistence/src/http/routes.ts: `lineAccept` and `lineDiscard` beside `lineRequeue` (`/accept`, `/discard`). (g) packages/core/src/rules/authorize.ts: operations `line.accept` and `line.discard` with a cell in every table, exactly as `line.requeue` (forbidden for every execution principal, the line engine included; a user within their org), and the authorize*.test.ts files updated to cover the new cells. (h) packages/core/src/rules/plan.ts `checkPlan`: a new refusal kind `hold_without_line` when `lineEntry === "hold"` and the contract has no `line`, with the fix in the message (add `line` to nightshift.config.json or remove `lineEntry`); and a refusal when a contract's `line` states `entry` (say `lineEntry` instead). `approvedContent` needs no change since undefined keys are dropped by `canonical`; confirm so.
  depends on: nothing (starts at once)
  touches: packages/contracts/src/v1/line-config.ts, packages/contracts/src/v1/line.ts, packages/contracts/src/v1/config.ts, packages/contracts/src/v1/program-contract.ts, packages/contracts/src/v1/*.test.ts, packages/contracts/src/index.ts, packages/persistence/src/http/routes.ts, packages/core/src/rules/authorize.ts, packages/core/src/rules/authorize*.test.ts, packages/core/src/rules/plan.ts, packages/core/src/rules/plan*.test.ts, test/src/planning/**
  - A nightshift.config.json with line.entry 'hold' or 'flow' parses; an unknown value is refused
  - A contract with lineEntry 'hold' or 'flow' parses; inheritFromConfig fills lineEntry from config.line.entry when unstated and the stated one wins; the contract's inherited line carries no entry
  - A LineRecord written before this change (no door) parses unchanged, and one with a door entry round-trips; a discarded decision without a reason is refused
  - checkPlan refuses lineEntry hold with no line (kind hold_without_line, message names the fix) and passes hold with a line and flow/absent without one; tests in packages/core/src/rules/plan*.test.ts or test/src/planning
  - test/src/planning/hash-compat.test.ts passes unchanged (golden hash of a contract without lineEntry unchanged); a test shows a contract with lineEntry hashes differently from one without
  - line.accept and line.discard exist in every authorisation table, forbidden for execution principals including the line engine, allowed for a user in their org; authorize tests cover them
  - routes.lineAccept / routes.lineDiscard exist; npm run typecheck, lint and the touched tests pass

J2: The door's pure rules in packages/core/src/rules/line.ts beside appendQueueEntry, with unit tests in line.test.ts and a fast-check property suite under test/src/properties/ (fast-check suites live in @nightshift/test). Functions: `programHolds(contract)` (line present and lineEntry === 'hold'); `doorEntryOf(record, program)`; `waitingAtDoor(record)` (entries with no decision) and `discardedAtDoor(record)`; `putAtDoor(record, {program, upTo}, why, at)` (adds or replaces the program's entry with a fresh undecided one; `since` kept when an undecided entry is only refreshed; for S-02's revert, `why: 'reverted'` replaces any earlier decision); `enterLine(record, {program, upTo}, holds, at)` – the publisher's one decision: if the program has an accepted door entry, queue via appendQueueEntry and refresh the entry's upTo; if it has an undecided or discarded entry, refresh upTo only and queue nothing (a discarded entry stays discarded); if none and holds, put it at the door with why 'held'; otherwise appendQueueEntry exactly as today; `acceptAtDoor(record, program, by, at)` – LineChange: refuses a new reason `not_at_door` when the program has no entry or is already accepted; otherwise queues the entry's upTo via appendQueueEntry and records decision {kind:'accepted', by, at}; a discarded entry may be accepted; `discardAtDoor(record, program, by, reason, at)` – refuses `not_at_door` unless the entry is undecided; records {kind:'discarded', by, at, reason}; touches nothing else. Follow the existing rules' conventions on version/updatedAt.
  depends on: J1
  touches: packages/core/src/rules/line.ts, packages/core/src/rules/line.test.ts, packages/core/src/index.ts, test/src/properties/line-door.property.test.ts
  - Unit tests for each function, including: flow with no entry queues as today; hold with no entry adds a door entry and leaves queue unchanged; refresh keeps since and moves upTo; accepted then entered again queues the new head; discarded then entered again queues nothing and stays discarded; accept of discarded allowed; accept/discard of absent or wrong-state entry refused with not_at_door
  - A fast-check property in test/src/properties/ (e.g. line-door.property.test.ts): over any sequence of enterLine(holds=true) and discardAtDoor calls for a program never accepted, no queue entry (nor batch entry) of that program exists; it passes
  - A record without door behaves exactly as before for flowing programs (existing line.test.ts passes unchanged)
  - npm run typecheck and the core tests and the new property suite pass

J3: The publisher asks the door rule where it queues today (apps/api/src/runner/publisher.ts `settleLineObligation`): replace the direct appendQueueEntry with `enterLine(record, {program, upTo}, programHolds(program), at)`. A held, undecided or discarded program is refreshed at the door and not queued, and the line run is NOT started for it (nothing was queued); the dispatch still records `lineQueuedUpTo` so the reconciler does not retry. A held program's first publication creates the line record (with promotion seeding) if absent, as a flowing program's does today, and also makes sure the project's line program contract exists (the idempotent `ensureLineProgram` that `startLineRun` uses, see apps/api/src/runner/line-run.ts) without starting a line run, so the Studio's line row (rendered only for a kind 'line' contract) appears for a project whose first program holds. An accepted program is queued and the line run started as today. Tests in apps/api/src/runner/publisher-line.test.ts against its existing fake remote.
  depends on: J2
  touches: apps/api/src/runner/publisher.ts, apps/api/src/runner/publisher-line.test.ts
  - Tests: flowing program queues and starts the line run as before (existing tests unchanged and passing)
  - Holding program's publication: nothing queued, the door has one entry with the newest head and since, lineQueuedUpTo recorded, no line run started; record created when absent; the line program contract exists afterwards even when none did before
  - Holding program published again: entry's upTo moves, since unchanged, still nothing queued
  - Accepted then published again: the new head is queued and the line run started
  - Discarded then published again: nothing queued, entry stays discarded, upTo refreshed
  - npm run typecheck and apps/api tests pass

J4: `line.accept` and `line.discard` operations beside `postLineRequeue` in apps/api/src/operations/line.ts, routed in apps/api/src/handler.ts at `${LINE}/accept` and `${LINE}/discard`. Both refuse a non-user principal with 403 execution_forbidden_operation (as requeue does). Both check the program belongs to the target project (programContracts.get(projectId, program)); unknown → 404 with a reason. Accept applies `acceptAtDoor` through applyLineChange (not_at_door → 409 with a reason saying the program is not waiting at the door), then starts the line run as requeue does (naming = the program) and answers LineAcceptResponse {program, queued, run}. Discard applies `discardAtDoor` with the user's id and the body's reason and answers LineDiscardResponse; it never touches the program's branch or queue. Tests in apps/api/src/handler-line.test.ts.
  depends on: J2
  touches: apps/api/src/operations/line.ts, apps/api/src/handler.ts, apps/api/src/handler-line.test.ts
  - Accept of a waiting program queues its door head, marks it accepted by the user, starts the line run, and answers queued and run
  - Discard records by, at and reason; queue and program branch untouched; a later accept of the discarded program succeeds
  - Both refused for an execution token (403), for a program not at the door or already decided as per the rules (409 with reason), and for a program of another project (404 with reason)
  - npm run typecheck and apps/api tests pass

J5: CLI: `nightshift line accept <program>` and `nightshift line discard <program> --reason <text>` in apps/cli/src/commands/line.ts and apps/cli/src/cli.ts (usage text included), taking the program's name or id via the existing `resolveProgram` as `line requeue` does, posting to routes.lineAccept / routes.lineDiscard and printing the answer (what was queued and what the line's run is doing; for discard who/when/why). `--reason` required for discard. `nightshift line status` gains a door section: each waiting program with its name, program branch (repository.programBranch of its contract), short head and age since `since`, and why (held/reverted); and a list of discarded programs with who, when and reason. Nothing printed when the door is empty/absent.
  depends on: J1
  touches: apps/cli/src/commands/line.ts, apps/cli/src/cli.ts, apps/cli/src/commands/line.test.ts, test/src/cli/**
  - apps/cli/src/commands/line.test.ts covers accept and discard (name and id resolution, unknown program, missing --reason usage error, printed answers) and status with waiting, discarded and empty door
  - Existing line status/requeue tests pass unchanged
  - npm run typecheck, lint and the CLI tests pass

J6: Telling the owner in the report and the Studio. packages/core/src/report/report.ts: `LineReachState` gains `{ kind: 'waiting'; branch: string; since: string; why }` for a published head whose program has an undecided door entry with that upTo (and `discarded` likewise if simple), rendered as 'waiting for a decision' naming the program branch (what a sandbox deploy would be built from) in renderLineReach. apps/studio/src/components/line-row.tsx: the line row shows the count of programs waiting at the door (undecided entries) when non-zero, e.g. '2 waiting for a decision'. Add the waiting case to the Studio preview scenarios if line records appear there.
  depends on: J1
  touches: packages/core/src/report/report.ts, packages/core/src/report/plan-line-reach.test.ts, apps/studio/src/components/line-row.tsx, apps/studio/src/pages/project.test.tsx, apps/studio/src/components/line-row.test.tsx, apps/studio/src/preview/scenarios.ts
  - packages/core/src/report/plan-line-reach.test.ts covers a held run's head reported as waiting with the program branch, and the rendered text contains 'waiting for a decision'; existing cases unchanged
  - A Studio test (project.test.tsx or a new line-row test) shows the waiting count for a line record with two undecided entries and none for an empty door
  - npm run typecheck, lint and the touched tests pass

J7: Line end-to-end test and the strand's whole verification. In test/src/line/line-e2e.test.ts add cases where a program holds (lineEntry 'hold'): its publication reaches the door and not the queue; one held program is accepted through the line.accept operation and its head is then composed and pushed onto the line, and a later publication of it flows; another is discarded and its later publication is not queued and its branch is untouched. Existing flowing cases must pass unchanged. Then, with every other job merged, run `npm run verify` (build, typecheck, lint, test, synth, check:sterility) and fix whatever fails from this strand's changes.
  depends on: J3, J4, J5, J6
  touches: test/src/line/line-e2e.test.ts, any file a verify failure from this strand requires
  - New e2e cases for a held program accepted and a held program discarded pass
  - Existing line e2e cases pass without modification of their assertions
  - npm run verify passes in full on the merged strand (build, typecheck, lint, test, synth, sterility). Revised after review: J3 now ensures the line program contract exists on a held first publication (without starting a line run), so the Studio row appears; J2's property suite moves to test/src/properties; J7 waits for every job and runs the full npm run verify. Otherwise as before: J1 foundation; J2 rules; J3 publisher and J4 operations in parallel after J2; J5 CLI and J6 report/Studio in parallel after J1; J7 e2e and verification last. Expect conflicts with S-02 in contracts/line.ts, rules/line.ts, operations/line.ts, handler.ts and the CLI.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN REVIEW: round 2 of 2 — revise (`dec_01M8W2RX2V8ZF3BEZ7205FG8BY`)
  Chose: The revised split covers the main hold/accept/discard behavior and has a sensible parallel schedule and final verification gate. One data dependency remains unassigned: the status command does not currently receive branch metadata for programs that exist only at the door.
- [MATERIAL] Assign the door program metadata needed by J5's status output. In apps/api/src/operations/line.ts, getLine builds LineView.programs using fedProgramsOf(record), which includes only queue and batch entries. A held first publication has neither, so the existing status response contains no program branch for it; apps/cli/src/commands/line.ts currently renders the view without fetching those contracts. J5's fake LineView fixtures can supply branches and pass while the real command misses acceptance 7. Either make J4 extend the GET view to include door programs and test that response, or explicitly have J5 fetch the missing contracts. Leaving the API change to J5 would also collide with J4's concurrent edits to operations/line.ts and handler-line.test.ts. (J4, J5). An independent examiner reviewed decision dec_01M8W2Q6B6MB05NCQQQNT0V4RA against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** Round-2 plan review asked that door programs' metadata reach `line status`. (`dec_01M8W2V2QNY6G3CMF056JQT2M6`)
  Chose: J4 (operations) extends getLine's programs view to include door programs; J5 (CLI) reads them from the view, with a fallback to the id when absent. J5 keeps depending only on J1 since it codes against the schema.. Keeps operations/line.ts in one job (avoiding a conflict with J4) and lets the CLI and API run in parallel.
  Weighed: Have the CLI job fetch each door program's contract itself, rejected because An extra round trip per program in the CLI, and the GET view already exists to name programs
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN: round 1 — 7 jobs, 1 starting at once (`dec_01M8W4G6V7BPR8DJZ7YGT2XJDD`)
  Chose: J1: Foundation of the line revert (program S-02): the stored shapes, routes, authorisation cells and the plane's pure rules. Everything else in the strand builds on these names, so use them exactly.

CONTRACTS (packages/contracts/src/v1/line.ts, exported from the package index):
- LineRevertRequestSchema (strict): revertId (string min 1), program, kind: enum ['revert','return'], by (string min 1), requestedAt, reason?: string 1..MAX_LINE_WORDS_CHARS (required when kind is 'revert', refine), upTo?: CommitSha (the program's newest published head known to the line; the door's upTo after a revert, the head a return composes), undo?: {parent: CommitSha, commit: CommitSha} (return only: the settled revert composition whose net change a return takes out), status: enum ['queued','taken','parked'], repairs?: LineRepairs, lastWords?: string max MAX_LINE_WORDS_CHARS, parked?: {reason: string min1, at}.
- LineRecord gains `reverts?: LineRevertRequest[]` (requests not yet settled; a settled one lives in its composition).
- LineBatchSchema: `entries` may be empty, new optional `revert: LineRevertRequestSchema`; refine: exactly one of (entries non-empty) or (revert present). A revert or a return is always a batch of its own.
- LineRevertEntrySchema (strict), what a composition or parked entry says of a revert or return: revertId, program, kind, merges: CommitSha[] (the commits taken out, newest first; for a return the commits of the revert composition undone), by, requestedAt, reason?, touched?: array (max 200) of {path: string, programs: ProgramId[]} (for a repaired revert: each file the repair changed and the other programs whose merges last touched it).
- LineCompositionSchema, LineCompositionBodySchema, LineParkedSchema, LineParkBodySchema: `ranges` may be empty, new optional `revert: LineRevertEntrySchema`; each refuses (refine) a value with neither ranges nor revert. This is the one relaxation of the stored shape. Keep LineComposedPayloadSchema / LineParkedPayloadSchema / settle body schemas working (zod 4 cannot .extend a refined object: restructure as needed) and keep old stored records parsing unchanged.
- LineDoorEntrySchema gains optional `revert: {parent, commit}` (the revert composition that put it at the door).
- LineRevertBodySchema {program, reason (1..MAX_LINE_WORDS_CHARS)}; LineRevertResponseSchema {program, revertId, requested: {by, at, reason}, run: string}; LineRevertAttemptBodySchema {generation, revertId, repairs 1..MAX_LINE_REPAIRS, lastWords?}. LineAcceptResponseSchema gains optional `returning: boolean`.
- routes (packages/persistence/src/http/routes.ts): lineRevert ('/revert') and lineRevertAttempt ('/revert-attempt'), beside lineRequeue.
- authorize (packages/core/src/rules/authorize.ts): operations 'line.revert' (user only, exactly like 'line.requeue' in all three tables: forbidden for execution, examiner and orchestrator tokens) and 'line.revert_attempt' (exactly like the existing line attempt operation the line owner calls).

CORE RULES (packages/core/src/rules/line.ts, exported):
- requestRevert(record, {program, by, reason, revertId}, at): LineChange. Refused 'nothing_on_line' when the program has nothing on the line by the record (no pushed composition naming it in ranges or as a return newer than its newest pushed revert composition, or its door entry says reverted and is undecided/discarded); refused 'revert_pending' when a request for that program is in `reverts`. Otherwise removes the program's entries from `queue` (their newest upTo becomes the request's upTo, else the newest composed range upTo of the program), appends {kind 'revert', status 'queued'}.
- takeBatch: when no batch is held and a request is 'queued' whose program has no entry in `held`, hand it out first as a batch {entries: [], revert: {...request, status 'taken'}} and mark it 'taken' in `reverts`; a held batch keeps today's behaviour; otherwise as today.
- settleBatch: for a revert batch the composition or the one parked entry must carry `revert` with the batch's revertId (refuse otherwise). A composition carrying a revert removes the request from `reverts`. A parked revert marks the request 'parked' with its reason and keeps its repairs.
- resolvePush: when the published composition carries a revert of kind 'revert', putAtDoor(program, upTo, 'reverted') with door.revert = {parent, commit} of that composition; of kind 'return', the door entry stays accepted. When the push is refused/rejected the way ranges are requeued today, the request goes back to `reverts` as 'queued' (repairs kept).
- recordRevertAttempt(record, body, owner, at): like recordAttempt, on the taken request; repairs never go down; refused for a non-holder or unknown revertId.
- requeueParked: also sends parked revert requests matching the pick back to 'queued' with repairs and lastWords cleared (marks the parked entry requeued); counts toward 'nothing to send'.
- acceptAtDoor: an entry with why 'reverted' and a `revert` queues a request {kind 'return', upTo: entry.upTo, undo: entry.revert, by, requestedAt, status 'queued'} instead of appendQueueEntry, and the door entry is accepted as today.
- enterLine: while the program has a request in `reverts`, a publication only moves the request's upTo and queues nothing.
- lineHasWork: also true when a request is 'queued' or 'taken'.

Unit tests for every shape refine and every rule above in the existing test files (contracts line.test.ts, core rules line.test.ts, authorize tests).
  depends on: nothing (starts at once)
  touches: packages/contracts/src/**, packages/core/src/rules/line.ts, packages/core/src/rules/line.test.ts, packages/core/src/rules/authorize.ts, packages/core/src/rules/authorize*.test.ts, packages/persistence/src/http/routes.ts
  - The contract shapes, routes and authorize cells exist under exactly the names in the objective, and a stored LineRecord / composition / parked entry written before this change parses unchanged
  - A composition, composition body, parked entry and park body with neither ranges nor a revert is refused by its schema; a batch with both entries and a revert, or neither, is refused
  - line.revert is forbidden for execution, examiner and orchestrator tokens in all three authorize tables and allowed to a user, as line.requeue is; tests prove each cell
  - requestRevert, takeBatch, settleBatch, resolvePush, recordRevertAttempt, requeueParked, acceptAtDoor, enterLine and lineHasWork behave as the objective says, each proven by unit tests including the refusals
  - npm run build, typecheck and lint pass; vitest over packages/contracts, packages/core and packages/persistence passes

J2: The composer takes a program off the line, and brings it back (program S-02), in packages/execution/src/line/**. Uses J1's contract names (LineBatch.revert, LineRevertRequest, LineRevertEntry, composition/park bodies with `revert` and empty `ranges`).

PORTS (ports.ts):
- LineCheckoutPort gains: programMerges(lineHead, program): the commits to take out, newest first, found on the first-parent history of lineHead: every merge whose subject starts with `Merge program <program> ` (the composer's own rangeMessage, so a repaired range's merge, whose second parent is the repair, is included) and every commit whose subject is `Return program <program> to the line`, stopping at the newest commit whose subject is `Revert program <program> off the line`. revert(wt, commits, message): in the worktree at its head, take out each commit against its first parent, newest first, and commit the result ONCE with `message` -> {kind 'reverted', head} | {kind 'conflict', paths, candidate} where candidate is the conflicted state (markers in the conflicting paths, every other change applied) committed as one single-parent commit on the head and the worktree is returned to its previous head; a revert of nothing gives {kind 'reverted', head} unchanged. undo(wt, parent, commit, message): one commit on the worktree head taking out the net change parent..commit (the settled revert composition, repairs included), same outcomes. touchedBy(lineHead, paths, exceptProgram): for each path, the programs (by merge subject) of the newest first-parent merges that touched it, excluding exceptProgram. changedPaths stays.
- LineRepairRequest gains optional `revert: {program, kind, merges}`; when it is set the request repairs a revert or return (range is then a stand-in {program, upTo: base}); cause text is the existing line_conflict / line_red. LineQueuePort gains optional recordRevertAttempt({revertId, repairs, words?}).
- Real git adapter (git.ts): implement the new methods with plain git (never a force, never touching any branch ref other than the worktree's detached HEAD; Nightshift's identity makes every commit), with real-git tests in a temp repo: two ranges of one program reverted as one commit, a repaired range's merge reverted, a conflicting revert giving a candidate with markers, undo of a revert composition that had a repair commit on top, touchedBy.

COMPOSER (compose.ts): a batch with `revert` is composed on its own, never with ranges:
- kind 'revert': merges = programMerges(lineHead, program); none -> park the revert with reason 'nothing of <program> is on the line'. Else revert(wt, merges, `Revert program <program> off the line`) (body: the merges, who asked and why); clean -> verify with the verifier; passed -> settle {commit, parent: lineHead, ranges: [], revert: {revertId, program, kind, merges, by, requestedAt, reason}, verification} with its push through publisher.stage, then await the push outcome, exactly like a range composition.
- conflict, or a red verification: a repair via ports.repair with the candidate as base (paths: conflicting paths, or the paths the merges changed; checks: the failing logs), awaited inline (the revert batch holds the queue behind it), its result (a commit descending from the candidate) verified the same way; a failed repair or red result spends the next attempt from a fresh candidate, under MAX_LINE_REPAIRS counted from the request's `repairs`, each attempt after the first recorded first with queue.recordRevertAttempt; a passing repair settles the composition with `repair` and `revert.touched` (touchedBy over the files the repair changed relative to the candidate). Spent -> settle a parked entry {ranges: [], revert, reason: cause text + spent repairs + last words, repair?}. The time limit parks it like a range.
- kind 'return': undo(wt, undo.parent, undo.commit, `Return program <program> to the line`); then when request.upTo is set and not an ancestor of the head, merge it with the ordinary range message (from = queue.lastComposed(program)); verify the result; conflict/red -> repaired as above; settles a composition {ranges: [that range] or [], revert: {kind 'return', merges: [undo.commit], ...}}.
- The line is only ever moved forward from lineHead (the push's expectedPredecessor); the program's branch is never written.
Unit tests with the existing fake ports for each path: clean revert, conflict repaired, red repaired, spent -> parked, nothing on the line -> parked, return with and without a newer head, recordRevertAttempt before the second attempt.
  depends on: J1
  touches: packages/execution/src/line/**
  - The new checkout methods exist on the port and the real-git adapter, proven by real-git tests including a program with two ranges, a repaired range, a conflict candidate and an undo of a repaired revert
  - A revert batch settles a composition with empty ranges and a revert entry naming the program, the merges taken out newest first, who asked and why, and its verification; its single revert commit's subject is `Revert program <id> off the line`
  - A conflicting or red revert is repaired through ports.repair under MAX_LINE_REPAIRS, each later attempt recorded before it launches; spent repairs settle a parked entry carrying the revert and the reason
  - A return batch undoes the revert composition as one commit with subject `Return program <id> to the line`, then merges a newer head of the program when there is one, checked and repaired the same way
  - Range batches behave exactly as before (existing execution tests pass unchanged); build, typecheck and lint pass

J3: The plane's revert operation and its wiring (program S-02), in apps/api, using J1's contracts and core rules.
- postLineRevert in apps/api/src/operations/line.ts beside postLineRequeue, registered in apps/api/src/handler.ts as operation 'line.revert' on routes.lineRevert: user only (the authorize cell refuses execution tokens), body LineRevertBodySchema (a missing or empty reason is a 400), resolves the program, applies core requestRevert with by = the caller's identity as requeue records it, at = now, and a fresh revertId; refused 409 (or the existing refusal mapping) when nothing is on the line or a revert is pending; then starts the line's run exactly as requeue does and answers LineRevertResponseSchema at once with what starting the run answered.
- postLineRevertAttempt: operation 'line.revert_attempt' on routes.lineRevertAttempt, the line owner's, mirroring postLineAttempt with core recordRevertAttempt.
- postLineAccept: when the door entry was reverted, the response carries `returning: true` and queued {program, upTo}; the run starts as today.
- requeue: parked reverts are sent back by the core rule; make sure the response and run start cover a requeue of only a revert (the `requeued` list may name the program with its upTo).
- The take/settle/push handlers pass revert batches and settlements through unchanged (check nothing filters on ranges.length or entries.length, and the settle event chunking handles a composition with empty ranges).
- The reconciler starts the line's run when lineHasWork is true; confirm a queued revert counts (core rule) and add a test.
Tests in the existing apps/api test files: revert recorded with who/when/why and the run started; refused without reason, for a program with nothing on the line, for a pending revert, and for an execution token; revert attempt; accept of a reverted program answers returning.
  depends on: J1
  touches: apps/api/src/operations/line.ts, apps/api/src/handler.ts, apps/api/src/operations/*.test.ts, apps/api/src/runner/reconcile.ts, apps/api/src/runner/line-runner.test.ts, apps/api/src/**/*.test.ts
  - POST line/revert records the request with who, when and why, starts the line's run and returns at once with LineRevertResponse; tests prove it
  - It is refused without a reason, for a program with nothing on the line, while a revert is pending, and for an execution token, each tested
  - The revert attempt route records repairs for the line owner, and accept of a reverted program answers returning: true
  - Existing api tests pass; build, typecheck and lint pass

J4: `nightshift line revert` and the revert in `line status` (program S-02), in apps/cli, using J1's contracts and routes.
- `nightshift line revert <program> --reason <why> [--repo <path>]` in apps/cli/src/commands/line.ts, wired in apps/cli/src/cli.ts and its usage text beside requeue/accept/discard: resolves the program as accept does (unknown program exits 1); without --reason, or without a program, is a usage error (exit 2) sending no request; POSTs LineRevertBody to routes.lineRevert and prints that the revert is recorded (who, when, why), that the line's run will take the program's work off the line, and what starting the run answered; a plane refusal (nothing on the line, revert pending, forbidden) is printed with its detail and exits 1.
- `nightshift line status`: one line per request in record.reverts: 'revert of <program> queued' / 'in progress' (taken) / 'parked: <reason> (`nightshift line requeue <program>` retries it)', with who and why; and each recent composition carrying a revert as 'done' (pushed) with its merges count, repair if any; a return likewise. A door entry with why 'reverted' is listed among those waiting at the door, saying it was reverted and that `nightshift line accept` brings it back.
- `line accept` prints that a reverted program's work is coming back when the response says returning.
Tests in apps/cli (the existing line command tests / cli.test.ts): usage errors, the request body, the printed text for each status, the door listing.
  depends on: J1
  touches: apps/cli/src/commands/line.ts, apps/cli/src/cli.ts, apps/cli/src/**/*.test.ts, test/src/cli/**
  - line revert without --reason or without a program is a usage error (exit 2) and sends nothing; with both it posts {program, reason} and prints the recorded request and the run's answer
  - line status shows a revert queued, in progress, done and parked, and lists a reverted program among those waiting at the door; tests assert the text
  - build, typecheck, lint and the apps/cli tests pass

J5: Saying what a revert did: the promotion pull request body and the line run's report (program S-02), using J1's contracts (composition.revert, LineRevertEntry with touched).
- Promotion body (packages/core/src/line/promotion.ts and the facts gathered in apps/api/src/runner/promotion.ts): a program whose newest composition ahead of the target is a revert (kind 'revert', not since returned) is not listed as promoted; a new section 'Reverted off the line' names each reverted program, who asked, why, and whether a repair was needed (with its decision when the repair facts are readable); when the program was already on the target before (its work is not among the ahead commits, i.e. promoted earlier), the section says this pull request removes it from the target. When the composition is no longer kept, the commit subject `Revert program <id> off the line` (and `Return program <id> to the line`) is parsed the same way `Merge program` subjects are today.
- Line run report (packages/core/src/report, line-report and its rendering in report.ts): a section per revert or return composition and per parked revert in the run: the program, the commits taken out, the verification outcome, and for a repair its decision, the files it changed and, for each, the other programs whose merges last touched it (from revert.touched); a parked revert says its reason and that `nightshift line requeue` retries it.
Unit tests in the existing promotion and report tests for each case: reverted program dropped and sectioned, already-promoted wording, subject parse fallback, report section with and without a repair, parked revert.
  depends on: J1
  touches: packages/core/src/line/**, packages/core/src/report/**, apps/api/src/runner/promotion.ts, apps/api/src/runner/promotion.test.ts
  - The promotion body does not list a reverted program as promoted and has a section saying what was reverted off the line, by whom, why, whether a repair was needed, and that the PR removes it from the target when it was already promoted; tests assert the text
  - Revert and return subjects are parsed when the composition is no longer kept
  - The line run's report has a section per revert with the program, commits taken out, verification, and for a repair its decision, files changed and the other programs that last touched them; tests assert it
  - Existing promotion and report tests pass; build, typecheck and lint pass

J6: The line owner runs reverts (program S-02), in apps/mcp/src/runner, on top of J1's contracts and J2's ports and composer.
- The plane client (apps/mcp/src/runner/plane.ts) gains revertAttempt(body) posting LineRevertAttemptBody to routes.lineRevertAttempt; line-owner.ts's queue port implements recordRevertAttempt with it (words clipped to MAX_LINE_WORDS_CHARS) and passes settlements with revert entries and empty ranges through unchanged; lastComposed ignores revert compositions (a return's range counts).
- line-repair.ts: lineRepairBrief and the decision say, when request.revert is set, that the base is the line with program <id>'s merges taken out (or, for a return, put back), name the merges, and ask to make the line stand without it (or with it) keeping later work's intent, with the conflicting paths or failing checks as today; the job's acceptance and the budget are the existing ones.
- The owner's loop treats a held revert batch like any batch (it waits for the inline repair) and its lineHasWork/idle logic covers a queued revert.
Tests in line-owner.test.ts / line-session or a new line-repair test: the brief and decision for a revert and a return, recordRevertAttempt posting, and a revert batch driven through the owner with fakes.
  depends on: J1, J2, J3
  touches: apps/mcp/src/runner/plane.ts, apps/mcp/src/runner/line-owner.ts, apps/mcp/src/runner/line-repair.ts, apps/mcp/src/runner/*.test.ts
  - The owner posts revert attempts through the plane client, and passes revert settlements through; tests prove it
  - The repair brief and decision for a revert or return name the program, the merges and the cause; tests assert the text
  - Existing apps/mcp runner tests pass; build, typecheck and lint pass

J7: End-to-end tests of the revert against real git (program S-02), in test/src/line/line-e2e.test.ts (and line-repair.test.ts where its harness fits), driving the real line owner, composer, plane handlers and a bare git origin as the existing suites do. Fix any defect they expose in the strand's code where it lies. Cases, each asserting the line's git history (one new commit whose subject is `Revert program <id> off the line`, the line only moved forward, the program's branch untouched) and the plane record:
1. an independent program reverted cleanly: its files gone from the line, verification recorded, composition carries the revert with who/why, the program at the door as reverted, a later publication of it not queued;
2. a program that later work depends on reverted: the revert conflicts (or the checks fail), a line repair job runs, the revert completes with `repair` and `touched` naming the other program;
3. a program with two ranges on the line: both merges taken out, newest first, in one commit;
4. a program whose range was itself repaired: the repair taken out with it;
5. revert then `line accept`: the work returns as one `Return program <id> to the line` commit; and with a newer head published meanwhile, that head is composed after it;
6. a revert whose repairs are all spent is parked with its reason, and line requeue retries it;
7. the promotion body, line status text and the run report for a revert (through the functions the CLI and promotion use, from the e2e record);
8. the authorisation cells: line.revert refused for an execution token and without a reason, and for a program with nothing on the line, through the handler.
  depends on: J2, J3, J4, J5, J6
  touches: test/src/line/**, packages/execution/src/line/**, apps/mcp/src/runner/**, apps/api/src/**, packages/core/src/**
  - Each of the eight cases is a test in test/src/line against real git and passes
  - No existing e2e test is weakened or skipped
  - npm run build, typecheck, lint and npm run test pass. J1 is the foundation every other job reads: the stored shapes (a request list on the line record, a revert-only batch, a `revert` entry on compositions and parked entries with `ranges` allowed empty), routes, authorize cells and the pure plane rules. It is high risk (a stored record every reader parses strictly) and is specified field by field so the parallel jobs agree on names. After it, J2 (composer + real-git checkout, packages/execution), J3 (plane operations, apps/api operations/handler), J4 (CLI) and J5 (promotion body + run report, core/line, core/report, api runner/promotion.ts) touch disjoint files and run at once. J6 (the line owner in apps/mcp) needs J2's port types and J3's route handler. J7 runs the end-to-end suite against real git last and fixes what it finds. Choices made against the plan's wording, to be recorded as departures: the composition field is a single `revert` object (one revert per composition, since a revert is composed alone), not a `reverts` list; a return takes out the whole settled revert composition (the revert commit and any repair on top) rather than only the revert commit, because reverting only a conflicted candidate would re-break the repaired line; the door entry carries the revert composition so a return can find it after the record drops old compositions; the door changes when the revert's push publishes, not at settle, so a rejected push does not leave the program off the line. Repairs of a revert are awaited inline by the composer (the revert batch holds the queue behind it) rather than through the range lineage machinery, which is keyed on ranges and held paths.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** DEPARTURE: the plan says a composition gains an optional `reverts` entry, and that accepting a reverted program has the composer revert the revert commit. Instead the composition gains a single `revert` object (a revert is always composed alone, so there is never more than one), and a return takes out the whole settled revert composition (parent..commit: the revert commit plus any repair on top), found through a `revert` pointer on the door entry. The door also changes when the revert's push publishes, not at settle. (`dec_01M8W4GCT6CF6F9HQPVE1ZKFBH`)
  Chose: composition.revert (single), return undoes the revert composition's net change, door set on publish. Same behaviour the plan describes (one commit out, work restored as a new commit without rewriting anything), with fewer cases and correct when a repair was needed.
  Weighed: A `reverts` array on the composition, rejected because a revert is never batched with another, so an array only adds a case every reader must handle
  Weighed: Return by reverting only the revert commit, rejected because when the revert conflicted, that commit is the candidate with conflict markers and the repair sits on top; reverting it alone would conflict with the repair or bring the markers back
  Weighed: Put the program at the door at settle, rejected because a rejected push would leave the program at the door although its work is still on the line
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** DEPARTURE: the plan hands a revert's conflict or red checks to the line repair job "the way an entry conflict is". The composer's repair machinery for entries (lineages, held entries, path reservations) is keyed on ranges and keeps composing while a repair runs. For a revert the composer instead awaits the repair inline, inside the revert's own batch, with the same repair job, budget (MAX_LINE_REPAIRS), cause text, examination and decision, and the attempts recorded on the revert request. (`dec_01M8W4GH28CXYEXEH0PHZP0PKH`)
  Chose: Inline repair of a revert inside its own batch; the queue waits behind it. A revert should come off before later ranges compose on top of it anyway; inline keeps the range path unchanged.
  Weighed: Fit reverts into the range lineage machinery, rejected because lineages reserve paths of a range and merge a repaired commit later onto a moved line; a revert must apply to the line as it stands and is composed on its own, so it would need a second kind threaded through every lineage path of the riskiest code
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN REVIEW: round 1 of 2 — revise (`dec_01M8W4K0068K79M10VM8NZ83MT`)
  Chose: The foundation followed by parallel composer, API, CLI and reporting jobs is a sensible split, and the real-git integration job covers the principal acceptance cases. However, the prescribed request lifecycle loses data needed to publish and retry safely, and several retention and concurrency cases would miss acceptance; these need agreement before the parallel jobs build against J1's fixed shapes.
- [MATERIAL] Settlement deletes the only durable copy of information later operations require. J1 removes the request from record.reverts on composition settlement, while LineRevertEntry omits upTo, undo, repairs and lastWords, and settleBatch removes the batch (packages/core/src/rules/line.ts). resolvePush must subsequently use upTo to create the reverted door entry and reconstruct the request with its budget on push rejection; a rejected return also needs its original undo.parent/commit. These cannot generally be recovered from empty ranges or merges alone, especially when queued unpublished heads were absorbed. Specify how the full pending operation survives settlement until push resolution, and test successful and rejected pushes after reloading the record. (J1, J2, J3, J7)
- [MATERIAL] The publication rule loses newer heads arriving during a taken return. enterLine is specified to update only the request's upTo and queue nothing; the composer already holds a snapshot in batch.revert. If head B arrives while a return of A is being composed or repaired, settlement removes the updated request and only A lands, leaving B neither queued nor held for composition. There is also a settlement-to-push interval where the request has disappeared but the revert has not yet put the program at the door, so publications can queue normally. Define the handoff of concurrent publications across take, settle and push, and cover these interleavings rather than only publishing before accept. (J1, J2, J7)
- [MATERIAL] requestRevert treats the bounded composition cache as authoritative evidence that work is on the line. MAX_LINE_COMPOSITIONS is 50 and settleBatch trims to it; an ordinary program whose last range is older than that has no door entry and no retained composition, yet its merges remain on the line. J1 would reject it as nothing_on_line before J2's first-parent history lookup can run. Provide durable membership evidence or an authoritative lookup for request validation, with a test after composition eviction; acceptance 1 and 2 are not limited to the last 50 compositions. (J1, J3, J7)
- [MATERIAL] The first revert repair attempt is not durably charged. J2 records attempts only after the first, whereas the current range composer persists the first consumed attempt through its held entries (packages/execution/src/line/compose.ts); the new inline revert path has no equivalent. An owner dying during its first paid repair leaves a taken request with repairs absent/zero, allowing each replacement to spend the first attempt again beyond MAX_LINE_REPAIRS. Specify durable charging before every launch, including the first, and test owner replacement against the same taken request. (J1, J2, J6, J7)
- [MATERIAL] The promotion fallback cannot deliver the required attribution after a revert composition is evicted. J5 proposes parsing only Revert/Return subjects, but those contain neither requester, reason nor whether repair occurred. PromotionCommit exposes only subject/parents/tree, and apps/api/src/github/app.ts explicitly truncates commit messages to the first line; the existing repair facts reader uses only retained compositions. J2's proposed commit body alone therefore does not reach J5, and it does not record the subsequent repair outcome either. Assign a durable fact source and its reader changes, then test the full required section after eviction, including a repaired revert. (J2, J5, J7)
- [MATERIAL] Acceptance 10 has no complete verification owner. J7 ends with build, typecheck, lint and test, while no job requires synth or sterility. Both are configured in package.json (npm run synth and npm run check:sterility, also included in npm run verify). Assign the final job all six checks and responsibility for their failures so the strand cannot finish with two required gates unrun. (J7). An independent examiner reviewed decision dec_01M8W4G6V7BPR8DJZ7YGT2XJDD against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN: round 2 — 7 jobs, 1 starting at once (`dec_01M8W4NJYJA39QV52A0TJAGQS9`)
  Chose: J1: Foundation of the line revert (program S-02): the stored shapes, routes, authorisation cells and the plane's pure rules. Everything else in the strand builds on these names, so use them exactly.

CONTRACTS (packages/contracts/src/v1/line.ts, exported from the package index):
- LineRevertRequestSchema (strict): revertId (string min 1), program, kind: enum ['revert','return'], by (string min 1), requestedAt, reason?: string 1..MAX_LINE_WORDS_CHARS (required when kind is 'revert', refine), upTo?: CommitSha (the program's newest published head known to the line: the door's upTo after a revert, the head a return composes; moved by every later publication while the request exists), composedUpTo?: CommitSha (return only: the head the settled return composed), undo?: {parent: CommitSha, commit: CommitSha} (return only: the published revert composition whose net change a return takes out), status: enum ['queued','taken','settled','parked'] ('settled': its composition is settled and its push pending), compositionId?: string (set at 'settled'), repairs?: LineRepairs, lastWords?: string max MAX_LINE_WORDS_CHARS, parked?: {reason: string min1, at}.
- LineRecord gains `reverts?: LineRevertRequest[]`: a request lives here from the request until its push publishes (or forever while parked), so nothing a later step needs is lost at settle.
- LineRecord gains `landed?: {program, upTo, at}[]`, one per program, the durable fact that a program's work is on the line (never trimmed like compositions): set/moved when a composition with that program's range (or a return) publishes, removed when its revert publishes.
- LineBatchSchema: `entries` may be empty, new optional `revert: LineRevertRequestSchema`; refine: exactly one of (entries non-empty) or (revert present). A revert or a return is always a batch of its own.
- LineRevertEntrySchema (strict), what a composition or parked entry says of a revert or return: revertId, program, kind, merges: CommitSha[] (the commits taken out, newest first; for a return the revert composition's commit undone), by, requestedAt, reason?, touched?: array (max 200) of {path: string, programs: ProgramId[]} (for a repaired revert: each file the repair changed and the other programs whose merges last touched it).
- LineCompositionSchema, LineCompositionBodySchema, LineParkedSchema, LineParkBodySchema: `ranges` may be empty, new optional `revert: LineRevertEntrySchema`; each refuses (refine) a value with neither. The one relaxation of the stored shape. Keep LineComposedPayloadSchema / LineParkedPayloadSchema / the settle body schema working (zod 4 cannot .extend a refined object: restructure) and old stored records parsing unchanged.
- LineDoorEntrySchema gains optional `revert`: the durable facts of the revert that put it there, never evicted: {compositionId, parent, commit, merges, by, requestedAt, reason, repair?: LineRepairRef, touched?, at (published), returned?: IsoTimestamp (set when its return publishes)}.
- LineRevertBodySchema {program, reason (1..MAX_LINE_WORDS_CHARS)}; LineRevertResponseSchema {program, revertId, requested: {by, at, reason}, run: string}; LineRevertAttemptBodySchema {generation, revertId, repairs 1..MAX_LINE_REPAIRS, lastWords?}. LineAcceptResponseSchema gains optional `returning: boolean`.
- routes (packages/persistence/src/http/routes.ts): lineRevert ('/revert') and lineRevertAttempt ('/revert-attempt'), beside lineRequeue.
- authorize (packages/core/src/rules/authorize.ts): 'line.revert' (user only, exactly like 'line.requeue' in all three tables) and 'line.revert_attempt' (exactly like the line owner's existing attempt operation).

CORE RULES (packages/core/src/rules/line.ts, exported):
- requestRevert(record, {program, by, reason, revertId}, at): LineChange. On the line means: `landed` names the program, or (for records from before `landed`) a kept pushed composition names it in its ranges and no newer kept revert of it. Refused 'nothing_on_line' otherwise; refused 'revert_pending' when `reverts` has a request for the program. Otherwise removes the program's entries from `queue` (the newest of their upTo, else landed's upTo, becomes the request's upTo) and appends {kind 'revert', status 'queued'}.
- takeBatch: when no batch is held and a 'queued' request exists whose program has no entry in `held`, hand it out first as {entries: [], revert: {...request, status 'taken'}} and mark it 'taken'. A held revert batch handed back (same or newer owner) carries the request as it now is in `reverts` (so `repairs` charged since are seen).
- settleBatch: for a revert batch the composition or the one parked entry must carry `revert` with the batch's revertId (refuse otherwise). A composition marks the request 'settled' with its compositionId (and composedUpTo for a return). A parked entry marks it 'parked' with reason, repairs kept.
- resolvePush published, for the composition carrying a revert: kind 'revert' -> remove the request, remove the program from `landed`, putAtDoor(program, request.upTo, 'reverted') with door.revert filled from the composition and request; kind 'return' -> remove the request, set landed, set door.revert.returned, and when request.upTo differs from composedUpTo (a head published while the return was composed) appendQueueEntry it. Refused/rejected push -> the request goes back to 'queued' (repairs kept, compositionId cleared) exactly when ranges are requeued today. Range compositions publishing update `landed`.
- recordRevertAttempt(record, body, owner, at): like recordAttempt, on the taken request; repairs never go down; refused for a non-holder or unknown revertId.
- requeueParked: also sends parked revert requests matching the pick back to 'queued', repairs and lastWords cleared, marks the parked entry requeued; counts toward 'nothing to send'.
- acceptAtDoor: an entry with why 'reverted' and a `revert` not yet returned queues {kind 'return', upTo: entry.upTo, undo: {parent, commit} of entry.revert, by, requestedAt, status 'queued'} instead of appendQueueEntry; the door entry is accepted as today.
- enterLine: while the program has a request in `reverts` (any status), a publication only moves the request's upTo and queues nothing.
- lineHasWork: also true when a request is 'queued' or 'taken'.

Unit tests for every shape refine and rule above, including: a request after its program's compositions were evicted (landed still says it), request survives settle and a rejected push re-queues it with its budget, a head published during a taken return is queued once the return publishes, a head published between settle and publish of a revert lands on the door entry.
  depends on: nothing (starts at once)
  touches: packages/contracts/src/**, packages/core/src/rules/line.ts, packages/core/src/rules/line.test.ts, packages/core/src/rules/authorize.ts, packages/core/src/rules/authorize*.test.ts, packages/persistence/src/http/routes.ts
  - The contract shapes, routes and authorize cells exist under exactly the names in the objective, and a LineRecord / composition / parked entry stored before this change parses unchanged
  - A composition, composition body, parked entry and park body with neither ranges nor a revert is refused; a batch with both entries and a revert, or neither, is refused
  - line.revert is forbidden for execution, examiner and orchestrator tokens in all three authorize tables and allowed to a user, as line.requeue is; tests prove each cell
  - The request survives settlement until its push resolves; publish puts the program at the door with durable revert facts; a rejected push re-queues it with repairs kept; tests prove it
  - Publications during a taken or settled revert or return are not lost (tests for each interleaving), and requestRevert accepts a program whose compositions were evicted because `landed` names it
  - npm run build, typecheck and lint pass; vitest over packages/contracts, packages/core and packages/persistence passes

J2: The composer takes a program off the line, and brings it back (program S-02), in packages/execution/src/line/**. Uses J1's contract names (LineBatch.revert, LineRevertRequest, LineRevertEntry, composition/park bodies with `revert` and empty `ranges`).

PORTS (ports.ts):
- LineCheckoutPort gains: programMerges(lineHead, program): the commits to take out, newest first, on the first-parent history of lineHead: every merge whose subject starts with `Merge program <program> ` (the composer's own rangeMessage, so a repaired range's merge, whose second parent is the repair, is included) and every commit whose subject is `Return program <program> to the line`, stopping at the newest commit whose subject is `Revert program <program> off the line`. revert(wt, commits, message): at the worktree's head, take out each commit against its first parent, newest first, and commit the result ONCE with `message` -> {kind 'reverted', head} | {kind 'conflict', paths, candidate}, where candidate is the conflicted state (markers in the conflicting paths, every other change applied) committed as one single-parent commit on the head, the worktree returned to its previous head. undo(wt, parent, commit, message): one commit on the worktree head taking out the net change parent..commit (the published revert composition, repairs included), same outcomes. touchedBy(lineHead, paths, exceptProgram): for each path, the programs (by merge subject) of the newest first-parent merges that touched it, other than exceptProgram.
- LineRepairRequest gains optional `revert: {program, kind, merges}`; when set the request repairs a revert or return (range is then a stand-in {program, upTo: base}); cause text is the existing line_conflict / line_red. LineQueuePort gains optional recordRevertAttempt({revertId, repairs, words?}).
- Real git adapter (git.ts): plain git, never a force, never touching any ref but the worktree's detached HEAD; real-git tests in a temp repo: two ranges of one program reverted as one commit, a repaired range's merge reverted, a conflicting revert giving a candidate with markers, undo of a revert composition with a repair commit on top, touchedBy.

COMPOSER (compose.ts): a batch with `revert` is composed on its own:
- kind 'revert': merges = programMerges(lineHead, program); none -> park the revert with reason 'nothing of <program> is on the line'. Else revert(wt, merges, `Revert program <program> off the line`) (body: the merges, who asked and why); clean -> verify; passed -> settle {commit, parent: lineHead, ranges: [], revert: {revertId, program, kind, merges, by, requestedAt, reason}, verification} with its push via publisher.stage, then await the push outcome like a range composition.
- conflict or red: a repair via ports.repair with the candidate as base (paths: conflicting paths, or the paths the merges changed; checks: the failing logs), awaited inline (the revert batch holds the queue behind it), its result verified the same way. BEFORE EVERY launch, the first included, the attempt is charged durably with queue.recordRevertAttempt({revertId, repairs: attempt number, words: the last failure's words}); a throw launches nothing. The spent count starts from batch.revert.repairs, so a replacement owner taking the same batch cannot spend beyond MAX_LINE_REPAIRS. A failed repair or red result spends the next attempt from a fresh candidate. A passing repair settles with `repair` and `revert.touched` (touchedBy over the files the repair changed relative to the candidate). Spent -> settle a parked entry {ranges: [], revert, reason: cause text + spent repairs + last words, repair?}. The time limit parks it like a range.
- kind 'return': undo(wt, undo.parent, undo.commit, `Return program <program> to the line`); then when request.upTo is set and not an ancestor of the head, merge it with the ordinary range message (from = queue.lastComposed(program)); verify; conflict/red -> repaired as above; settles {ranges: [that range] or [], revert: {kind 'return', merges: [undo.commit], ...}}.
- The line only moves forward from lineHead; the program's branch is never written.
Unit tests with the existing fake ports: clean revert, conflict repaired, red repaired, spent -> parked, nothing on the line -> parked, return with and without a newer head, the first attempt charged before launch, and a fresh composer given a batch whose revert.repairs is already MAX parks without launching.
  depends on: J1
  touches: packages/execution/src/line/**
  - The new checkout methods exist on the port and the real-git adapter, proven by real-git tests including two ranges, a repaired range, a conflict candidate and an undo of a repaired revert
  - A revert batch settles a composition with empty ranges and a revert entry naming the program, merges taken out newest first, who and why, and its verification; the revert commit's subject is `Revert program <id> off the line`
  - A conflicting or red revert is repaired through ports.repair under MAX_LINE_REPAIRS, every attempt (the first included) charged with recordRevertAttempt before it launches; spent repairs settle a parked entry with the revert and reason
  - A return batch undoes the revert composition as one commit with subject `Return program <id> to the line`, then merges a newer head when there is one, checked and repaired the same way
  - Range batches behave exactly as before (existing execution tests pass unchanged); build, typecheck and lint pass

J3: The plane's revert operation and its wiring (program S-02), in apps/api, using J1's contracts and core rules.
- postLineRevert in apps/api/src/operations/line.ts beside postLineRequeue, registered in apps/api/src/handler.ts as operation 'line.revert' on routes.lineRevert: user only, body LineRevertBodySchema (a missing or empty reason is a 400), resolves the program, applies core requestRevert with by = the caller's identity as requeue records it, at = now and a fresh revertId; a refusal (nothing on the line, revert pending) maps as other line refusals do; then starts the line's run exactly as requeue does and answers LineRevertResponseSchema at once with what starting the run answered.
- postLineRevertAttempt: 'line.revert_attempt' on routes.lineRevertAttempt, mirroring postLineAttempt with core recordRevertAttempt.
- postLineAccept: a reverted door entry answers `returning: true` with queued {program, upTo}; the run starts as today.
- requeue covers a requeue of only a parked revert (the response may name the program with its upTo) and starts the run.
- The take/settle/push handlers pass revert batches and settlements through (check nothing assumes ranges or entries are non-empty, and the settle events/chunking and resolvePush call sites handle a composition with empty ranges and a revert).
- The reconciler starts the line's run when a revert is queued (core lineHasWork); add a test.
Tests in apps/api: revert recorded with who/when/why and the run started; refused without reason, for a program with nothing on the line, for a pending revert, and for an execution token; revert attempt; accept of a reverted program answers returning; settle and push of a revert composition through the handlers.
  depends on: J1
  touches: apps/api/src/operations/line.ts, apps/api/src/handler.ts, apps/api/src/runner/reconcile.ts, apps/api/src/operations/*.test.ts, apps/api/src/runner/line-runner.test.ts
  - POST line/revert records the request with who, when and why, starts the line's run and returns at once with LineRevertResponse; tested
  - It is refused without a reason, for a program with nothing on the line, while a revert is pending, and for an execution token, each tested
  - The revert attempt route records repairs, accept of a reverted program answers returning: true, and a revert composition settles and publishes through the handlers; tested
  - Existing api tests pass; build, typecheck and lint pass

J4: `nightshift line revert` and the revert in `line status` (program S-02), in apps/cli, using J1's contracts and routes.
- `nightshift line revert <program> --reason <why> [--repo <path>]` in apps/cli/src/commands/line.ts, wired in apps/cli/src/cli.ts and its usage text beside requeue/accept/discard: resolves the program as accept does (unknown program exits 1); without --reason or without a program it is a usage error (exit 2) sending no request; POSTs LineRevertBody to routes.lineRevert and prints that the revert is recorded (who, when, why), that the line's run will take the program's work off the line, and what starting the run answered; a plane refusal is printed with its detail and exits 1.
- `nightshift line status`: one line per request in record.reverts: 'revert of <program> queued' / 'in progress' (taken or settled) / 'parked: <reason> (`nightshift line requeue <program>` retries it)', with who and why; each kept composition carrying a revert as 'done' with its merges count and whether it was repaired; a return likewise. A door entry with why 'reverted' (not returned) is listed among those waiting at the door with who reverted it and why, and that `nightshift line accept` brings it back.
- `line accept` prints that a reverted program's work is coming back when the response says returning.
Export the status text builder so the end-to-end test can call it. Tests in apps/cli: usage errors, the request body, the printed text for each status, the door listing.
  depends on: J1
  touches: apps/cli/src/commands/line.ts, apps/cli/src/cli.ts, apps/cli/src/**/*.test.ts
  - line revert without --reason or without a program is a usage error (exit 2) and sends nothing; with both it posts {program, reason} and prints the recorded request and the run's answer
  - line status shows a revert queued, in progress, done and parked, and lists a reverted program among those waiting at the door; tests assert the text
  - build, typecheck, lint and the apps/cli tests pass

J5: Saying what a revert did: the promotion pull request body and the line run's report (program S-02), using J1's contracts (composition.revert, LineRevertEntry.touched, and the durable door.revert facts).
- Promotion body (packages/core/src/line/promotion.ts and the facts gathered in apps/api/src/runner/promotion.ts): the source of truth for what was reverted is the line record's door entries with a `revert` not `returned` (durable, never evicted: who, why, merges, repair ref) plus kept revert compositions; commit subjects `Revert program <id> off the line` / `Return program <id> to the line` among the ahead commits are parsed like `Merge program` subjects to place them. A reverted program is not listed as promoted. A section 'Reverted off the line' names each, who asked, why, and whether a repair was needed (with the repair's decision through the existing repair-facts reader, fed the door entry's repair ref when the composition is evicted). When the program's work was on the target already (its merges not among the ahead commits), the section says this pull request removes it from the target.
- Line run report (packages/core/src/report: line-report gathering and its rendering in report.ts): a section per revert or return composition and per parked revert in the run: the program, the commits taken out, the verification outcome, and for a repair its decision, the files it changed and, for each, the other programs whose merges last touched it (revert.touched); a parked revert says its reason and that `nightshift line requeue` retries it.
Tests in the existing promotion and report tests: reverted program dropped and sectioned with who/why/repair, already-promoted wording, the section still complete after the revert composition is evicted (door facts), returned program listed normally again, report sections with and without a repair, parked revert.
  depends on: J1
  touches: packages/core/src/line/**, packages/core/src/report/**, apps/api/src/runner/promotion.ts, apps/api/src/runner/promotion.test.ts
  - The promotion body does not list a reverted program as promoted and has a section saying what was reverted, by whom, why, whether a repair was needed, and that the PR removes it from the target when it was already promoted; tests assert the text, including after the composition is evicted
  - The line run's report has a section per revert with the program, commits taken out, verification, and for a repair its decision, files changed and the other programs that last touched them; tests assert it
  - Existing promotion and report tests pass; build, typecheck and lint pass

J6: The line owner runs reverts (program S-02), in apps/mcp/src/runner, on J1's contracts and J2's ports and composer.
- The plane client (apps/mcp/src/runner/plane.ts) gains revertAttempt(body) posting LineRevertAttemptBody to routes.lineRevertAttempt; line-owner.ts's queue port implements recordRevertAttempt with it (words clipped to MAX_LINE_WORDS_CHARS) and passes settlements with revert entries and empty ranges through unchanged; lastComposed ignores revert compositions (a return's range counts).
- line-repair.ts: lineRepairBrief and its decision say, when request.revert is set, that the base is the line with program <id>'s merges taken out (or, for a return, put back), name the merges, and ask to make the line stand without it (or with it) keeping later work's intent, with the conflicting paths or failing checks as today; the job's acceptance and budget are the existing ones.
- The owner's loop treats a held revert batch like any batch (it waits for the inline repair) and its has-work/idle logic covers a queued revert.
Tests in apps/mcp runner tests: brief and decision text for a revert and a return, recordRevertAttempt posting, a revert batch driven through the owner with fakes.
  depends on: J1, J2
  touches: apps/mcp/src/runner/plane.ts, apps/mcp/src/runner/line-owner.ts, apps/mcp/src/runner/line-repair.ts, apps/mcp/src/runner/*.test.ts
  - The owner charges revert attempts through the plane client and passes revert settlements through; tested
  - The repair brief and decision for a revert or return name the program, the merges and the cause; tests assert the text
  - Existing apps/mcp runner tests pass; build, typecheck and lint pass

J7: End-to-end tests of the revert against real git (program S-02), in test/src/line/line-e2e.test.ts (and line-repair.test.ts where its harness fits), driving the real line owner, composer, plane handlers and a bare git origin as the existing suites do, and the strand's final gate: fix any defect they or the checks expose, where it lies. Cases, each asserting the line's git history (one new commit whose subject is `Revert program <id> off the line`, the line only moved forward, the program's branch untouched) and the plane record:
1. an independent program reverted cleanly: its files gone, verification recorded, composition carries the revert with who/why, the program at the door as reverted, a later publication of it not queued;
2. a program later work depends on, reverted: the revert conflicts (or checks fail), a line repair job runs, the revert completes with `repair` and `touched` naming the other program;
3. a program with two ranges on the line: both merges taken out, newest first, in one commit;
4. a program whose range was itself repaired: the repair taken out with it;
5. revert then `line accept`: the work returns as one `Return program <id> to the line` commit; and with a newer head published meanwhile, that head composed after it;
6. a revert whose repairs are all spent is parked with its reason, and line requeue retries it; an owner replaced mid-revert does not spend the budget again;
7. the promotion body, line status text and run report for a revert, from the e2e record;
8. authorisation: line.revert refused for an execution token, without a reason, and for a program with nothing on the line, through the handler.
Then run all six gates and make them green: npm run build, npm run typecheck, npm run lint, npm run test, npm --workspace @nightshift/cdk run synth, npm run check:sterility.
  depends on: J2, J3, J4, J5, J6
  touches: test/src/line/**, packages/execution/src/line/**, apps/mcp/src/runner/**, apps/api/src/**, apps/cli/src/**, packages/core/src/**
  - Each of the eight cases is a test in test/src/line against real git and passes
  - No existing test is weakened or skipped
  - npm run build, npm run typecheck, npm run lint, npm run test, npm --workspace @nightshift/cdk run synth and npm run check:sterility all pass, and the worker's report shows each. Revised after review. The request now lives on the record from request until its push publishes (statuses queued/taken/settled/parked), keeping upTo, undo and repairs, so publish and a rejected push have what they need. Publications during a revert or return move the request's upTo; a return's newer head is queued once it publishes, a revert's goes onto the door entry. `landed` on the record is the durable, never-trimmed fact of which programs are on the line, so a revert is not refused after compositions are evicted. Every revert repair attempt, the first included, is charged before launch, and a handed-back batch carries the request's current repairs. The door entry carries the revert's durable facts (who, why, merges, repair ref), which is what the promotion body reads after eviction, since GitHub truncates commit messages. J7 owns all six gates. Split unchanged otherwise: J1 foundation (high risk); J2 composer+git, J3 plane, J4 CLI, J5 promotion/report in parallel on disjoint files; J6 line owner after J2 (J3 dependency dropped: it only needs J1's route); J7 end-to-end and gates last. Departures are recorded as decisions: single `revert` field, return undoes the whole revert composition, door changes on publish, inline repair of a revert.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN REVIEW: round 2 of 2 — revise (`dec_01M8W4RAAX4R6TCK2H47RFV43X`)
  Chose: The split covers the main acceptance cases and gives the composer, API, CLI and reporting useful parallel work after the foundation. Two state-lifecycle gaps remain in that foundation: recovered ranges can bypass the revert/door, and existing landed work can remain impossible to revert after composition eviction.
- [MATERIAL] requestRevert removes only entries currently in queue, while takeBatch waits only for the program to leave held. In the current core rules, releaseHeld (packages/core/src/rules/line.ts) moves held entries directly into queue on owner replacement or explicit release; the composer explicitly recovers held entries on startup. Thus, with A already landed and a newer A range held, request A's revert, then replace the owner: recovery queues the newer range, the priority revert runs first, and the surviving queued range can compose after A has been reverted and put at the door, without line accept. enterLine's new interception does not cover this path. The plan must account for already-held/batched ranges and their recovery/rejected-push queue paths while a revert is pending, retain their newest head, and prevent them escaping the door after publication. Add the recovery interleaving to the acceptance tests. (J1, J7)
- [MATERIAL] The new landed index only becomes durable for future publications. requestRevert explicitly falls back to kept pushed compositions for pre-landed records, but the current settleBatch trims compositions to MAX_LINE_COMPOSITIONS (50). A program genuinely on an existing line whose composition was already evicted therefore receives nothing_on_line forever unless it publishes again. This misses acceptance 1/2 for existing line work, despite J1 requiring old stored records to remain supported. Specify how eligibility and the newest published head are recovered/backfilled for such records (the line's git history still contains the merges), and test a pre-landed record with the named program's compositions already evicted; testing eviction only after populating landed does not cover it. (J1, J3, J7). An independent examiner reviewed decision dec_01M8W4NJYJA39QV52A0TJAGQS9 against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** Plan review round 2 raised two gaps in the foundation: ranges of a program being reverted can re-enter the queue through held-entry recovery or a rejected push and compose after the revert; and a program on an existing line whose compositions were evicted before `landed` existed would be refused forever. (`dec_01M8W4RQC46RTPP3YEBPMDKPRG`)
  Chose: takeBatch absorbs every queue entry of a program with a pending revert into the request (whatever path put it in the queue) before forming any batch; requestRevert also accepts plane evidence from the program's dispatch publications (newest lineQueuedUpTo), passed by the handler, when neither `landed` nor kept compositions name it; the composer parks a revert that finds no merge.. One interception point in takeBatch covers recovery, release and rejected-push requeues; dispatch publications are durable and say a run did queue work to the line, and git is the final word in the composer.
  Weighed: Refuse a revert while the program has held or batched ranges, rejected because it fails the user for a transient state the owner resolves itself
  Weighed: Have the plane read git to decide eligibility, rejected because the plane has no checkout; the composer already parks a revert that finds nothing
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** Fix round 1 (F-02 and F-03). F-02: the dispatch's lineQueuedUpTo is written when a range is queued, not when it lands, so it cannot alone prove a program is on the line. F-03: a repaired revert or return put the candidate and the repair commit on the line's first-parent chain, not one named commit. (`dec_01M8W7M1D2SQN8BQCKMFH683GQ`)
  Chose: F-02: evidence counts only when the line record shows that head is no longer pending anywhere: not queued, held or batched, not in a parked entry that hasn't been requeued, not waiting undecided or discarded at the door, and with no push pending for the program; otherwise refuse with nothing_on_line. F-03: a repaired revert or return is published as one commit with the subject that names the program, whose first parent is the line head and second parent the repair's commit, with the repair's tree. A later revert takes it out against its first parent.. This keeps legacy programs revertible while refusing work that is only queued. It also matches how repaired ranges already sit on the line: one first-parent commit per unit, with the repair reachable off the second parent.
  Weighed: Drop the dispatch evidence entirely, rejected because programs that landed before `landed` existed, and whose compositions were evicted, could then never be reverted
  Weighed: Squash a repaired revert to a single-parent commit, rejected because it throws away the repair job's commit history; the examiner asked to keep it off the first-parent chain
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** Fix round 2, F-01: a run's record of having queued work to the line (dispatch publication lineQueuedUpTo) is not proof the work landed. Ruling out every pending state still leaves cases such as a refused push or an evicted parked entry, and the plane cannot read git. (`dec_01M8W8VKZ12BC8B6KFV8TJ48JF`)
  Chose: Remove the dispatch evidence path. A revert is accepted only on actual landing evidence: `landed` names the program, or a kept pushed composition names it with no newer kept revert. A program whose work landed before `landed` existed and whose compositions have all been evicted is refused with a detail saying the line record no longer shows its work. Its next landing records it in `landed`.. This errs toward refusing over taking work off the queue that never landed. The case it gives up is narrow: lines older than this change, more than 50 compositions back, for a program that hasn't published since.
  Weighed: Keep the dispatch evidence and add a check for refused pushes and evicted parked entries, rejected because it infers landing from the absence of failure; the examiner has rejected this twice, and another gap would remain
  Reversible.
  Produced: nothing that landed.

## Usage

Token counts are what each harness reported and are not comparable across harnesses.
A cost marked * is estimated from the price table, not reported by the harness. A cost
that is unknown had neither: give the org's price table a price for that model to estimate it.
Each attempt counts one figure in the cost column (reported when it has one, else estimated). The
Reported and Estimated columns split that by kind; provider-reported dollars are never summed with
an API-equivalent estimate.

| Harness | Model | For | Routes | Input tokens | Output tokens | Cost per attempt (USD) | Reported (n: USD) | Estimated (n: USD) | Basis |
|---|---|---|---|---|---|---|---|---|---|
| claude | claude-opus-5-5 | work | 5 | 22293676 | 120384 | 9.69 | 5: $9.69 | none | provider-reported; 5 of 5 attempts valued |
| codex | gpt-6-astra | examine | 10 | 5001712 | 16779 | unknown | none | none | unknown; 0 of 10 attempts valued |
| claude | claude-sonnet-5-5 | work | 21 | 20592316 | 279838 | 10.71 | 21: $10.71 | none | provider-reported; 21 of 21 attempts valued |
| claude | claude-opus-5-5 | root | 1 | 17195618 | 16704 | 5.26 | 1: $5.26 | none | provider-reported; 1 of 1 attempts valued |

## Where the time went

Elapsed not observed (as of 2026-12-02T21:10:31.661Z); elapsed is the run's window and phase figures below are interval unions. Peak concurrency 8.

- **summed work (overlapping; not elapsed):** 4h 09m, each closed work interval counted in full

- **By phase (union, counted once):** work 1h 37m, wait 1h 02m, queue 1m 14s, integration 39m 08s, examination 11m 32s, setup 13.1s, startup 34.0s, verification 33m 10s
- **Wait by blocker kind:** strand 31m 01s, parent_slot 40m 08s, job 39m 21s
- **Unattributed:** not observed. **Ambiguous (open or incomplete, in no union):** 2h 04m
- **Endings:** integrated 3, merged 21, integration conflict 0, verification failed 0, failed 0, deferred 0, examination stopped 2, examination skipped 0, other 0

Observed chain (not a claim about a faster schedule): covers 2h 02m of not observed, coverage not observed, incomplete (capacity wait: unattributed); 0 ambiguous step(s).

1. node_01M8W2FR03QK7TQDJG4WD6221J integration 2026-12-02T21:02:16.080Z to 2026-12-02T21:10:27.686Z (8m 12s, via end)
1. node_01M8W2FR03QK7TQDJG4WD6221J work 2026-12-02T20:58:55.229Z to 2026-12-02T21:02:15.584Z (3m 20s, via work)
1. node_01M8W2FR03QK7TQDJG4WD6221J startup 2026-12-02T20:58:54.394Z to 2026-12-02T20:58:55.228Z (0.8s, via attempt)
1. node_01M8W2FR03QK7TQDJG4WD6221J wait 2026-12-02T20:58:54.230Z to 2026-12-02T20:58:54.394Z (0.2s, via attempt)
1. node_01M8W2FR03QK7TQDJG4WD6221J integration 2026-12-02T20:50:55.614Z to 2026-12-02T20:58:53.441Z (7m 58s, via retry)
1. node_01M8W2FR03QK7TQDJG4WD6221J work 2026-12-02T20:37:02.072Z to 2026-12-02T20:50:55.155Z (13m 53s, via work)
1. node_01M8W2FR03QK7TQDJG4WD6221J startup 2026-12-02T20:37:01.155Z to 2026-12-02T20:37:02.071Z (0.9s, via attempt)
1. node_01M8W2FR03QK7TQDJG4WD6221J wait 2026-12-02T20:37:01.009Z to 2026-12-02T20:37:01.155Z (0.1s, via attempt)
1. node_01M8W2FR03QK7TQDJG4WD6221J integration 2026-12-02T20:29:09.686Z to 2026-12-02T20:37:00.139Z (7m 50s, via retry)
1. node_01M8W2FR03QK7TQDJG4WD6221J work 2026-12-02T19:38:49.525Z to 2026-12-02T20:29:09.222Z (50m 20s, via work)
1. node_01M8W2FR03QK7TQDJG4WD6221J startup 2026-12-02T19:38:47.892Z to 2026-12-02T19:38:49.524Z (1.6s, via attempt)
1. node_01M8W2FR03QK7TQDJG4WD6221J wait 2026-12-02T19:07:47.237Z to 2026-12-02T19:38:47.892Z (31m 01s, via attempt)

## Delivery

21 work item(s) and 0 repair job(s) in 3 strand(s); 21 attempt(s), 10 helper call(s).

- **First-attempt success:** all jobs: 21/21 (100%), 0 unfinished; coverage complete
- **Excluding repair jobs:** jobs: 21/21 (100%), 0 unfinished
- **Outcomes:** landed 21; failed by none
- **Rework:** 0 attempt(s), each counted once
  - unknown cause: 0 attempt(s); input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed
- **First attempts:** input 20592316, output 279838 tokens (complete coverage: complete 21); estimated not observed, reported $10.71 (provider-reported)
- **All rework:** input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed

## Human verdict

A person's one-click verdict on whether the run worked. It is not a verification and says nothing about why.

- Verdict: **not rated**
- This program: 0 of 0 ended run(s) rated; 0 worked, 0 did not; positive share among rated n/a; 0 unrated.

## Review

- **Coverage:** 3 node(s) examined, 21 examined by strand, 0 landed unexamined, 0 skipped; 5 examination(s) (passed 2, findings_raised 3)
- **Dispositions:** 6 unique finding(s); latest unresolved 1, fixed 5; rulings none. fixed means the finding was not raised again; upheld means the arbiter agreed. Neither is independently established truth.
- **Overhead by role (apart from repairs):**
  - examiner: 5 call(s); input 3270538, output 8679 tokens (partial coverage: partial 5); estimated not observed, reported not observed; 5 unpriced
  - answerer: 0 call(s); input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed
  - arbiter: 0 call(s); input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed
  - plan review: 5 call(s); input 1731174, output 8100 tokens (partial coverage: partial 5); estimated not observed, reported not observed; 5 unpriced
- **Repairs caused by review:** 2 attempt(s); input 5393086, output 12260 tokens (partial coverage: partial 2); estimated not observed, reported $1.56 (provider-reported)
- **Linkage:** findings linked 5, unresolved 1; 0 helper call(s) unlinked; 0 repair(s) without findings

## Machine

- **Lifetime:** not observed (coverage unknown; 0 observed ending(s), 0 runner-only ending(s); last machine ending not observed, last runner ending not observed; 1 attempt(s) without an observed end; gaps between attempts 0.0s)
  - attempt 1 (dispatch): machine end unobserved, runner not ended
- **Instance:** $0.94 for 7619s (runner-metered 7619s), runner-metered seconds; machine end unobserved (lower bound) (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2; unknown)
- **Volume:** $0.02 for 7620.762s, open (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2)
- **Total:** $0.96 (Instance: 7619 s from runner-metered seconds; machine end unobserved (lower bound) at 0.44352 USD/h (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2); volume: 7620.762 s from request to asOf (not yet deleted) at 0.010958904109589041 USD/h (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2).)
- **Recorded spend:** {"estimatedUsd":10.907493698630137,"ceilingSeconds":86400,"meteredUsd":0.9618541028919331,"meteredSeconds":7619}; computed $0.96 against metered $0.96 over 7619s (computedUsd prices instance and volume together over spend.meteredSeconds, as meteredUsd does; the components above use each one's own observed lifetime.)
- **Occupancy:** coverage partial; busy 0.0s at least, idle not claimed (No attempt has an observed machine end (terminatedAt), so idle time is not claimed; busy time is observed busy time, at least.), provisioning 2m 10s, setup 7.011s; peak 0 concurrent occupant(s)
- **Per-node shares:** none. No attempt has an observed machine end (terminatedAt), so cost cannot be apportioned to nodes. Each observed-closed attempt costs its observed machine lifetime (terminatedAt - startedAt) at the instance rate, split by occupied time within that same window (concurrent occupants share each moment equally). The cost of attempts without an observed machine end (open, or machine end unobserved) is never apportioned and is listed per attempt, together with unoccupied time within closed attempts and the whole volume, as unapportioned.

## Request evidence

Per-request ledgers are stored as artifacts. Fetch one through the authorized download route:
operation `artifact.createDownloadUrl`, `POST .../artifacts/{artifactId}/download-url`.

| Attempt | Artifacts | Ids |
|---|---|---|
| node_01M8W2FP6YQCXS1FFKQV2XHQ3F work #1 | 19 | art_01M8W2HR3XV1NC6PT93B95G491, art_01M8W2M596FJ2B2WBTXS3JNVME, art_01M8W2P1X0REHH4N5569CEZQZG, art_01M8W2QZ5YXBRBCWYVADC17VDE, art_01M8W2T9NWMHGR5WKMBBFNERJA, art_01M8W2WHNEVKZ34DSK8M6HET2Q, art_01M8W2YJEGHZBVR5ZG68TAV55E, art_01M8W3144Y0KRKBAJHFC5QN595, art_01M8W33PK63T0SYJJ270BKM442, art_01M8W35P33BGJJDWGJNHXKJPD9, art_01M8W37H7MBQSE5G96913DRG6B, art_01M8W3A941BYWG9AFTYX98DYVT, art_01M8W3C562AHZVPQBHADVGF59S, art_01M8W3EVKMC5B6VGXM0M59XW07, art_01M8W3HA8BREJNNATX5P1TXKDR, art_01M8W3KE35K8ENP06PB76T55F3, art_01M8W3P5ZRA58NBMMZ4Q6GAJE7, art_01M8W3R60W8A8M297C22YBK0W7, art_01M8W3T0B3QRFTS44KGWVBBZG8 |
| node_01M8W2FP6YQCXS1FFKQV2XHQ3F examine #1 | 1 | art_01M8W2NWWYQ8XBP54D2A29YF3D |
| node_01M8W2FP6YQCXS1FFKQV2XHQ3F examine #1 | 1 | art_01M8W2RWWPPA44BFV685KT5J57 |
| node_01M8W2FP6YQCXS1FFKQV2XHQ3F examine #1 | 1 | art_01M8W48EFEW6FW6F200XKYZRM8 |
| node_01M8W2FR03QK7TQDJG4WD6221J work #1 | 39 | art_01M8W4AECD9QZ81T2FDRW5BFN4, art_01M8W4D4YVC8J052ACHQC0K2KT, art_01M8W4FWVDBNAZ5JP5YJEF4SVX, art_01M8W4J9CS02Z2XFW2C34GVNDZ, art_01M8W4P9XZB8FF01EADDK7S208, art_01M8W4S1TG30XYV6R37Z8MPT6T, art_01M8W4TZT0K5VWDAE9FYA57BHS, art_01M8W4X3750199DTXDFF07SYH8, art_01M8W4ZEX3E3RTMGRF7KEQ6179, art_01M8W526SM9AC48PK4EJKFTWRC, art_01M8W54YPAY18DM37QMKTVK7AG, art_01M8W57FBXCZ99A6G15WKK1SP5, art_01M8W59H5QRYWTXTV2AK6Z9N3E, art_01M8W5C9293GPZTJ263040N6SA, art_01M8W5EB4WDBR22HZ5W490JAGH, art_01M8W5GVHS7B1BBXM42KSARPQP, art_01M8W5KH7JZHVKKVHRXH2K63HV, art_01M8W5NE1APG15DBVSQH8JJ7G2, art_01M8W5R5XR98G48ARWTZTXHWNH, art_01M8W5TDZVZGT5QAC065ZBBT8P, art_01M8W5WRDAK21JVXXK7BWF4887, art_01M8W5Z1FWZ5BRRW244X4DBXSR, art_01M8W61AWVZV8QZAV6E0FQ5MFK, art_01M8W63G3YG1WWB6Z1C4M2SMG7, art_01M8W65XCC5FXACS7XX1SQWXY0, art_01M8W68N8X2JFGHNSVWKNYNDR0, art_01M8W6B59BHRNQGS728SNDXV9C, art_01M8W6D3T9PYQK651FYEEMTGR2, art_01M8W6F2BCFF9J3S47SN159DFD, art_01M8W6HS8ZGDGFQ2R32F9BKSZ0, art_01M8W6KMTX1S73R61B552SCY7V, art_01M8W6PCQE2BSXKVZ23Y23GXRD, art_01M8W6RQ0X1V1Z4XHH5TKNFHJB, art_01M8W6TZ70QCWDV09YR7AQ6Q2X, art_01M8W6XQ3FR68264ATPKSEET2F, art_01M8W6ZKS5C2SVJCHAMJP9CVR2, art_01M8W729K1Z7D0R30088ASWPAM, art_01M8W74D4MZGFNJ0GSA4K0JCAX, art_01M8W74QYMR73SXDKA46YG9D22 |
| node_01M8W2FR03QK7TQDJG4WD6221J examine #1 | 2 | art_01M8W4JZ952J674MXD4T02K87W, art_01M8W4JZR77HMAZ5M7QMZT5TRA |
| node_01M8W2FR03QK7TQDJG4WD6221J examine #1 | 2 | art_01M8W4R9Q3T38TFZRYZ9RNC9GN, art_01M8W4RA2Y46GHTB3R8XH0ZVDE |
| node_01M8W2FR03QK7TQDJG4WD6221J examine #1 | 2 | art_01M8W7K29H130X3KJ7ZVSXYHA4, art_01M8W7K2RYVC5NDWQ96SFQXPWN |
| node_01M8W2FR03QK7TQDJG4WD6221J work #2 | 11 | art_01M8W7NMKJNDNEXVEEW84DZR12, art_01M8W7QQQ0Z6R0B606CV9CH3VZ, art_01M8W7SWCJRCKFB5QW135S0VH7, art_01M8W7WA6HN4RG31FBVZC9PGTT, art_01M8W7Z232DM84GBYQQ1PY0TWT, art_01M8W81SZKV9AG1V44E6TFJ13W, art_01M8W849FVAHV3QGH3BZBK9YXQ, art_01M8W86CF4BTTGK1D9VVXCM2TD, art_01M8W894BPCKVDPVM0R6TQNM59, art_01M8W8B686T6NN98WA17M4C711, art_01M8W8CK8G9NTDRHKVWJ434N5C |
| node_01M8W2FR03QK7TQDJG4WD6221J examine #1 | 2 | art_01M8W8V4TY4VV3TV3PKPJYYWEQ, art_01M8W8V59ECX19A6KB7FK3WX90 |
| node_01M8W2FR03QK7TQDJG4WD6221J work #3 | 3 | art_01M8W8XQZHTFVJ5CCD29J5RHH8, art_01M8W8ZT5F4NDBJQDBT6BJT89C, art_01M8W91BRTAF6MFX0ZC9KGD2MQ |
| node_01M8W2FR03QK7TQDJG4WD6221J examine #1 | 2 | art_01M8W9G9H2CB523V459W5CPN6X, art_01M8W9GA0NAG04WH65GX67H21N |
| node_01M8W2FRAMAMHYWEFF0FT60FK2 work #1 | 23 | art_01M8W2JHE55QGPG5FD32RX8RTW, art_01M8W2N9APSHVX2MDS93CFCC7P, art_01M8W2QTKS9910DNAR72ZWYRX9, art_01M8W2SVT9R4EYF3J0K5CCWM57, art_01M8W2WKPVNZSJW7VD00D8VB5J, art_01M8W2YRBH05PCA1GRXSHPZ0W5, art_01M8W3166E0G834WJCNQJD8TD4, art_01M8W33Y2YTVYB0Q0DT025ANE3, art_01M8W36NZHZTD4KHM86DVV8N3G, art_01M8W39DW2709PWMY3DM9YCMXA, art_01M8W3BWDPGVHF2PMC5R41PV3H, art_01M8W3E0BKYZXT28TFJN9MDRHA, art_01M8W3GR85E6VEP7PBC5PZ80M2, art_01M8W3K10FJF7KGRX17JACRP9G, art_01M8W3NAQP0YE8Z2VQP0TERR1F, art_01M8W3R2M610H7AJMEPFD6R3GF, art_01M8W3SXR16C9VDEH60SWFF01R, art_01M8W3WN3V9DVFVAATMEV1GR9H, art_01M8W3Z2V4V164QBNJMXBDMC0M, art_01M8W417KCB2NZA8P0JKYZ4XNC, art_01M8W43ZFVH0D5GQBAW2BGJ0AN, art_01M8W45YKHGY0V57WRW2K2H8V8, art_01M8W4681ANSEBW3HX507NZEQV |
| node_01M8W2FRAMAMHYWEFF0FT60FK2 examine #1 | 2 | art_01M8W2KBS9V8CYS30WVAHXGY18, art_01M8W2KC6F84X4PRWCMZXVHNE5 |
| node_01M8W2FRAMAMHYWEFF0FT60FK2 examine #1 | 1 | art_01M8W4NCFF1SYHFDXKG4H6V2FE |
| node_01M8W2KW2CANE1TM8WQQKFDK8R work #1 | 4 | art_01M8W2PNQJ0S80DKNWVMT3EHP3, art_01M8W2Y04RHP6B9HQ39GEXR87R, art_01M8W379D5XMN6G77651M812TW, art_01M8W3H258QAPJ352V4TXWF3ET |
| node_01M8W2M11Z7TFWDBK5NWG8TN8G work #1 | 3 | art_01M8W2PV4TPSD6506DS04CPNKY, art_01M8W2X87F8BRDC6NCHBVH896N, art_01M8W386Q029WRSTKXC3D4Z4ER |
| node_01M8W2M6V90GBNQ0R807RQPGE0 work #1 | 4 | art_01M8W3B1V624B4452BENGHN696, art_01M8W3K9GW3AC1KNKX3PB3JD02, art_01M8W3SPKB0XCAGTJVP99041DH, art_01M8W45MYNXSFKKZHF2R2R7B1N |
| node_01M8W2SFB9YJ9G5TG0A45NPK7F work #1 | 4 | art_01M8W2VGCJN7JNW8SH1A69EJN6, art_01M8W2Y46C9TPY3CAN08PH7EF4, art_01M8W301GK2GAR0BYQK259EF83, art_01M8W303WHE855Q7AV64A67M7V |
| node_01M8W2ST0TR34WM5JX5J4SDHRF work #1 | 2 | art_01M8W3231KKJVS1WDQEPB2ZKZD, art_01M8W33KDPASH7E223QDEJ9QJX |
| node_01M8W2T249FF9PSQHGVYFXNRN4 work #1 | 2 | art_01M8W328DK24PS7359TTPAP941, art_01M8W33VS96HA67AZ999JN2VAH |
| node_01M8W2T7YM7H485J92WCDR09MZ work #1 | 2 | art_01M8W35HDM7S6BYKDQD0P4YHR9, art_01M8W35J49AV8QSD5A5KPT03MV |
| node_01M8W2TH71NWQERBQVHX1VEDJQ work #1 | 2 | art_01M8W362C725KBM1B5FE0W88Z1, art_01M8W36VTPMJHRPK8729AX5P6M |
| node_01M8W2TS6NN8RWWYVZPWS1KEMT work #1 | 2 | art_01M8W381JYVBSNR7N5TCK3WPF2, art_01M8W38J25M6N0JRCK7V43HJ2Z |
| node_01M8W2V08PZA103EAH1FNTM8ZF work #1 | 4 | art_01M8W3AJAA1FMVPGFW2VB6B6SG, art_01M8W3D81GBZZ6WNACN33RGYV3, art_01M8W3S707C7H34G67HG29C5S4, art_01M8W3S9H6SGAWJ7QZCA1H67TH |
| node_01M8W4SDTES7C0P59WBA14ZM87 work #1 | 9 | art_01M8W4VMT0DMH86A9NSS1KXGAR, art_01M8W4Y1SMS0MKE6N8RM99J6T7, art_01M8W500GMXFR0E9EBW1W40MPK, art_01M8W52M97G6FTGT41PWWYM4DJ, art_01M8W54F5358HHTVKY4FV6DZM9, art_01M8W5G3AYMH6YS38XXBF08CEQ, art_01M8W5J6AY6M0WWZ352J30HC24, art_01M8W5WSPQJDPRVP6M6ETXH42J, art_01M8W5WZ4H9Z80V9PG5R0EXPT1 |
| node_01M8W4SYRZPH20D4GN8ZTDWTAR work #1 | 6 | art_01M8W5Z87GPPMNJNQ3MX1HW2RD, art_01M8W61M72GHYZTPVNTCGH2CT7, art_01M8W63KXYV9BXWBR80ZKRDHKA, art_01M8W666PMV2K6YFC72SKE5XWE, art_01M8W68D931KN538ADSEAM4F7N, art_01M8W698D89GTB02P7S6E0KGBQ |
| node_01M8W4T7GV52ZK7GTKBW6RM0QS work #1 | 4 | art_01M8W5Z1RWDKRRMMSWV5BZ8DHZ, art_01M8W6146D2HP1WQ62XWR4X12Y, art_01M8W635MNMBAJ185HC8867689, art_01M8W63BH0FBVH9RG0XXG6SXGS |
| node_01M8W4TF17R7QTFYBNP7R39NPX work #1 | 3 | art_01M8W659TYXQ5QEQ8CZNPKSXAB, art_01M8W674VAA8G14BE05SPZDTM4, art_01M8W6754ZE7J6MHF3FWNF6QNJ |
| node_01M8W4TPPF0NSGKGYKD3B44658 work #1 | 3 | art_01M8W69RP59G04FFSXN2RMPS53, art_01M8W6BQ6WK2KDVN2Y71QYECZD, art_01M8W6D0PCR3KMM7S71QZRGC74 |
| node_01M8W4TYRQ3ZKK0S9FHCKAGEH6 work #1 | 3 | art_01M8W6B8EKJRBA02Y8DWCCD2GE, art_01M8W6DSHM7B22RHQPBV3JRCCW, art_01M8W6E6WNZFPRM5XKZ780YCGD |
| node_01M8W4V8QMVNCK8VAX15YKEFGN work #1 | 6 | art_01M8W6G4TRFTSP1F60ZBQMJGHH, art_01M8W6JVJY5B44V53VMPXXC8EM, art_01M8W6NKFDM9ZYJT6D7AEMJ6F0, art_01M8W6QE9J8J9MJ8KYFWX10D5F, art_01M8W6T5Z1A4Q19NY9NPQQJZZD, art_01M8W74084FX7EPXJBSTK5GD5Q |
| node_01M8W7M9RGN6WS5VVKNX1CQTVB work #1 | 3 | art_01M8W7PX9HB04VS86ZQ61BMGF9, art_01M8W7RXHFFND220Q8AD8WZW6Y, art_01M8W7SRYCE4TRK590F0BBBPKV |
| node_01M8W7MEQRXP73GG8RBAQG67XD work #1 | 1 | art_01M8W7NGRF96JXW00F4MG2D3WC |
| node_01M8W7MSFK7XX1C33F4ZH52EBE work #1 | 4 | art_01M8W7VYZCJJQ7WSKR0PSTCE13, art_01M8W7Y87JTHXCX5K1CT1XDGCE, art_01M8W808FW935HDX5XQCFZE7DW, art_01M8W8C28DNBEGWHYNE35HPF1X |
| node_01M8W8VWFJTP6FN0PD4W82FAH7 work #1 | 3 | art_01M8W8YPA2FMVRYQAD4ZFTPJRQ, art_01M8W90QZH3ZGEFSXGST4A381D, art_01M8W90WT26QB9EF8QGCCYHB4S |
| node_01M8W27WCRHEVF0VDEAR08674H root #1 | 96 | art_01M8W2DTYBRZ4Q15EXADRHNYN3, art_01M8W2FQHPS5ZSDDDYAV9H4HVN, art_01M8W2HM55SJQP5SJX7VA47C0H, art_01M8W2M5TRMEM2SDPCCGSPPFS3, art_01M8W2PVAK7A8NJMPX88M3GQED, art_01M8W2RRAAFEFH2JB22ZW7AC72, art_01M8W2VG6TWQNCGN3MZC1D050T, art_01M8W2XS795HDB0TT596BKY0FZ, art_01M8W302PB5NF6V3V2EKYBVW1Z, art_01M8W32TJXS7F4QBK8D0TEF1F9, art_01M8W34R3B266C7ZHSAG88V05P, art_01M8W37D2ENZ2XBMQWAAE9N9WB, art_01M8W39Z8YP6YP24353JD7Z6N1, art_01M8W3BZJ1SATN64MKFGPFSEGF, art_01M8W3EQEJJZB6TKVNB7NF37BR, art_01M8W3GZ3QYTX92HDBBXN7HW76, art_01M8W3K9Y54RQJWF02B2105XBE, art_01M8W3P1TQ77ADXMR6QHQYSFEP, art_01M8W3QXZB0NXB8MGKVAQSPJQT, art_01M8W3TMADE1PVXYZ64SRRV2FF, art_01M8W3X54CFCVKRVRZSJZH3SDE, art_01M8W3Z6SQ9WXZC3WK3615DT1K, art_01M8W41YP87JBTF5R10MFHEZCH, art_01M8W443ZJPTW0AHFHVYYTTBQ7, art_01M8W46H5T7GCTY5F9QBV8WKVW, art_01M8W48KNPHRNGTY3DW5YW2MYV, art_01M8W4B3NE2EBTM7JJGAK6109Q, art_01M8W4DSTNY6Q6PRYAFEECX9NE, art_01M8W4FP5008GZXEQFDSQCX1HQ, art_01M8W4JE1H43YM7QX6HDBZNMV0, art_01M8W4MRNYBPNTY5NQ61N6YVXC, art_01M8W4Q0H7GA4KZB0NX2EHMBXT, art_01M8W4RZJNFQ1SJE9QATYCCW3N, art_01M8W4VK0VHKNM50WJMADPAQ7Y, art_01M8W4Y5RGBDJENN9SJNDS6WP0, art_01M8W505GBE0TKF3AW2Y2QPSTG, art_01M8W52XCWFEF6CYTTWFWK2DXG, art_01M8W553P3MPQZ5ZBJBDG5Q019, art_01M8W57FWF8Z1EW6JFHP9DXZJ5, art_01M8W5A7S1G9KDVM2ERHPYVZHT, art_01M8W5CZNKXBDYKAQH38RZQB8W, art_01M8W5FG0KS432CVZWYR5FNBCK, art_01M8W5HJ5AG040CN9PBY8PXXTQ, art_01M8W5MA1S8PCDAKE0BJ25RE6N, art_01M8W5PCXWN6APXRJ343B7JPBY, art_01M8W5RWHA3T1BYBVBYG2RC8ED, art_01M8W5VM2DYGNPDV4VSGSCSYV3, art_01M8W5XF0VNVRN1TA68ZVSSBBW, art_01M8W606XC3G2SSQAX03FV4MNC, art_01M8W62G0JZRDQJ7GYS5VJGRYC, art_01M8W64SCVCDZSZJH94HGGDJYM, art_01M8W67H9CR7BAP54YMZY0ZWSR, art_01M8W69DWWD3H40RXQ1XCM6EGJ, art_01M8W6C3S80WY1T5RJ9H17VWMG, art_01M8W6EK391ERGJN01G0J6T61J, art_01M8W6GP8P2E6TVHQ2WET89HSS, art_01M8W6KE58EMGAPMTD2C8E7Z5P, art_01M8W6NH03T5WND3FKMPWJ86R8, art_01M8W6R0MXGHMCQQSWKQ2CMM8W, art_01M8W6TR5BD8BAMXV2HQQVMQ06, art_01M8W6WK4D8RPB9A0TPTRD3MRP, art_01M8W6ZB0WZQ51KYV6A6R7BB9J, art_01M8W71N24DVQ6TXCN43WK6CF6, art_01M8W73XGE9DD9HK3S2HAH8MNX, art_01M8W76NCX6XCQ5D7EQS6YRDC8, art_01M8W78KXM009N8HHDMVMTGJGB, art_01M8W7B7WJBHMT63SBJ2CFY90B, art_01M8W7DT2GXP4S04A9M45N9D4T, art_01M8W7FTC742R57YTFVPMQ6X3D, art_01M8W7JJ8QFH40ECFFPMPK16RP, art_01M8W7MQYNF9G2D7NA672TZ99T, art_01M8W7Q4RFDX3C84GDAVE26WDG, art_01M8W7SWMZM9G69W8VNT9K1CHJ, art_01M8W7WMHHFNP2TVV14F6D5R0B, art_01M8W7Z49XWWRF0V60YR9V3H2H, art_01M8W8171DJ4X6SCZ4SR0PFM9S, art_01M8W83YXKTZJKYCSANECAHFWG, art_01M8W8617731CM6MMWEZ3AX1H9, art_01M8W88HD3EWYPDR2EAXAFGTV0, art_01M8W8B99MSZPDJ2PNBNNR3WT7, art_01M8W8B9HD33Q07GWP4P7AZY0A, art_01M8W8E16DMJD5Q8QVAQRE0CCX, art_01M8W8GFGRHBD2F41XZJ8JM8EF, art_01M8W8JKNSNA8A6B0MM9RPPRAY, art_01M8W8NBJBS69X65V3BX4PJNXB, art_01M8W8QCDEK731YR7C67ENMBFY, art_01M8W8SY1YVH371W6WQ065RMKD, art_01M8W8WKJJQ5APE7SAMPGN0D25, art_01M8W8YGHGH3QK8TH443R2T3DZ, art_01M8W918E2J9TCJ693EX07T9H5, art_01M8W93FGP1ZB44B3EKEVHKAW0, art_01M8W95TXNTC2R1PFWCMVQJYQ7, art_01M8W98JT5BQDJP7PYV13N6C58, art_01M8W9BAPQKJ10WG40Z5846X0Q, art_01M8W9DVV3MWAS9C84Z425ZQJG, art_01M8W9FX6ABPC4ZZS49PCKK1EX |

## Definitions

- **Active seconds** (`active_seconds`): Seconds during which something was executing for the run, as recorded by the control plane. Idle gaps are excluded. Denominator: Runs with recorded activity intervals.
- **Agent time** (`agent_time`): Harness execution time of an agent, from its start to its end. It excludes verification, queueing and integration. Denominator: Agents with both a recorded start and end.
- **API-equivalent estimate** (`api_equivalent_estimate`): An estimate of what the measured tokens would cost at a price table's list rates. It is an estimate from a price table, not a bill, and subscription or negotiated pricing may differ. Denominator: Attempts with a price-table entry for their model and measured tokens; others are unpriced.
- **Combined estimate** (`combined_estimate`): The model estimate plus the machine estimate. It is a lower bound when either part is incomplete. Denominator: Runs with both parts measured count fully; the rest are listed as incomplete.
- **Completion lead time** (`completion_lead_time`): Time from a story or goal being planned to its work being delivered, as recorded on a completion checkpoint. Denominator: Completion checkpoints whose members all have recorded times.
- **Coverage** (`coverage`): How completely an attempt's resources were observed: complete, partial, unknown, legacy (route figures only) or missing. Missing evidence is never shown as zero. Denominator: All attempts in the selected population, tallied by coverage class.
- **Delivered outcomes** (`delivered_outcomes`): Jobs whose work was verified and integrated, counted once each however many attempts it took. Denominator: All jobs in the selected population, delivered or not.
- **Elapsed completion time** (`elapsed_completion_time`): Wall-clock time from the start of the run or story to its completion, measured on the clock; overlapping work is counted once. Denominator: Completed runs or stories only; unfinished ones are excluded and counted in the sample size.
- **Examination time** (`examination_time`): Time examiners and the helper routes serving them (answering, arbitrating) spent on examinations of the work. Denominator: Examination routes with a recorded start and end.
- **Examiner dispositions** (`examiner_dispositions`): How examiners' findings were resolved: upheld, rejected, fixed or still open. Denominator: Findings raised in the selected population.
- **First-attempt success** (`first_attempt_success`): Delivered jobs whose first attempt (attempt 1) was verified and integrated without a later attempt. Association with rework is not causation. Denominator: Jobs that reached a terminal state in the selected population; jobs still running are not counted.
- **Human verdict** (`human_verdict`): The person's binary verdict on whether a run worked, captured with its attribution. It is separate from deterministic verification and does not change recorded outcomes. Denominator: Runs that received a verdict; unrated runs have none.
- **Infrastructure estimate** (`infrastructure_estimate`): An estimate of the machine expense of runs executed on Nightshift-provisioned machines, from their utilization and a rate table. Denominator: Runs with a machine report; local runs have none and are absent, not zero.
- **Integration time** (`integration_time`): Time spent integrating verified work onto its target branch, after verification passed. Denominator: Integrated jobs with recorded integration intervals.
- **Provider-reported cost** (`provider_reported_estimate`): The dollar figure the provider or harness itself reported, kept apart from the price-table estimate and never summed with it. It is an estimate of spend, not an invoice. Denominator: Attempts whose harness reported a cost; others are unpriced.
- **Queue time** (`queue_time`): Time verification requests waited for the verification queue before they started running. Denominator: Verifications in the selected population that recorded a queue phase.
- **Rating coverage** (`rating_coverage`): The share of completed runs that carry a human verdict. Denominator: Completed runs in the selected population.
- **Review overhead** (`review_overhead`): Resources and time spent by examination and arbitration routes, shown beside the work they reviewed. It is not a measure of review quality. Denominator: Helper routes in the selected population compared with all routes.
- **Rework attempts** (`rework_attempts`): Attempts made after a node's first attempt: escalations and retries of the same node's work. Association with other factors is not proof of causation. Denominator: Attempts of jobs in the selected population; the first attempt of each job is not rework.
- **Rework by cause** (`rework_by_cause`): Rework attempts grouped by the cause recorded when the attempt was made (for example verification failure or examiner finding). An attempt with several causes appears under each. Denominator: Rework attempts with a recorded cause; those without one are counted as unattributed.
- **Run completion time** (`run_completion_time`): Time from a run's start to its completion, measured on the clock. Denominator: Runs that completed.
- **Sample size** (`sample_size`): How many rows matched a filter and how many there were in all, so a figure is read against its population. Denominator: Matched rows out of all rows before filtering.
- **Settlement time** (`settlement_time`): Time from an attempt's start until its node settled, including verification, queue and integration. It is longer than agent time. Denominator: Routing decisions that recorded a wall-clock figure.
- **Summed work time** (`summed_work_time`): The sum of every attempt's working time. It is not elapsed time: work overlaps, so the sum can exceed the clock time of the run. Denominator: Attempts with a recorded start and end; attempts without both add nothing and are counted as missing.
- **Cache-read tokens** (`tokens_cache_read`): Tokens served from the provider's prompt cache, where reported. Denominator: Attempts whose provider reports cache reads; others are not counted as zero.
- **Cache-write tokens** (`tokens_cache_write`): Tokens written to the provider's prompt cache, where reported. Denominator: Attempts whose provider reports cache writes; others are not counted as zero.
- **Input tokens** (`tokens_input`): Input tokens the provider reported, normalized to include cache reads and writes where the convention is known; an unknown convention is flagged and the raw figure kept. Denominator: Attempts with a measured input counter; attempts without one are counted in coverage, never as zero.
- **Output tokens** (`tokens_output`): Output tokens the provider reported for the attempts. Denominator: Attempts with a measured output counter; absent counters are not zero.
- **Reasoning tokens** (`tokens_reasoning`): Reasoning or thinking tokens, where the provider reports them apart from output. Denominator: Attempts whose provider reports reasoning tokens; others are not counted as zero.
- **Wait time** (`wait_time`): Time the run spent waiting rather than working: for a human, for capacity, or for a prerequisite, as recorded on the control plane. Denominator: Runs with recorded waiting intervals; absent intervals are unknown, not zero.
