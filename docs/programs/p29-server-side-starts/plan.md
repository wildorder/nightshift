# P29 — Server-side starts

## Overview

This program moves the start of a remote planned run from the laptop into the
control plane, and gives the Studio the person-only acts that surround it. Today
the owner's yes is carried out by `nightshift run --remote` on a machine that
holds a clone with push access: the CLI creates and pushes the program branch,
reads the base and the carried strands from local git, merges the repository's
`nightshift.config.json` under the plan version, ratifies, and only then asks the
plane to dispatch. Everything after dispatch is already laptop-free. Afterwards,
one authenticated request to the plane does all of it — ratify the named version,
make the program branch at GitHub, establish base and carry-over from GitHub,
check secrets, admit, dispatch — and the Studio's plan page becomes the place a
drafted plan is read, decided, ratified and run, from any signed-in device. The
CLI's `--remote` becomes one more caller of the same operation (D-05).

Deliberately not delivered: no channel sends plans anywhere (the agent that
drafts a plan points at the Studio); nothing is decided or started from an email
reply or an unauthenticated link; no token or agent may ratify, answer or run
(A-74 stands); the MCP server stays stdio-only (A-27); the Studio starts remote
runs only, never local attended ones; no consumer (foodfly) changes here.

## Who it is for

US-01 is the program: the owner with a drafted plan waiting on them and no
laptop at hand. Their own framing chose the shape — authenticate into the Studio
and do the whole of review, decide, run there, rather than replying to an email
or giving an agent the power to approve. US-02 is the same gap seen from a
session instead of a person's hands: any client without a prepared clone —
a mobile Claude Code session, a cloud session, a colleague's machine — can today
read and revise a plan but not carry out a yes. Serving US-02 through one plane
operation is what makes US-01 cheap: the Studio button, the CLI and any future
client are thin callers of it.

## Architecture

What changes:

- **One new person-only operation** on the control plane (working name
  `program.runRemote`, `POST /projects/{p}/programs/{id}/remote-runs`, body:
  the version to approve, optional tier, `confirmIrreversible` ids). It is
  decided in every access table; scoped tokens and every execution role are
  `forbidden` (the tables are exhaustive over `Operation`, so this is a compile
  error to miss). It composes existing pieces: `ratifyDraftVersion`'s rules for
  approval (including refusing an unnamed token-written latest), a server-side
  equivalent of `startRun` shaped like `startLineRun` (run, root node, planned
  decisions, checkpoint **record** — the local checkpoint ref the CLI writes
  today lives only in the laptop's clone, which the machine never sees, so no
  ref replaces it), then the unchanged `checkDispatchAdmission`/`admitDispatch`.
- **The plane touches GitHub for the start**: branch head (already does, for
  admission), ref creation for a missing program branch (D-02), the compare API
  for strand carry-over where the CLI used local ancestry, and a read of
  `nightshift.config.json` at the base head for the ratify-time config merge
  (D-03). All through the GitHub App the plane already holds; the only new
  permission use is `contents: write` for the one ref create, which the
  publisher's pushes already require installations to grant.
- **The Studio writes more** (D-01, amending A-15a): the plan page calls the
  existing person-only routes (`planDraft.answer`, `requestChanges`, `decline`,
  `program.ratify`) and the new start; the run page gains the controls D-04
  grants, over the existing `dispatch.pause/cancel/resume` routes.
- **The CLI's remote path thins** (D-05): `nightshift run {id} --remote` calls
  the operation instead of pushing from the clone.

What stays exactly as it is: the dispatch admission and its ceilings; the
dispatcher, reconciler, publisher and machine runner; the plan hash; local and
attended runs; line runs; the planner token's reach; the Studio's hosting and
auth.

## Strands

### S-01 The plane starts a planned run

Afterwards the control plane can carry out an owner's yes by itself: one
operation ratifies, prepares GitHub, writes the run records and dispatches, with
every refusal named before anything is written.

#### Approach

A start module in `apps/api` (beside `runner/line-run.ts`, whose shape it
follows) that, for a planned program:

