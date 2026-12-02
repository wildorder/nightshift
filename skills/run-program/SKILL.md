---
name: run-program
description: Run a ratified Nightshift program from this session — by default with this session as the orchestrator, delegating each strand through the Nightshift MCP server and keeping the human in the loop as it goes; or, when asked to run it dark, unattended to a report. The step after plan-program. Use when someone says "run the program", "start the run", "kick off {id}", "run it dark", "resume the run", or asks how a run is going.
---

# Running a ratified program

The plan is ratified. There are two ways to run it, and **the default is the
one where the human can watch**:

- **Attended (default).** This session is the root orchestrator. It creates the
  run with `nightshift run {id} --attended`, attaches through the Nightshift MCP
  server, hands each strand to an orchestrator of its own with
  `strand.delegate`, and waits with `job.wait`, which comes back at least every
  minute with what every strand and job did meanwhile. You relay that, decide
  retries, and finish the run. The human sees the run as it happens and can
  interject.
- **Dark.** Only when the human says so ("run it dark", "run it unattended",
  "I'm going to bed"): `nightshift run {id}` starts a headless orchestrator of
  its own and returns hours later with a report. Nothing of it reaches this
  conversation until then.

## 0. Make sure it is Nightshift v1

`nightshift --help` must list `run`, `land`, `preflight` and `gates`. If it does not,
the `nightshift` on the PATH is an older tool of the same name: stop and say so.

## 1. Before starting

Check, and say what you find, without fixing anything the human did not ask for:

- **The plan is READY.** `nightshift plan check {id}` says `READY` against the
  plane's latest version of the draft; no plan file need exist in any repository.
  `nightshift run` ratifies it if it is not ratified yet, or was edited since:
  asking to run a plan is approving it. It also
  makes and pushes the program branch when it is absent; you do not create or
  check out a branch.
- **Prerequisites.** `nightshift run` checks every one where the work runs, once
  for the run; `nightshift preflight {id}` shows the same ahead of time. An
  unmet prerequisite that a *first* strand needs stops the run before it starts;
  one that only a later strand or a verification step needs does not: the work
  carries on a provisional line and the checks that need it are deferred until
  the human is back. Say which kind each unmet one is.
- **Cost, in plain numbers.** `maxConcurrency` from the merged contract times
  the verification's cost is what this machine will do at once: with a setup of
  `npm ci`, a gate of build + typecheck + lint + test and `maxConcurrency` 2,
  expect up to two installs and two full gates running together.
- **Setup and baseline.** Use the repository's declared setup and runtimes.
  Remote runs prepare and check the actual remote environment; they do not need
  a laptop gate audit or a parity certificate. A failed baseline check is
  reported to agents, not a reason to require a separate repair strand.
  `nightshift gates {id}` is an optional diagnostic, not a prerequisite.
  Required verification still decides whether a candidate may integrate.

## 2. Attended: this session orchestrates

1. `nightshift run {id} --attended` creates the run and prints its id. It runs
   preflight first and stops with remediations if a first strand's prerequisite
   is unmet. The baseline runs the configured checks once; expect their usual
   duration.
2. `run.attach { runId, model: "<the model you are>" }`. Read any baseline
   failures as context for the work. A red baseline does not hold every strand
   or mandate a special repair job.
3. `strand.delegate { strandId }` for **every** strand, at once. You name the
   strand and nothing else: its orchestrator is handed its plan section
   verbatim, the human's decisions that touch it, and where the plan expects
   the other strands' work. Nightshift holds a strand until what it depends on has succeeded, so
   do not sequence them yourself. The root may also use plain `delegate` for
   bounded supporting work, including setup or baseline fixes. This does not
   replace the ratified strands or widen the program's authority.
   A strand an earlier run of this same plan already finished, whose work is
   on the program branch, is **carried over**: `run.attach` names it, it counts
   as succeeded, and `strand.delegate` refuses it as `strand_carried`. That is
   not a failure; leave it and delegate the rest.
4. Loop on `job.wait { jobIds }` over the strands still in flight. **Every
   return carries `Meanwhile:`, the lines since the last one** — strands
   starting, their orchestrators' own notes on how they divided the work and
   why, jobs landing, verification failing, retries, a tool-call count as a
   heartbeat. After each wait, tell the human what changed **in a sentence or
   three, in the plan's terms**: which strand did what, what landed, what went
   wrong and what you are doing about it. Do not paste the lines; do not stay
   silent across waits either. When nothing changed but heartbeats, say so in
   five words or not at all. `run.activity` replays the whole run if the human
   asks what happened. Wait only with `job.wait`, never with a sleep in the
   shell: a shell sleep cannot be woken, so a strand that fails waits on you
   for as long as you sleep. A wait that returns with nothing settled is
   normal; call it again at once.
5. When a strand comes back failed, read why with `job.get`. Retry it
   (`job.retry`) when a second attempt from the current code can fix it — a
   conflict, a flaky check, a worker that gave up early — at most twice, and
   record the decision with `decision.record`. A strand that stays failed is
   **parked** with everything that depends on it; `strand.delegate` refuses
   those as `strand_blocked`. Leave them; let the rest finish.
   A worker that died or stopped without reporting has not lost its work:
   Nightshift resumes a session that ends its turn unreported, and a retry
   starts from what a dead attempt left. Do not save a worker's diff yourself,
   and do not write rules about foreground commands into a job's objective;
   the worker's brief already carries them.