1. **Resolves the version to approve.** The request names a version, or asks
   for the latest; an unnamed latest written by a scoped token is refused with
   the author and time, mirroring `refuseScoped` in the CLI. `corrects` entries
   keep their confirmation rule: an unconfirmed irreversible correction refuses
   without its `confirmIrreversible` id.
2. **Merges the repository's config** per D-03, reusing `inheritFromConfig`
   (pure, in `contracts`) over the file read from GitHub at the base branch
   head; when the merge changes the contract, a new version is put first,
   authored by the caller, then ratified — the CLI's `ratifyVersionOf`
   semantics, moved behind the API.
3. **Ratifies by hash** through the existing ratification path (the plane
   already re-reads, re-hashes and re-checks what it stores).
4. **Prepares the branch**: reads the program branch's head; absent, creates
   the ref at the base branch's head per D-02, create-only; present, uses it
   where it stands. Never a force, never a delete.
5. **Establishes carry-over**: the strands an earlier run of this plan landed,
   answered from the plane's records plus GitHub's compare between their
   recorded landing commits and the dispatch base — the rule extracted from
   `carriedStrandsFor` so the git-ancestry question has one home and two
   answerers (local git for the CLI's local path, the compare for the plane).
6. **Checks secrets and tier**: every declared secret has a value on the plane
   (the CLI's remote check, moved); the tier from the request, else the
   contract, else the config read in step 2, else `good`.
7. **Writes the run** as `startLineRun` does — run (`pending`, remote), root
   node with its `plan` stamp, the planned decisions with authority `human`
   (as `startRun` writes them), the checkpoint record at the base commit —
   then `checkDispatchAdmission` before anything is written and `admitDispatch`
   after, both unchanged.

Contracts for the request and response live in `packages/contracts`; the
operation is decided in every `authorize` table with cells in every
`authorize*.test.ts`; `test/src/` gains a suite that drives the whole start
over the local control plane with a scripted GitHub client and compares the
records against a CLI-started run's. The engine-token suite must still pass
untouched. Work on `authorize`, `enforce` and the GitHub write is **high
risk**: its orchestrator should mark those jobs high.

`docs/architecture.md` gains the amendment row (A-15a amended, the new A-nn for
server-side starts) and `AGENTS.md` the as-built notes, in this strand, since it
owns the boundary that moves.

#### Considered and rejected

- **Reusing the Cognito machine client so a cloud session can run the CLI.**
  Works today, but a machine token counts as a person, which is exactly the
  blur A-74 exists to prevent; and it still needs a clone.
- **A signed one-time approval link (approve-by-email).** Moves a person-only
  act onto a bearer artifact that forwards, leaks and outlives intent; the
  owner chose authenticating into the Studio instead.
- **Having the machine create its own program branch at boot.** The machine
  only exists after dispatch, and admission needs the branch's head before it;
  the start must settle the branch first.
- **Dispatching from the base branch directly without a program branch.** The
  program branch is where landings publish and later runs continue (A-60);
  skipping it would fork the publisher's model for one caller.

### S-02 The Studio decides and runs

Afterwards a drafted plan's Studio link is the whole review surface: read the
plan, its versions, its conversation and its check; answer what is open; request
changes or decline; ratify and run, with the cost said before the yes.

#### Approach

The plan page (today read-only by D-P21-04) gains act controls rendered from
the draft's state: answer forms on open decisions (writing `planDraft.answer`),
request-changes and decline with their note, and a run control that names the
version it approves (always explicit when the latest was token-written), shows
the tier choice with the estimated ceiling cost (the CLI's `estimateUsd` maths,
read from org config and contract), confirms unconfirmed irreversible
corrections by name, calls the S-01 operation, and navigates to the run page.
The run page gains D-04's controls over the existing dispatch routes. Acts
render in the existing acts list with their author. Styling under the theme
rule; tests in jsdom over the memory stores plus the local-instance e2e path.
No new state surface: every write is a route `authorize` names, per A-15a's
rationale.

#### Considered and rejected

- **A separate "inbox" or approvals page.** The plan page already is the
  review surface, and the emailed link lands there; a second surface would
  split where acts happen.
- **Answering decisions in the run flow (answer-then-run as one call).** Acts
  stay separate and individually recorded, as the CLI records them; the run
  control stays disabled until the check answers READY.

### S-03 The CLI carries --remote through the plane

Afterwards `nightshift run {id} --remote` is a thin carrier of the owner's yes
(A-16): it names the version (from the scratch or `--version`), passes tier and
irreversible confirmations, calls the S-01 operation, prints the run id first
and how to watch, and `watchDispatch` as today. No branch creation, no push, no
local git on the remote path.

#### Approach

`runProgram`'s remote arm replaces `assertRemoteReady` + local `startRun` +
`dispatchRun` with the one call; refusals from the plane print as the CLI's
refusals do today (the plane's reasons are already worded for people). The
local arm, `nightshift run` without `--remote`, is untouched, as are
`remote status|pause|resume|cancel`. The command suites in `test/src/cli/` hold
the behaviour against the real handler, as they do for every command.

#### Considered and rejected

- **Keeping both implementations behind a flag.** Two starts of the same kind
  of run drift; the plane's is the one the Studio uses, so it is the one that
  stays honest.
- **Thinning the local run too.** A local run's work happens in the clone by
  definition; nothing to move.

## Decisions

### D-01 Does the Studio gain decide-and-run?

This amends A-15a ("nothing starts, cancels or resumes a run from it"), which
is the owner's standing decision — so it is theirs to reverse, and it is the
premise of US-01. Leaning yes: the acts are already person-only API routes; the
Studio is already the authenticated surface; the alternative (plane route only)
serves US-02 but leaves US-01 unmet.

### D-02 Who writes the program-branch ref at GitHub?

Leaning: the API's start function mints a one-repository `contents: write`
installation token and creates the ref itself. A ref create at an existing
commit moves no history and carries no pack; the publisher's lease machinery
exists for pushing packs, and the App secret already lives with the API (it
mints read tokens from it today). The invariant sharpens rather than breaks:
only the plane writes to GitHub, and only the publisher pushes work.

### D-03 Where does the ratify-time config merge read nightshift.config.json?

Leaning: from GitHub at the base branch's head, keeping the CLI's semantics
(enrich as a new version authored by the person, then ratify). The alternative
— refuse when the config would change the stored version — makes a Studio start
fail for a reason the person cannot see or fix from a phone, and makes
CLI-started and Studio-started runs of the same draft ratify different
contracts.

### D-04 Which run controls does the Studio gain beyond starting?

Leaning: cancel, pause and resume on the run page. If a phone can start a run
it must be able to stop one; the routes exist and are person-permitted today,
so this is UI only. The narrower options are listed in the contract.

### D-05 Does the CLI converge on the plane's start this program?

Leaning yes: A-16 says the CLI is a thin client of the same APIs the Studio
calls, and two implementations of "start a remote planned run" begin drifting
the night the first one changes. The cost is S-03's size, which is small.

## Risks

- **The GitHub App's `contents: write` on a new installation.** Every live
  installation already grants it (the publisher pushes with it), but an
  installation that has not accepted it would refuse the ref create; the start
  must surface that as the named refusal it is, not a 500. The existing
  fallback shape in `app.ts` (mint, 422, narrower mint) is the pattern.
- **Config drift between what was read and what runs.** The config is read at
  the base head and the machine clones that same head, so the merge and the run
  see one file; a push to the base branch between ratify and dispatch is caught
  by the existing head checks only for the program branch. Small window,
  documented, same as the CLI's today.
- **A-74's edge: the enrichment version.** When the plane puts an enriched
  contract during a start, its author must be the person, never a system
  author, or the token-written-latest rule would trip over the plane's own
  write. The CLI already models this (`ratifyVersionOf` re-reads the version it
  wrote); the suite must hold it.
- **Carry-over answered by compare instead of ancestry.** GitHub's compare can
  be incomplete on large ranges; the extracted rule must say what it needs and
  refuse to guess, falling back to "carry nothing" (correct, merely slower)
  rather than carrying a strand that did not land.