6. A job that ends **deferred** is done for now, waiting on a human
   prerequisite, on the provisional line. Not a failure; nothing to retry.
7. When every strand has succeeded, is deferred, or is parked, **and no repair
   is still in flight**:
   `run.finish { outcome, reason }` — `succeeded` only if every strand did;
   `deferred` when nothing failed and some work waits; otherwise `failed`,
   naming what was parked. `succeeded` first runs the contract's **end gates**
   (section 2b); a long suite answers `outcome: verifying`, so call it again
   until it answers otherwise. Then read the report (section 4).

You do not write code during the run, and you do not touch the checkout: every
landing fast-forwards the branch it is on.

A project's line is the branch its work ships from (`main`, or a staging or
other branch the project names), and its programs start from it. When the run is
remote and the project has a line, work reaches the line whole or in part as it
lands: the run's published program branch is queued onto the line, and the run
never waits on it. For a line that ships, user-facing work of an unfinished
program stays unreachable (unrouted or behind a flag) until its program
completes. Promotion beyond the line is the project's own CI/CD, unless the
line names `line.promote` (for example `line: { branch: "staging", promote:
"main" }`): then Nightshift keeps one pull request open from the line to that
branch, its head the moving line branch. The team reviews it and merges it with a
merge commit (not squash or rebase), and protects the target so only the
promotion merges into it; Nightshift never merges it. The line is
itself a run: of a per-line program of kind `line` that the plane makes per
(project, line branch). The composer sits in the root orchestrator's seat and
composes each queued branch range onto the line candidate. A repair is an
ordinary engine repair job on the same machine, landing on the line candidate.
The line never stops for a repair: it reserves only the failing range's paths,
so ranges touching other paths keep composing, and a repair that exhausts its
budget parks its range. Every machine keeps its runner log as an artifact.
A verification made on the line is never landing evidence for a program run.
A protected line holds with its reason instead of looping.

A program may instead wait at the line's door. Its contract's `lineEntry: "hold"`
decides, or, when the contract states no `lineEntry`, the project's `line.entry`
in nightshift.config.json; flow when neither says. A held program publishes its
branch as usual but is not queued onto the line. `nightshift line accept` queues
it, `nightshift line discard` leaves it off for good (its branch is kept), and
only a person runs either. `nightshift line revert` asks the line's run to take
a program's work back out of the line, as a new commit and never a force-push.
Where that conflicts with later work, or the line's checks fail without it, a
line repair job repairs the line so the revert completes, and the line run's
report says what the repair changed. The reverted program then waits at the door
like a held one, and `nightshift line accept` brings it back. The line holds
only accepted work.

`nightshift line status` prints the line record (and the promotion pull request
when `line.promote` is set), then what waits at the
door, then the line program's runs with their machines and spend. The Studio lists the line apart from plan
programs; a line run's page and report read as compositions, parked ranges and
repairs.

### 2a. When a gate breaks

Read the failure and distinguish an environment problem from a defect in the
work. Ordinary authorized jobs may repair setup or a failing check as part of
their objective. Do not disable or weaken required checks merely to make a
candidate pass.

A root may optionally open a dedicated repair outside the planned strands:

```text
delegate {
  objective: "Fix the test failure: …",
  acceptance: ["npm run test passes on a fresh checkout", …],
  repair: {
    cause: "red_base" | "flaky",
    gates: ["test"],
    decision: { context, alternatives, choice, rationale, reversibility }
  }
}
```

This explicit repair mechanism requires its decision and high-risk examination.
It is not required merely because the baseline is red or a check flaked. A
flake is reported; do not automatically add repair work for every flaky gate.
Any repair you do delegate must settle before finishing, like other work.

### 2b. When an end gate fails

A verification step declared `at: "end"` (an end-to-end suite, say) runs on
every job's checkout **never**: it runs once, on the program head, when you ask
`run.finish { outcome: "succeeded" }`, and again after each fix that lands.
Nightshift runs it; you read the answer.

- `outcome: "verifying"`: the gates are still running. Call `run.finish` again.
- Refused `end_gates_failed`: the refusal names each failing step with the
  tail of its log. Read it as you would a job's failed verification, then
  `delegate` an ordinary job whose objective is the failure and whose
  acceptance is that the gate's command exits 0 — not a `repair`: the gate is
  right, the work is not. Wait for it to land, then `run.finish` again.
- The run ends `deferred` when an end gate waits on a human prerequisite.

A head that already passed its end gates is not checked twice: finishing again
with nothing landed answers from the record.

## 3. Dark: nightshift runs it alone

Only when asked. `nightshift run {id}` blocks until the run ends, minutes to
hours, so start it as a **background command** of this session (the Bash tool's
`run_in_background`), which keeps its output and tells you when it exits. Say
the run id (the output's first line), where the report will be, and that this
machine must stay awake. `--harness` and `--model` choose the headless
orchestrator. When the human asks how it is going, read the output so far and
answer in strands, not jobs.

**After a failed run.** Fix what stopped it, then start a new run of the same
plan: `nightshift run {id}` (or `--remote`). The strands that succeeded before
are carried over, as long as the plan has not changed and their work is still
on the program branch, and only the rest is built. Say which strands were carried; the
command prints them after the run id.

## 4. When it ends

`docs/programs/` in this skill means the project's programs directory: `programsDirectory` in `nightshift.config.json`, or `docs/programs` when it names none.

Attended: `run.finish` ends the run and publishes the planned run's
`docs/programs/{id}/` (plan, contract, conversation and report) onto the program
branch; read the report. Dark: you are notified when the command exits. `nightshift run` exits 0 when every strand succeeded, 3 when nothing failed but
some work is deferred, 1 otherwise, and a finished planned run always publishes
`docs/programs/{id}/` (plan, contract, conversation, report) onto the program
branch. Read the report and give the human the shape of
it, in this order:

1. The one line: succeeded, deferred, or failed, and how many strands each way.
   For a remote run, then whether **GitHub has the work**. A report that opens
   with **NOT ON GITHUB** has not delivered, whatever its strands did: say so
   first, with the cause it names (often a permission the Nightshift GitHub App
   lacks, such as Workflows for a change under `.github/workflows/`), and that
   `nightshift land {id}` publishes every held landing from the run's stored
   bundles once the human has fixed it. No machine is needed and nothing is lost.
   Where the project has a line, relay where the run's work reached it (whole or
   in part, and what is queued or parked); do not open a pull request. For a
   held program, relay that its work is waiting at the door, not on the line,
   and that `nightshift line accept` queues it.
2. Every **arbiter ruling**, before anything else: an agent decided a disputed
   finding, the work moved on because of it, and the human has the last word.
   Name the finding, the ruling and why, and say how to reverse it:
   `nightshift ruling reverse {id} <decisionId> --reason "…"`. Say plainly that
   reversing one records their decision and changes nothing else: correcting the
   work under it is a new plan (below).
3. Every **departure** from the plan's approach, strand by strand: that is the
   code telling the human the plan was wrong about something.
4. What was **parked**, what blocked it, and the reason on the strand that broke.
5. What is **deferred**, what it waits on, and the two commands to land it when
   the prerequisite is done: `nightshift preflight {id}`, then
   `nightshift land {id}`.
6. What the examiners found that did not stop anything (minor findings), and
   where the routes climbed or fell back: the report's per-job lines.
7. Where the **verification time** went (the report's *Verification time*
   table under Gate health): the steps that took the night, forecast against
   actual when a forecast was recorded, and the recommendations priced with
   the run's real durations. Say the top one or two in time saved, with the
   edit when there is one; the human decides whether to take it into the next
   plan.
7. The success criteria table and what it cost, saying which figures are
   estimates.
8. The **decision graph**: every decision the run recorded, with what was weighed
   against it and what it produced. Point out the close calls: two strong
   options, or a rejection reason that looks thin. Those are the ones worth the
   human's second look.

Then the human's choices, plainly: review the branch and merge it; do the
prerequisites and resume; re-plan (`/plan-program {id}` reads this report first
and starts from the departures and the parked strands); or **reverse a
decision** and correct it:

```text
nightshift decision reverse {id} <decisionId> --choice "<their choice>" --reason "<why>"
nightshift decision brief {id} <decisionId> --out <scratch>/brief.md
```

then `/plan-program` to plan the correction from the brief, with them.

## Pausing, cancelling and landing

A remote run can be stopped two ways, and they mean different things:

- `nightshift remote pause {id}` stops its machine and **keeps the run**. It still
  holds the program's one live run; `nightshift remote resume {id}` takes it up
  again from its snapshot (within seven days).
- `nightshift remote cancel {id}` **ends the run**, `cancelled`, once its machine
  has stopped. What it left unlanded is at GitHub, and the program's next
  `nightshift run {id}` continues it.

When the human changes their mind mid-run and the plan is revised and ratified
again, cancel the old run (or pause it: `nightshift run` cancels a paused run of
an earlier plan itself, and says so) and run the new plan. Never attach to an old
run to end it by hand.

`nightshift land {id}` is for a run that ended deferred. When the latest run is
remote and GitHub lacks some of its landings, land first asks the plane to
publish them from the run's stored bundles, waits for the publisher, and says
what GitHub has; it exits 1 while anything is still refused. For deferred checks, run preflight first;
land refuses while anything the deferred checks need is unmet, and touches
nothing if the checkout cannot be landed on. It runs the deferred checks over the
provisional commits in order, lands what passes on the program branch unchanged,
and on a check that fails records the failure and discards what was built on it,
saying so. Read the rewritten report to the human as above.

## What you must not do

- Edit the plan or the contract to get past a refusal.
- Mark a prerequisite satisfied by any means but its `verifyCommand` passing.
- Retry, cancel or "help" a job by hand while the run is up. The engine
  retries; the report explains.
- Summarise the report as "done" when it says deferred or parked, or when it
  says NOT ON GITHUB.
