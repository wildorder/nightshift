# Report: A person starts a remote run of a planned program against the control plane alone: no CLI, no clone, no laptop. The plan

Run `run_01M9NKF7VB9H928G6Y0R8HKY6C` of plan `f1c5314b1b35`: **succeeded**. All three strands landed (integrated) with full verification passing and independent examination passed. S-01 (the plane starts a planned run: program.start operation, GitHub create-only ref, carry-over rule in core, ratify-for-start with D-03 enrichment, e2e suite, docs) landed fd6fad24 after two examiner fix rounds on recording approval of previously-ratified versions. S-02 (Studio plan-page acts and run-page pause/resume/cancel) landed 6215d101 after one fix round (fail closed when org ceilings unreadable; run-page control states). S-03 (CLI --remote carried through program.start, no local git) landed 295c75eb after one fix round on output ordering and the clone-free watch hint. No retries, no parked strands, no skipped or raised steps.

3 of 3 strands succeeded; 0 deferred; 0 parked. Wall clock 114 min 52 s.

## Completion histories

none recorded: nightshift completion create ... groups the runs that delivered one outcome. This run's own outcome is not completion.

GitHub has every landing: `program/p29-server-side-starts` is at `295c75eb07d7`.

## Work that did not land is kept at GitHub

The next run of this plan continues each of these strands from its branch rather than building it again.

| Branch | Head | State |
|---|---|---|
| `nightshift/run_01M9NKF7VB9H928G6Y0R8HKY6C/node_01M9NKMS3FFASV13H599CMPZSH` | `e63ff5aac198` | at GitHub |

## Stories

### US-01 They open the plan in the Studio on whatever device is at hand, signed in as themselves, read the plan and its conversat: done

- **Who:** The owner of a project, away from their laptop, with a drafted plan waiting on their decisions
- **Today:** A drafted plan reaches them — an agent emails it, or a planning session ended at awaiting_owner — but answering its decisions, ratifying and running all need the nightshift CLI on a laptop holding a clone with push access. The decisions wait until they are back at the desk, and the night the program could have used is lost.
- **Afterwards:** They open the plan in the Studio on whatever device is at hand, signed in as themselves, read the plan and its conversation, answer the open decisions, and start the remote run. Nothing about it needs a laptop, a clone or the CLI.
> "I want to be able to do this asynchronously and away from my laptop."
> "The right long term approach is probably an actual nightshift view that lets me read the plan, decide, and run it remote from the studio. that way i authenticate into it."
> "the plan emailed to me contains a link to the full plan on nightshift studio, i go there to review in depth, make decisions and run it remote."

Criteria: SC-01 met, SC-02 met, SC-03 met, SC-04 met. Strands: S-01, S-02.

### US-02 Starting a remote run is one authenticated request the plane carries out in full. Any client that can reach the API can : done

- **Who:** A person in a session with no prepared checkout — a mobile or cloud coding session, or a fresh machine
- **Today:** `nightshift run --remote` needs a local clone with push access to create and push the program branch and establish the base, even though the machine that runs the program clones from GitHub and runs only what is pushed. A session without that clone can read and revise plans, but cannot carry out the owner's yes.
- **Afterwards:** Starting a remote run is one authenticated request the plane carries out in full. Any client that can reach the API can make it, and the CLI itself becomes one more such client.
> "but that session would be remote and nightshift cli would not be available to it (as i understand it)."

Criteria: SC-01 met, SC-03 met, SC-04 met, SC-05 met. Strands: S-01, S-03.

## Departures from the plan

**S-03 The CLI carries --remote through the plane**

- **the job asked the live-run cases (blocking, superseded paused earlier-plan run) in apps/cli/src/commands/run-program.test.ts to be held against the real handler. The layer table forbids apps/cli from referencing apps/api, so the real-handler cases live in test/src/cli/run-remote.test.ts; apps/cli's run-program.test.ts holds only what the CLI decides with the plane's answer fixed.**
  Chose: Real-handler remote tests in test/src/cli; fake-transport tests in apps/cli
  Why: Respects the architecture layer rule while still testing both live-run behaviours against the production handler.

## Gate health

Audit: **healthy** at `ec4bd064`, 2026-10-09T17:29:07.301Z.

### Verification time

45m 00s across 7 verifications and 0 landings.

Retained rerun time: 0.0s across 0 flaky first run(s) and failed rerun(s), included in the totals.

| Step | Runs | Total | Reruns | Per run | Quiet start | Queue / candidate / end | Forecast per run |
|------|------|-------|--------|---------|-------------|-------------------------|------------------|
| `setup:install` | 7 | 0.0s | none | 0.0s | 0.0s | 7 / 0 / 0 | — |
| `build` | 7 | 23.5s | none | 3.4s | 0.1s | 7 / 0 / 0 | — |
| `typecheck` | 7 | 19.1s | none | 2.7s | 0.1s | 7 / 0 / 0 | — |
| `lint` | 7 | 5.2s | none | 0.7s | 0.1s | 7 / 0 / 0 | — |
| `test` | 7 | 41m 40s | none | 5m 57s | 0.1s | 7 / 0 / 0 | — |
| `synth` | 7 | 2m 31s | none | 21.5s | 0.1s | 7 / 0 / 0 | — |
| `sterility` | 7 | 1.3s | none | 0.2s | 0.1s | 7 / 0 / 0 | — |

No recommendations: run `nightshift gates <program> --record` before a run to keep what the gates resolve to, and the report prices them here.

## Strands

### S-01 The plane starts a planned run: succeeded

Acceptance, as planned:
- A user principal starts a remote run of a READY planned program through the new operation, over the local control plane with a scripted GitHub: the version is ratified by hash, the program branch is created or reused create-only, base and carried strands come from GitHub, secrets and admission are checked, and the dispatch is stored and invoked.
- Every refusal names its reason before anything is written: not READY, token-written latest unnamed, missing secret, branch at an unexpected head, admission refusals as today.
- Scoped tokens and every execution role are refused the new operation in the walk-every-operation suites, and the engine-token suite still passes.

| Job | Status | Commit | Attempts |
|---|---|---|---|
| Add the plane's start operation `program.start` (POST `${PROGRAM}/starts` in apps/api/src/handler.ts) end to end except  | merged | 7f2bdff8 | 1 |
| Give the control plane's GitHub client what a server-side start needs, per D-02 (the API mints a one-repository contents | merged | 755cfd9b | 1 |
| Give the carry-over rule one home in packages/core so the control plane (apps/api, which cannot depend on packages/execu | merged | fbcddca9 | 1 |
| Move the CLI's `ratifyVersionOf` semantics (apps/cli/src/commands/plan.ts) behind the API as a prepare/commit pair in a  | merged | a5a1ddb6 | 1 |
| Implement the control plane's start of a planned run: apps/api/src/runner/plan-start.ts (shaped like runner/line-run.ts) | merged | c6e20192 | 1 |
| Add a test/src suite (e.g. test/src/planning/plane-start.test.ts) that drives the whole plane-side start (operation `pro | merged | 2970da02 | 1 |
| Document the as-built boundary of the plane-side start (operation `program.start`, apps/api/src/runner/plan-start.ts). d | merged | ad1b1172 | 1 |
| Fix examiner finding F-01 in apps/api/src/operations/start-ratification.ts (prepareStartRatification/commit). Today, whe | merged | 0a13f3cc | 1 |
| Fix examiner finding F-01 (round 2) in apps/api/src/operations/start-ratification.ts. Today commit() returns early (`if  | merged | fd6fad24 | 1 |

- Add the plane's start operation `program.start` (POST `${PROGRAM}/starts` in apps/api/src/handler.ts) end to end except 
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Give the control plane's GitHub client what a server-side start needs, per D-02 (the API mints a one-repository contents
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Give the carry-over rule one home in packages/core so the control plane (apps/api, which cannot depend on packages/execu
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Move the CLI's `ratifyVersionOf` semantics (apps/cli/src/commands/plan.ts) behind the API as a prepare/commit pair in a 
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Implement the control plane's start of a planned run: apps/api/src/runner/plan-start.ts (shaped like runner/line-run.ts)
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Add a test/src suite (e.g. test/src/planning/plane-start.test.ts) that drives the whole plane-side start (operation `pro
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Document the as-built boundary of the plane-side start (operation `program.start`, apps/api/src/runner/plan-start.ts). d
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Fix examiner finding F-01 in apps/api/src/operations/start-ratification.ts (prepareStartRatification/commit). Today, whe
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Fix examiner finding F-01 (round 2) in apps/api/src/operations/start-ratification.ts. Today commit() returns early (`if 
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded

### S-02 The Studio decides and runs: succeeded

Acceptance, as planned:
- From the plan page a signed-in person answers a decision, requests changes, declines, ratifies and starts the remote run, in jsdom tests over the memory stores and against the local instance.
- Starting names the version it approves when a token wrote the latest, shows tier and estimated ceiling cost before the confirmation, and navigates to the run page once the dispatch is accepted.
- Every act renders in the acts list with its author, as the CLI's acts do today.

| Job | Status | Commit | Attempts |
|---|---|---|---|
| Give the Studio the write ports its acts need, over the existing routes only (strand S-02: the Studio decides and runs;  | merged | c7098bab | 1 |
| Make the Studio's plan page (apps/studio/src/pages/plan.tsx) the whole review surface and make it act, through the `plan | merged | d10c631c | 1 |
| Give the Studio's run page (apps/studio/src/pages/run.tsx) the human decision D-04's controls — cancel, pause and resume | merged | 6681c1fa | 1 |
| Prove the Studio's acts against the local instance (strand S-02). Add test/src/planning/studio-acts.test.ts which starts | merged | 6aaf023b | 1 |
| Record what strand S-02 built (the Studio decides and runs). Read the merged code first. In AGENTS.md add an as-built no | merged | a6eeca00 | 1 |
| Fix examiner finding F-01 on the Studio's plan-page run control (apps/studio/src/pages/plan-controls.tsx RunControl, ~li | merged | 1ea19d2f | 1 |
| Fix examiner findings F-02 and F-03 on the Studio's run-page dispatch controls (apps/studio/src/components/run/dispatch- | merged | 59f39310 | 1 |

- Give the Studio the write ports its acts need, over the existing routes only (strand S-02: the Studio decides and runs; 
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Make the Studio's plan page (apps/studio/src/pages/plan.tsx) the whole review surface and make it act, through the `plan
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Give the Studio's run page (apps/studio/src/pages/run.tsx) the human decision D-04's controls — cancel, pause and resume
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Prove the Studio's acts against the local instance (strand S-02). Add test/src/planning/studio-acts.test.ts which starts
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Record what strand S-02 built (the Studio decides and runs). Read the merged code first. In AGENTS.md add an as-built no
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Fix examiner finding F-01 on the Studio's plan-page run control (apps/studio/src/pages/plan-controls.tsx RunControl, ~li
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Fix examiner findings F-02 and F-03 on the Studio's run-page dispatch controls (apps/studio/src/components/run/dispatch-
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded

### S-03 The CLI carries --remote through the plane: succeeded

**Departed from the plan's approach:**

- **the job asked the live-run cases (blocking, superseded paused earlier-plan run) in apps/cli/src/commands/run-program.test.ts to be held against the real handler. The layer table forbids apps/cli from referencing apps/api, so the real-handler cases live in test/src/cli/run-remote.test.ts; apps/cli's run-program.test.ts holds only what the CLI decides with the plane's answer fixed.**
  Chose: Real-handler remote tests in test/src/cli; fake-transport tests in apps/cli
  Why: Respects the architecture layer rule while still testing both live-run behaviours against the production handler.

Acceptance, as planned:
- `nightshift run {id} --remote` starts the run through the plane operation: no local branch creation, no push, no local git needed for the remote path; the command's output still names the run id first and how to watch it.
- `nightshift run {id}` without --remote behaves exactly as today, held by the existing command suites.
- A token-written latest version is still refused without --version, from the CLI's own check or the plane's, with the same words a user sees today.

| Job | Status | Commit | Attempts |
|---|---|---|---|
| Make `nightshift run {id} --remote` a thin carrier of the owner's yes (A-16, D-05). In apps/cli/src/commands/run-program | merged | be207002 | 1 |
| Add a command suite test/src/cli/remote-start.test.ts that holds `nightshift run {id} --remote` against the real handler | merged | a8b4934e | 1 |
| Document the as-built change, reading the merged code in apps/cli/src/commands/run-program.ts first. In AGENTS.md (near  | merged | f722750e | 1 |
| Fix two examiner findings on `nightshift run {id} --remote` (apps/cli/src/commands/run-program.ts, runRemote and startUn | merged | e63ff5aa | 1 |

- Make `nightshift run {id} --remote` a thin carrier of the owner's yes (A-16, D-05). In apps/cli/src/commands/run-program
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Add a command suite test/src/cli/remote-start.test.ts that holds `nightshift run {id} --remote` against the real handler
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Document the as-built change, reading the merged code in apps/cli/src/commands/run-program.ts first. In AGENTS.md (near 
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Fix two examiner findings on `nightshift run {id} --remote` (apps/cli/src/commands/run-program.ts, runRemote and startUn
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded

## Success criteria

| Criterion | State | By |
|---|---|---|
| SC-01 A signed-in person starts a remote run of a READY planned program with nothing but their credentials: no git clone, no local git, no CLI on the calling machine. The plane ratifies the version they name (refusing an unnamed latest a token wrote, as the CLI does), creates the program branch at GitHub when it does not exist and uses it where it stands when it does, establishes the dispatch base and the carried strands from GitHub alone, refuses before anything starts when a declared secret has no value, and admits the dispatch under exactly the ceilings and checks a CLI dispatch meets today. | met | S-01 |
| SC-02 From the Studio's plan page a person answers an open decision, requests changes, declines, ratifies, and starts the remote run, each act recorded as the same person-only operation the CLI records and shown in the page's acts list. Starting shows the tier and its estimated ceiling cost before the yes, and lands them on the run page once dispatched. | met | S-02 |
| SC-03 A run the plane started is indistinguishable downstream from one the CLI started: held to its ratified plan hash, its planned decisions recorded before work starts, prerequisites checked on the machine, strand carry-over honoured, landings published, report written. A suite proves it by starting a run through the new operation over the local control plane with a scripted GitHub and walking it to the same records a CLI start writes. | met | S-01 |
| SC-04 A scoped token and every execution role are refused the start operation, and the walk-every-operation suites prove it alongside the existing person-only plan acts. Ratifying a version a token wrote still names the version, from every client. | met | S-01 |
| SC-05 `nightshift run {id} --remote` carries the owner's yes to the same plane operation instead of pushing from a local clone, so there is one implementation of starting a remote planned run. Local runs are untouched. | met | S-03 |

## Parked

Nothing was parked.

## Deferred

Nothing was deferred.

## Human prerequisites still pending

None.

## Decision graph

Every decision the run recorded: what was weighed, what it produced, and whether you
reversed it. To reverse one: `nightshift decision reverse <program> <decisionId> --choice … --reason …`.

- **Plan:** D-01: Does the Studio gain the person-only plan acts and the start of a remote run — amending A-15a, which today says nothing starts, cancels or resumes a run from the Studio? (`dec_01M9NKF8C3V18VQ7RA7AQGRQK9`)
  Chose: Yes: the Studio answers, requests changes, declines, ratifies and starts remote runs. The owner reversed A-15a's run prohibition (2026-12-12): the Studio is the authenticated surface where review, decisions and the yes belong — 'that way i authenticate into it.'
  Weighed: No: build the plane operation only, and the Studio stays read-only
  Reversible.
  Produced: nothing that landed.
- **Plan:** D-02: Who writes the program-branch ref at GitHub when the plane starts a run? (`dec_01M9NKF8FV007GV8PQCFBXZ9JD`)
  Chose: The API's start function mints a one-repository contents:write installation token and creates the ref itself, create-only, never force. The owner: 'sounds good to me.' A ref create is one content-free call the start needs inline for admission; the App's one secret already lives with the API, which mints read tokens from it today, so write is a mint parameter, not a new credential. The invariant sharpens: only the plane writes to GitHub, and only the publisher pushes work.
  Weighed: The publisher Lambda gains a ref-create verb and the API invokes it
  Reversible.
  Produced: nothing that landed.
- **Plan:** D-03: Where does nightshift.config.json come from when the plane ratifies for a start, given the CLI today merges the repository's config under the version and puts the enriched contract first when it changes anything? (`dec_01M9NKF8JZ0BMB56QHKY5VA070`)
  Chose: Read it from GitHub at the base branch's head and keep the CLI's semantics: when it adds anything, put the enriched contract as the next version, authored by the person starting, and ratify that. The owner asked whether the config should move into the plane instead; it stays in the repository because what it holds (setup and verification commands, declared secrets, the line) must version with the code it describes — a commit is verified by its own gates, which A-65 fingerprints, and the plane already holds the knobs whose blast radius is the org or project (routing, ceilings, secret values, provider credentials). So the plane reads the repository's config from GitHub at the base head.
  Weighed: Ratify the stored version exactly as it is, and refuse the start when the config at GitHub would change it
  Reversible.
  Produced: nothing that landed.
- **Plan:** D-04: Beyond starting, which run controls does the Studio gain? (`dec_01M9NKF8PRE805A4EM82SP8H8D`)
  Chose: Cancel, pause and resume, on the run page. The owner: 'yes, seems reasonable.' A device that can start a run must be able to stop one; the dispatch routes exist and are person-permitted today, so this is UI only.
  Weighed: Cancel only
  Weighed: None: the Studio starts runs and nothing else
  Reversible.
  Produced: nothing that landed.
- **Plan:** D-05: Does `nightshift run --remote` converge on the plane's start this program, so there is one implementation of starting a remote planned run? (`dec_01M9NKF8VEDXWQ1C2DN9CP88PH`)
  Chose: Yes: the CLI carries the owner's yes to the plane operation and stops pushing from a local clone. The owner said yes: A-16's thin-client rule, and one implementation of starting a remote planned run instead of two that drift.
  Weighed: No: the CLI keeps its git path for now, and convergence is a later program
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN: round 1 — 7 jobs, 4 starting at once (`dec_01M9NKSSZV265KQQRS1SRC9QBD`)
  Chose: J1: Add the plane's start operation `program.start` (POST `${PROGRAM}/starts` in apps/api/src/handler.ts) end to end except its behaviour. (a) packages/contracts: request schema StartProgramRequest { version?: positive int (absent = latest), confirmIrreversible?: string[] (decision ids), tier?: compute tier enum as dispatch uses, expectedHead?: 40-hex sha the caller expects the program branch at, idempotencyKey?: string } and response StartProgramResponse { runId, version, planHash, ratified: boolean (whether this start ratified), branch: { name, head, created: boolean }, baseSha, carriedStrands: CarriedStrand[], tier, dispatch: the stored Dispatch as dispatch.create answers it }, exported from the contracts index, with schema tests. (b) packages/core authorize.ts: add `program.start` to the Operation union and decide it in EVERY table: forbidden for every execution role (EXECUTION/ORCHESTRATOR/EXAMINER/ARBITER/ENGINE) and every scoped role (PLANNER etc.), not a READ operation, and for user principals decided exactly as `program.ratify` is (a person's act). Add cells in every authorize*.test.ts (authorize, -engine, -examiner, -orchestrator, -plan-draft) and apps/api/src/auth/enforce.ts/enforce.test.ts if enforce needs the operation named. (c) apps/api: route registered to a stub handler in a new apps/api/src/operations/start.ts that parses the request with the contract schema and then throws HttpError 501 code `not_implemented` (J5 replaces it); update any walk-every-operation suite in apps/api (route-table, scoped-token-*.test.ts, isolation*.test.ts, http-scoped-tokens.test.ts) so the new operation is walked and refused for scoped tokens and execution roles. (d) packages/persistence/src/http: route entry and a client method `startProgram(scope, request)` on the planning client returning the parsed response. Do NOT edit test/src/execution/engine-token.test.ts.
  depends on: nothing (starts at once)
  touches: packages/contracts/src/v1/api.ts, packages/contracts/src/v1/*start*, packages/contracts/src/index.ts, packages/core/src/rules/authorize.ts, packages/core/src/rules/authorize*.test.ts, apps/api/src/auth/enforce.ts, apps/api/src/auth/enforce.test.ts, apps/api/src/handler.ts, apps/api/src/operations/start.ts, apps/api/src/route-table.test.ts, apps/api/src/scoped-token-*.test.ts, apps/api/src/isolation*.test.ts, apps/api/src/http-scoped-tokens.test.ts, packages/persistence/src/http/routes.ts, packages/persistence/src/http/planning.ts
  - `program.start` is in ALL_OPERATIONS, has a route, and every access table has a cell for it; npm run typecheck passes
  - Every authorize*.test.ts has a cell asserting program.start is forbidden for that role, and authorize.test asserts a user principal is decided as for program.ratify while scoped tokens are refused
  - The walk-every-operation suites in apps/api include program.start and refuse it for scoped tokens and every execution role
  - test/src/execution/engine-token.test.ts is unchanged and passes
  - Contract schema tests cover a valid request, an invalid tier and an invalid expectedHead; the persistence planning client has startProgram
  - npm run test for packages/contracts, packages/core, packages/persistence and apps/api passes

J2: Give the control plane's GitHub client what a server-side start needs, per D-02. In packages/core/src/ports/github.ts add a separate interface GitHubStartClient (so the existing GitHubAppClient fakes elsewhere, notably test/src/cli/operator.ts, need no change) with: fileAt(installationId, repository, ref, path) → Promise<string | undefined> (contents API, read token, undefined on 404); createBranch(installationId, repository, branch, sha) → Promise<{ created: true } | { created: false; head: string }> which mints a contents:write installation token for that one repository and POSTs /repos/{repo}/git/refs create-only — on 422 'Reference already exists' it reads and returns the existing head, never PATCHes, never forces, never deletes; and compare(installationId, repository, base, head) (reuse the existing promotion client's compare shape, answering whether `base` is an ancestor of `head` via status ahead/identical). Implement in apps/api/src/github/app.ts (createGitHubAppClient returns it too), widen ApiDeps.github in apps/api/src/http.ts so callers can reach it (e.g. GitHubAppClient & Partial<GitHubStartClient> or a separate optional dep — keep existing callers compiling), and implement it in the scripted/fake GitHub of apps/api/src/testing/local-control-plane.ts and apps/api/src/local/server.ts so a test can script file contents, branch heads, ancestry and record every ref create.
  depends on: nothing (starts at once)
  touches: packages/core/src/ports/github.ts, apps/api/src/github/app.ts, apps/api/src/github/app.test.ts, apps/api/src/http.ts, apps/api/src/testing/local-control-plane.ts, apps/api/src/local/server.ts
  - apps/api/src/github/app.test.ts covers fileAt (200 base64 decode, 404 → undefined), createBranch (201 created, 422 already-exists → existing head, no PATCH/force/DELETE ever issued, write token minted for exactly one repository) and compare
  - The local control plane's fake GitHub supports scripting files, heads and ancestry and records ref creates; existing tests still pass
  - No file under test/src/cli or apps/cli is changed
  - npm run typecheck and the apps/api and packages/core tests pass

J3: Give the carry-over rule one home in packages/core so the plane (which cannot depend on execution) and the CLI share it. Move the record-side rule of packages/execution/src/carry-over.ts — reading earlier runs of the same plan hash newest first, finishedIn, landedBy, and landedJobCommits from packages/execution/src/strand.ts — into a new packages/core/src/rules/carry-over.ts exporting `carriedStrandsOf(stores, { program }, isOnBase: (commit: CommitSha) => Promise<boolean>)` returning the CarriedStrand[] in plan order with identical semantics. packages/execution's carriedStrandsFor becomes the local-git answerer over it (merge-base --is-ancestor against baseCommit), keeping its exported signature; landedJobCommits stays exported from execution (re-export) for existing callers. Pure refactor: no behaviour change.
  depends on: nothing (starts at once)
  touches: packages/core/src/rules/carry-over.ts, packages/core/src/rules/carry-over.test.ts, packages/core/src/rules/index.ts, packages/execution/src/carry-over.ts, packages/execution/src/strand.ts
  - packages/core/src/rules/carry-over.ts exports carriedStrandsOf with unit tests in core using in-memory stores and a scripted isOnBase (carried when every landed commit is on base, not carried when one is not, different plan hash carries nothing, newest success wins, inherited carried strands carry on)
  - packages/execution carriedStrandsFor keeps its signature and delegates to the core rule; all execution and test/src suites touching carry-over pass unchanged
  - npm run typecheck and npm run test pass for core and execution

J4: Move the CLI's `ratifyVersionOf` semantics behind the API as a prepare/commit pair in a new apps/api/src/operations/start-ratification.ts, reusing the plane's existing plan-draft and ratification code (plan-drafts.ts putPlanDraftVersion internals, ratifyDraftVersion, prepareRatification/writeRatification in ratification.ts; export internals as needed rather than duplicating). prepareStartRatification(deps, principal, scope, { version?, config: NightshiftConfig | undefined, confirmIrreversible? }) writes NOTHING and: reads the latest version; when `version` is absent and the latest was written by a scoped token, throws HttpError (409, code e.g. `scoped_version_unnamed`) whose message names the token's name, the version number and its createdAt and says to name the version, mirroring refuseScoped in apps/cli/src/commands/plan.ts; when a version is named, uses exactly it; applies inheritFromConfig (packages/contracts) with the config, and decides whether the merged contract differs from the stored one (by plan hash, as ratifyVersionOf does); judges READY on what would be ratified and refuses not-READY with its reasons (HttpError with the check's reasons); checks the contract's `corrects` against stored decisions with unconfirmedCorrections from core and refuses any unconfirmed irreversible correction not listed in confirmIrreversible, naming each decision id; returns { contract (the would-be ratified ProgramContract, usable for admission), planHash, version, enriched: boolean, confirmations: Decision[] to record, commit() }. commit() writes the enriched version first when it changed (authored by the caller principal, conditional on the latest version being the one read, so a newer version meets not_latest_version), then ratifies exactly that version by hash through the existing path, returning the stored ratified ProgramContract. Already-ratified-at-this-hash is a no-op success (ratified: false). Unit tests in apps/api/src/operations/start-ratification.test.ts over the in-memory stores.
  depends on: nothing (starts at once)
  touches: apps/api/src/operations/start-ratification.ts, apps/api/src/operations/start-ratification.test.ts, apps/api/src/operations/plan-drafts.ts, apps/api/src/operations/ratification.ts
  - Tests show: prepare writes nothing (stores unchanged) for every refusal and success
  - Unnamed scoped-token latest is refused naming token, version and time; a named token version is accepted
  - Config that adds a field (e.g. secrets) yields enriched=true and commit() puts a new version authored by the user principal and ratifies it by its hash; config adding nothing ratifies the named/latest version as is
  - A not-READY version is refused with its reasons; an unconfirmed irreversible correction is refused naming its decision id, and accepted when confirmed
  - A newer version written between prepare and commit makes commit fail with not_latest_version, writing no ratification
  - Existing plan-drafts and ratification tests pass; npm run typecheck passes

J5: Implement the start: apps/api/src/runner/plan-start.ts (shaped like runner/line-run.ts) and replace J1's stub handler in apps/api/src/operations/start.ts with it. For a user principal and a planned program, in this order, with every refusal before any write: (1) project, its GitHub installation and repository; read the base branch head (repository.baseBranch, else the default branch) and nightshift.config.json at that head via fileAt (absent = no config; malformed = refusal naming the parse error); (2) prepareStartRatification (J4) with that config; (3) secrets: every name the contract declares has a value in the plane's project secrets (the CLI's remote check in apps/cli/src/commands/run-program.ts assertSecretsHeld, moved), refusal names each missing secret; (4) tier = request.tier ?? contract compute tier ?? config tier ?? 'good'; (5) program branch head via branchHead: present → base is that head (if request.expectedHead is set and differs, refuse `branch_moved` naming both shas); absent → base is the base branch head (refuse if expectedHead set and differs); (6) carriedStrandsOf (J3) with isOnBase answered by GitHub compare(commit, base); (7) checkDispatchAdmission unchanged against the would-be program (refusals as today); THEN write: commit() the ratification; createBranch create-only when absent (created:false at a different head than planned → refuse `branch_moved`, nothing more written; same head → reuse); write the run (pending, remote, policy, carriedStrands), root node with its plan stamp, the checkpoint record at the base commit (ref name per checkpointRef; the plane writes no git ref), the planned decisions with authority human exactly as packages/execution/src/start-run.ts writes them, the irreversible confirmations as run-program.ts recordConfirmations writes them, and the run.created / checkpoint.created events startRun emits; then admitDispatch unchanged (which stores and invokes the dispatch). ProgramRunLiveError answers 409 naming the live run. If ordering forces a departure (e.g. admission requires the branch ref to exist before the check), record it with decision.record as a DEPARTURE and keep refusals before run records. Tests in apps/api/src/runner/plan-start.test.ts over the local control plane with the scripted GitHub.
  depends on: J1, J2, J3, J4
  touches: apps/api/src/runner/plan-start.ts, apps/api/src/runner/plan-start.test.ts, apps/api/src/operations/start.ts
  - A user principal starts a READY planned program: version ratified by hash (enriched version put first when the config adds something), branch created at the base head create-only or reused where it stands, carried strands answered through compare, secrets checked, dispatch stored and invoked, response matches StartProgramResponse
  - Refusal tests, each asserting no run, node, checkpoint, decision, version, ratification or ref create was written: not READY, unnamed token-written latest, missing secret, branch at an unexpected head (expectedHead mismatch and lost create race), and admission refusals as today
  - Scoped tokens and execution principals get 403 through the HTTP handler
  - The GitHub client is never asked to update, force or delete a ref
  - npm run typecheck, lint and apps/api tests pass

J6: Add test/src suite (e.g. test/src/planning/plane-start.test.ts) that drives the whole start through the HTTP surface of the local control plane (apps/api/src/testing/local-control-plane.ts) with a scripted GitHub client, as a user principal, and compares the records it writes against a run started the CLI's way (packages/execution startRun with location remote over the same ratified plan and base): run (status, location, policy, carriedStrands), root node plan stamp, checkpoint commit, planned decisions (context, choice, authority human), start events. Differences that are inherent (ids, timestamps, the git checkpoint ref the plane does not write) are normalised and listed in the test. Also cover a second start of the same plan carrying a strand landed by an earlier run, answered through the scripted compare, and a reused existing program branch.
  depends on: J5
  touches: test/src/planning/plane-start.test.ts
  - The suite passes under npm run test and asserts record equivalence field by field after normalisation
  - Carry-over through compare and branch reuse are each exercised
  - No file under test/src/cli or test/src/execution/engine-token.test.ts is changed

J7: Document the as-built boundary. docs/architecture.md: amend A-15a's row (append an '(amended by A-nn: …)' note that the Studio may now start a run through the plane's start) and add a new A-nn row (next free number after the highest existing) for server-side starts: the plane's `program.start` ratifies the named version by hash (config from GitHub at the base head, enriched version authored by the starter per D-03), creates the program branch create-only with a one-repository contents:write token per D-02, answers carry-over through GitHub compare with the rule in core, checks secrets and admission, writes the run records and dispatches; only the plane writes to GitHub, only the publisher pushes work; scoped tokens and execution roles are refused; with the rejected alternatives from the plan (machine client, signed approval link, machine creating its branch, dispatching from the base branch). AGENTS.md: as-built notes for the start module (where it lives, its order of checks then writes, the GitHubStartClient port, the core carry-over rule and its two answerers). Read the merged code first so the notes match it.
  depends on: J5
  touches: docs/architecture.md, AGENTS.md
  - docs/architecture.md has the A-15a amendment and the new A-nn row in the table's existing format
  - AGENTS.md describes the start module's files and order accurately against the merged code
  - npm run lint and any docs/architecture tests (test/src/architecture) pass. Four foundation jobs run at once (J1 contract+authorize+route stub, J2 GitHub port, J3 carry-over rule into core, J4 the plane-side ratify-for-start), each in disjoint files; J5 composes them into the start module and replaces the stub; J6 (end-to-end suite) and J7 (docs) follow J5 in parallel.

Why this shape:
- Adding an Operation forces a route (route-table.test is total over ALL_OPERATIONS) and cells in every access table, so J1 lands the operation, its contracts, its authorize cells and a stub handler (501-style refusal) together; the persistence HTTP client method lands there too so S-02/S-03 can call one shared client early.
- apps/api depends only on contracts/core/persistence, not execution, so the carry-over rule (and landedJobCommits) must move to core with an injected ancestry answerer (J3): local git for execution's carriedStrandsFor, GitHub compare for the plane. Engine behaviour unchanged.
- The GitHub client gains read-file-at-ref, create-ref (create-only, 422 'already exists' answered not forced) and compare for the start, in a separate port interface so existing fakes in test/src/cli (S-03's area) need not change (J2).
- Refusals must come before anything is written, but ratifying writes (a version, the program). So J4 exposes a prepare/commit split: prepare resolves the version, applies the config merge, judges READY and corrections, and returns the would-be ratified contract without writing; commit puts the enriched version (authored by the caller) and ratifies by hash through the existing path. J5 then orders: prepare → secrets/tier → branch head read → checkDispatchAdmission → commit ratification → create ref → write run records → admitDispatch.
- High risk: J1 (authorize/enforce), J2 (GitHub write), J4 (ratification), J5 (the start). J3 medium; J6 medium test; J7 low docs.

Shared-file care: only J1 touches handler.ts, authorize.ts, contracts api.ts and persistence http; only J2 touches ports/github.ts, github/app.ts and the local fakes; only J3 touches carry-over/strand and core rules index; only J4 touches plan-drafts.ts/ratification.ts. J5 is the only one to touch operations/start.ts after J1.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN REVIEW: round 1 of 2 — revise (`dec_01M9NKWMGJFPSFXY1F2RFPQ2A3`)
  Chose: The foundation jobs are mostly well separated, and the authorization, carry-over and record-equivalence coverage is strong. However, J5's prescribed ordering cannot start a missing program branch with the unchanged admission code, and its post-ratification refusals contradict the required no-write acceptance; these need resolution before implementation.
- [MATERIAL] The missing-branch success path cannot pass the prescribed preflight. In apps/api/src/operations/dispatch.ts, checkDispatchAdmission calls assertGithubInput, which throws branch_missing for a planned program whose ref does not exist; its default-head fallback applies only to line programs. J5 calls this unchanged before createBranch. Moving creation earlier instead permits writes before later ceiling refusals, so the suggested DEPARTURE fallback does not satisfy the strand's acceptance. Resolve the admission/branch-preparation boundary in the plan rather than leaving the worker to choose between incompatible requirements. (J5)
- [MATERIAL] J5 commits the enriched version and ratification before attempting createBranch, but explicitly requires a lost create race at a different head to leave no version or ratification written. That test cannot pass under this ordering. There are further post-write refusal points: runs.put enforces ProgramRunLiveError only after ratification/ref creation, and unchanged admitDispatch repeats admission after all run records exist (and interrupts the run on refusal). Define the actual concurrency and partial-write guarantees, and reconcile them with the no-write acceptance before building; a prepare/commit closure alone does not make these independent stores and GitHub atomic. (J4, J5)
- [minor] The claimed shared client handoff to S-02 is not browser usable as written. packages/persistence/src/http/planning.ts imports node:crypto and is excluded from http/browser/index.ts, whose import graph is guarded against Node dependencies. Putting startProgram only on that planning client lets S-03 use it, but S-02 must either use the exported route/transport directly or receive a browser-safe client. Make that handoff explicit so Studio does not attempt to import the Node planning client. (J1). An independent examiner reviewed decision dec_01M9NKSSZV265KQQRS1SRC9QBD against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN: round 2 — 7 jobs, 4 starting at once (`dec_01M9NKYRXMRVS9X8999Q7KT5B9`)
  Chose: J1: Add the plane's start operation `program.start` (POST `${PROGRAM}/starts` in apps/api/src/handler.ts) end to end except its behaviour. (a) packages/contracts: request schema StartProgramRequest { version?: positive int (absent = latest), confirmIrreversible?: string[] (decision ids), tier?: compute tier enum as dispatch uses, expectedHead?: 40-hex sha the caller expects the program branch at, idempotencyKey?: string } and response StartProgramResponse { runId, version, planHash, ratified: boolean (whether this start ratified), branch: { name, head, created: boolean }, baseSha, carriedStrands: CarriedStrand[], tier, dispatch: the stored Dispatch as dispatch.create answers it }, exported from the contracts index, with schema tests. (b) packages/core authorize.ts: add `program.start` to the Operation union and decide it in EVERY table: forbidden for every execution role (EXECUTION/ORCHESTRATOR/EXAMINER/ARBITER/ENGINE) and every scoped role (PLANNER etc.), not a READ operation, and for user principals decided exactly as `program.ratify` is (a person's act). Add cells in every authorize*.test.ts (authorize, -engine, -examiner, -orchestrator, -plan-draft) and apps/api/src/auth/enforce.ts/enforce.test.ts if enforce needs the operation named. (c) apps/api: route registered to a stub handler in a new apps/api/src/operations/start.ts that parses the request with the contract schema and then throws HttpError 501 code `not_implemented` (J5 replaces it); update any walk-every-operation suite in apps/api (route-table, scoped-token-*.test.ts, isolation*.test.ts, http-scoped-tokens.test.ts) so the new operation is walked and refused for scoped tokens and execution roles. (d) packages/persistence/src/http: the route entry in routes.ts and a `startProgram(transport, scope, request)` function in a NEW browser-safe module (no node: imports, e.g. packages/persistence/src/http/start.ts) exported from packages/persistence/src/http/browser/index.ts (keep browser-entry.test.ts green) and also exposed on the Node planning client in planning.ts by delegating to it, returning the parsed StartProgramResponse. Do NOT edit test/src/execution/engine-token.test.ts.
  depends on: nothing (starts at once)
  touches: packages/contracts/src/v1/api.ts, packages/contracts/src/v1/*start*, packages/contracts/src/index.ts, packages/core/src/rules/authorize.ts, packages/core/src/rules/authorize*.test.ts, apps/api/src/auth/enforce.ts, apps/api/src/auth/enforce.test.ts, apps/api/src/handler.ts, apps/api/src/operations/start.ts, apps/api/src/route-table.test.ts, apps/api/src/scoped-token-*.test.ts, apps/api/src/isolation*.test.ts, apps/api/src/http-scoped-tokens.test.ts, packages/persistence/src/http/routes.ts, packages/persistence/src/http/start.ts, packages/persistence/src/http/planning.ts, packages/persistence/src/http/browser/index.ts
  - `program.start` is in ALL_OPERATIONS, has a route, and every access table has a cell for it; npm run typecheck passes
  - Every authorize*.test.ts has a cell asserting program.start is forbidden for that role, and authorize.test asserts a user principal is decided as for program.ratify while scoped tokens are refused
  - The walk-every-operation suites in apps/api include program.start and refuse it for scoped tokens and every execution role
  - test/src/execution/engine-token.test.ts is unchanged and passes
  - Contract schema tests cover a valid request, an invalid tier and an invalid expectedHead
  - startProgram is importable from the browser entry (browser-entry.test.ts passes, no node: import in its graph) and from the Node planning client
  - npm run test for packages/contracts, packages/core, packages/persistence and apps/api passes

J2: Give the control plane's GitHub client what a server-side start needs, per D-02. In packages/core/src/ports/github.ts add a separate interface GitHubStartClient (so the existing GitHubAppClient fakes elsewhere, notably test/src/cli/operator.ts, need no change) with: fileAt(installationId, repository, ref, path) → Promise<string | undefined> (contents API, read token, undefined on 404); createBranch(installationId, repository, branch, sha) → Promise<{ created: true } | { created: false; head: string }> which mints a contents:write installation token for that one repository and POSTs /repos/{repo}/git/refs create-only — on 422 'Reference already exists' it reads and returns the existing head, never PATCHes, never forces, never deletes; and compare(installationId, repository, base, head) (reuse the existing promotion client's compare shape, answering whether `base` is an ancestor of `head` via status ahead/identical). Implement in apps/api/src/github/app.ts (createGitHubAppClient returns it too), widen ApiDeps.github in apps/api/src/http.ts so callers can reach it (e.g. GitHubAppClient & Partial<GitHubStartClient> or a separate optional dep — keep existing callers compiling), and implement it in the scripted/fake GitHub of apps/api/src/testing/local-control-plane.ts and apps/api/src/local/server.ts so a test can script file contents, branch heads, ancestry and record every ref create (and script a create that finds the ref already existing at some head).
  depends on: nothing (starts at once)
  touches: packages/core/src/ports/github.ts, apps/api/src/github/app.ts, apps/api/src/github/app.test.ts, apps/api/src/http.ts, apps/api/src/testing/local-control-plane.ts, apps/api/src/local/server.ts
  - apps/api/src/github/app.test.ts covers fileAt (200 base64 decode, 404 → undefined), createBranch (201 created, 422 already-exists → existing head, no PATCH/force/DELETE ever issued, write token minted for exactly one repository) and compare
  - The local control plane's fake GitHub supports scripting files, heads, ancestry and an already-existing ref on create, and records ref creates; existing tests still pass
  - No file under test/src/cli or apps/cli is changed
  - npm run typecheck and the apps/api and packages/core tests pass

J3: Give the carry-over rule one home in packages/core so the plane (which cannot depend on execution) and the CLI share it. Move the record-side rule of packages/execution/src/carry-over.ts — reading earlier runs of the same plan hash newest first, finishedIn, landedBy, and landedJobCommits from packages/execution/src/strand.ts — into a new packages/core/src/rules/carry-over.ts exporting `carriedStrandsOf(stores, { program }, isOnBase: (commit: CommitSha) => Promise<boolean>)` returning the CarriedStrand[] in plan order with identical semantics. packages/execution's carriedStrandsFor becomes the local-git answerer over it (merge-base --is-ancestor against baseCommit), keeping its exported signature; landedJobCommits stays exported from execution (re-export) for existing callers. Pure refactor: no behaviour change.
  depends on: nothing (starts at once)
  touches: packages/core/src/rules/carry-over.ts, packages/core/src/rules/carry-over.test.ts, packages/core/src/rules/index.ts, packages/execution/src/carry-over.ts, packages/execution/src/strand.ts
  - packages/core/src/rules/carry-over.ts exports carriedStrandsOf with unit tests in core using in-memory stores and a scripted isOnBase (carried when every landed commit is on base, not carried when one is not, different plan hash carries nothing, newest success wins, inherited carried strands carry on)
  - packages/execution carriedStrandsFor keeps its signature and delegates to the core rule; all execution and test/src suites touching carry-over pass unchanged
  - npm run typecheck and npm run test pass for core and execution

J4: Move the CLI's `ratifyVersionOf` semantics behind the API as a prepare/commit pair in a new apps/api/src/operations/start-ratification.ts, reusing the plane's existing plan-draft and ratification code (plan-drafts.ts putPlanDraftVersion internals, ratifyDraftVersion, prepareRatification/writeRatification in ratification.ts; export internals as needed rather than duplicating). prepareStartRatification(deps, principal, scope, { version?, config: NightshiftConfig | undefined, confirmIrreversible? }) writes NOTHING and: reads the latest version; when `version` is absent and the latest was written by a scoped token, throws HttpError (409, code e.g. `scoped_version_unnamed`) whose message names the token's name, the version number and its createdAt and says to name the version, mirroring refuseScoped in apps/cli/src/commands/plan.ts; when a version is named, uses exactly it; applies inheritFromConfig (packages/contracts) with the config, and decides whether the merged contract differs from the stored one (by plan hash, as ratifyVersionOf does); judges READY on what would be ratified and refuses not-READY with its reasons (HttpError with the check's reasons); checks the contract's `corrects` against stored decisions with unconfirmedCorrections from core and refuses any unconfirmed irreversible correction not listed in confirmIrreversible, naming each decision id; returns { contract (the would-be ratified ProgramContract with status ratified and its planHash, usable for checkDispatchAdmission), planHash, version, enriched: boolean, alreadyRatified: boolean, confirmations: Decision[] to record, commit() }. commit() writes the enriched version first when it changed (authored by the caller principal, conditional on the latest version being the one read, so a newer version meets not_latest_version), then ratifies exactly that version by hash through the existing path, returning the stored ratified ProgramContract. Already-ratified-at-this-hash is a no-op success. Unit tests in apps/api/src/operations/start-ratification.test.ts over the in-memory stores.
  depends on: nothing (starts at once)
  touches: apps/api/src/operations/start-ratification.ts, apps/api/src/operations/start-ratification.test.ts, apps/api/src/operations/plan-drafts.ts, apps/api/src/operations/ratification.ts
  - Tests show: prepare writes nothing (stores unchanged) for every refusal and success
  - Unnamed scoped-token latest is refused naming token, version and time; a named token version is accepted
  - Config that adds a field (e.g. secrets) yields enriched=true and commit() puts a new version authored by the user principal and ratifies it by its hash; config adding nothing ratifies the named/latest version as is
  - A not-READY version is refused with its reasons; an unconfirmed irreversible correction is refused naming its decision id, and accepted when confirmed
  - A newer version written between prepare and commit makes commit fail with not_latest_version, writing no ratification
  - Existing plan-drafts and ratification tests pass; npm run typecheck passes

J5: Implement the start: apps/api/src/runner/plan-start.ts (shaped like runner/line-run.ts) and replace J1's stub handler in apps/api/src/operations/start.ts with it. Do not change apps/api/src/operations/dispatch.ts. CHECKS, in order, writing nothing: (1) project, the org's GitHub installation granting the repository; base branch head (repository.baseBranch, else default branch) via branchHead; nightshift.config.json at that head via fileAt (absent = no config; malformed = refusal naming the parse error); (2) prepareStartRatification (J4) with that config; (3) secrets: every name the contract declares has a value in the plane's project secrets (the CLI's remote check in apps/cli/src/commands/run-program.ts assertSecretsHeld, moved), refusal names each missing secret; (4) tier = request.tier ?? contract compute tier ?? config tier ?? 'good'; (5) program branch head via branchHead: present → base is that head; absent → base is the base branch head (the planned cut point); request.expectedHead set and differing from base → refuse 409 `branch_moved` naming both; (6) carriedStrandsOf (J3) with isOnBase answered by GitHub compare(commit, base); (7) a live-run pre-check for the program (refuse 409 naming the live run); (8) checkDispatchAdmission UNCHANGED against the would-be ratified contract, with a deps view whose github.branchHead answers `base` for the program branch when GitHub has none (as the CLI's atDispatchedBase does for startRun), all else real. WRITES, in order: (a) createBranch create-only when absent — created:false at a head other than base refuses `branch_moved` with nothing written to the stores; same head reuses; (b) commit() the ratification; (c) the run (pending, remote, policy, carriedStrands), root node with its plan stamp, the checkpoint record at base (ref name per checkpointRef; the plane writes no git ref), the planned decisions with authority human exactly as packages/execution/src/start-run.ts writes them, the irreversible confirmations as run-program.ts recordConfirmations writes them, and the run.created / checkpoint.created events startRun emits; (d) admitDispatch unchanged (verifies the real head, stores and invokes the dispatch). Remaining post-write failures are races and must be named and leave consistent state: not_latest_version at commit (ref may remain at base, reused next time), ProgramRunLiveError at runs.put → 409 naming the live run, admission refused in admitDispatch → run ended interrupted with the reason as today. Tests in apps/api/src/runner/plan-start.test.ts over the local control plane with the scripted GitHub.
  depends on: J1, J2, J3, J4
  touches: apps/api/src/runner/plan-start.ts, apps/api/src/runner/plan-start.test.ts, apps/api/src/operations/start.ts
  - A user principal starts a READY planned program: version ratified by hash (enriched version put first when the config adds something), branch created at the base head create-only or reused where it stands, carried strands answered through compare, secrets checked, dispatch stored and invoked, response matches StartProgramResponse
  - Refusal tests, each asserting no run, node, checkpoint, decision, version, ratification or ref create was written: not READY, unnamed token-written latest, missing secret, branch at an unexpected head (expectedHead mismatch), admission refusals as today (e.g. a ceiling, repository not granted); and a lost create race (ref exists at another head) writes nothing to the stores
  - Each race path is tested for its named error and resulting state: newer version between prepare and commit, live run at runs.put, admission refused at admitDispatch (run interrupted)
  - Scoped tokens and execution principals get 403 through the HTTP handler
  - The GitHub client is never asked to update, force or delete a ref; dispatch.ts is unchanged
  - npm run typecheck, lint and apps/api tests pass

J6: Add test/src suite (e.g. test/src/planning/plane-start.test.ts) that drives the whole start through the HTTP surface of the local control plane (apps/api/src/testing/local-control-plane.ts) with a scripted GitHub client, as a user principal, and compares the records it writes against a run started the CLI's way (packages/execution startRun with location remote over the same ratified plan and base): run (status, location, policy, carriedStrands), root node plan stamp, checkpoint commit, planned decisions (context, choice, authority human), start events. Differences that are inherent (ids, timestamps, the git checkpoint ref the plane does not write) are normalised and listed in the test. Also cover a second start of the same plan carrying a strand landed by an earlier run, answered through the scripted compare, and a reused existing program branch.
  depends on: J5
  touches: test/src/planning/plane-start.test.ts
  - The suite passes under npm run test and asserts record equivalence field by field after normalisation
  - Carry-over through compare and branch reuse are each exercised
  - No file under test/src/cli or test/src/execution/engine-token.test.ts is changed

J7: Document the as-built boundary. docs/architecture.md: amend A-15a's row (append an '(amended by A-nn: …)' note that the Studio may now start a run through the plane's start) and add a new A-nn row (next free number after the highest existing) for server-side starts: the plane's `program.start` ratifies the named version by hash (config from GitHub at the base head, enriched version authored by the starter per D-03), creates the program branch create-only with a one-repository contents:write token per D-02, answers carry-over through GitHub compare with the rule in core, checks secrets and admission before any write, then writes the ref, the ratification, the run records and dispatches; only the plane writes to GitHub, only the publisher pushes work; scoped tokens and execution roles are refused; the post-write races and what they leave; with the rejected alternatives from the plan (machine client, signed approval link, machine creating its branch, dispatching from the base branch). AGENTS.md: as-built notes for the start module (where it lives, its order of checks then writes, the GitHubStartClient port, the core carry-over rule and its two answerers, the browser-safe startProgram client). Read the merged code first so the notes match it.
  depends on: J5
  touches: docs/architecture.md, AGENTS.md
  - docs/architecture.md has the A-15a amendment and the new A-nn row in the table's existing format
  - AGENTS.md describes the start module's files and order accurately against the merged code
  - npm run lint and any docs/architecture tests (test/src/architecture) pass. Revised after review round 1 (both material findings accepted, minor accepted).

Shape unchanged: J1 (operation, contracts, authorize cells, route stub, clients), J2 (GitHub start port), J3 (carry-over rule into core), J4 (plane-side ratify-for-start, prepare/commit) run at once in disjoint files; J5 composes them; J6 (e2e suite) and J7 (docs) follow J5.

Resolutions:
1. Missing branch vs unchanged admission: checkDispatchAdmission's assertGithubInput refuses a planned program's absent ref (branch_missing). J5's preflight therefore calls checkDispatchAdmission UNCHANGED with a deps view whose github.branchHead answers the planned cut sha (the base branch head) for the program branch when GitHub has none — the same trick the CLI uses for startRun (atDispatchedBase). Every other check (installation, repository grant, ceilings, plan hash against the would-be ratified contract) runs for real. After the ref is created, admitDispatch runs unchanged against real GitHub, so the real head is still verified. No change to dispatch.ts.
2. Write ordering and partial-write guarantees, stated explicitly: ALL checks first (prepare ratification, config, secrets, tier, branch head/expectedHead, carry-over, a live-run pre-check, preflight admission). Then the first write is the GitHub ref create (create-only), so a lost create race at a different head refuses with nothing in the stores; then commit the ratification; then the run records; then admitDispatch. Deterministic refusals (not READY, unnamed token version, missing secret, unexpected head incl. lost create race, admission refusals) therefore write nothing. What remains after writes are races only, each named and leaving a consistent state: a newer version written between prepare and commit (not_latest_version; the ref left at base head is content-free and the next start reuses it); a live run appearing concurrently (ProgramRunLiveError at runs.put after ratification: the ratification of the version the person named is itself their valid, idempotent act); ceilings moving between preflight and admitDispatch (the run ends interrupted with the reason, exactly as line starts today). J5 tests each race's state.
3. Browser-safe client: J1 puts startProgram in a browser-safe module (no node imports) exported from packages/persistence/src/http/browser/index.ts and re-used by the Node planning client, so S-02 and S-03 call the same code.

High risk: J1, J2, J4, J5. J3 medium; J6 medium; J7 low.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN REVIEW: round 2 of 2 — revise (`dec_01M9NM05HH1RBVCFJ736RTN14G`)
  Chose: The job boundaries and dependencies support useful parallel work, and the revised GitHub admission approach fits the existing dispatch code. However, the promised checks-before-writes boundary still omits existing deterministic ratification and policy refusals; these need explicit coverage before this split is built.
- [MATERIAL] Preparation does not include all existing draft ratification eligibility checks. apps/api/src/operations/plan-drafts.ts ratifyDraftVersion refuses a declined draft and a named older version whose hash differs from the latest; prepareRatification itself checks neither. J4 says to use the named version exactly and defers ratifying through that existing path to commit(), while J5 creates the GitHub ref before commit(). Thus a READY but already-declined draft, or an already-stale named version with unchanged config, can create a branch before a deterministic refusal, contrary to acceptance 2 and the claim that only races remain after writes. Include the existing draft-state/latest-hash checks in the write-free preparation, retain commit-time race checks, and test both cases with no ref or store writes. (J4, J5)
- [MATERIAL] The checks phase omits effective routing-policy validation, although the writes phase must populate run.policy. packages/execution/src/start-run.ts calls requireEffectivePolicy before creating anything; packages/core/src/rules/policy.ts rejects a contract narrowing that leaves any role without a route. Neither prepareRatification nor checkDispatchAdmission performs this check, and runner/line-run.ts computes the policy during run construction. Following the specified order therefore permits branch creation and ratification before this deterministic failure. Compute and retain the effective policy during J5's preflight, translate failure into a named refusal, and test an otherwise READY contract whose routing excludes all org routes with no ref, version, ratification or run writes. (J5). An independent examiner reviewed decision dec_01M9NKYRXMRVS9X8999Q7KT5B9 against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** Plan review round 2 raised two material findings: J4's preparation omitted ratifyDraftVersion's declined-draft and stale-named-version checks, and J5's checks omitted requireEffectivePolicy, so both could refuse after the GitHub ref was created. (`dec_01M9NM0BFFMP1R999YC0RETZT3`)
  Chose: Accept both: J4's prepare also runs the draft-state (declined) and named-version-vs-latest-hash checks write-free (commit keeps them as race checks), with tests showing no writes; J5 computes requireEffectivePolicy in preflight, refuses with a named error, and reuses it for run.policy, with a test of a routing narrowing that leaves a role unrouted.. Folded into the delegated job objectives without changing the job split, files or dependencies.
  Weighed: Keep the round-2 plan as written, rejected because both findings are correct against plan-drafts.ts and start-run.ts; they would break 'every refusal before anything is written'
  Reversible.
  Produced: nothing that landed.
- **Strand S-03:** STRAND PLAN: round 1 — 3 jobs, 1 starting at once (`dec_01M9NQ7VPAKREE9D4W5F2C2J7X`)
  Chose: J1: Make `nightshift run {id} --remote` a thin carrier of the owner's yes (A-16, D-05). In apps/cli/src/commands/run-program.ts, runProgram's remote arm (options.remote === true) no longer calls ratifiedForRun/ratifyVersionOf, ensureProgramBranch, assertRemoteReady, requireBaseUnmoved, assertDispatchable, startRun or dispatchRun. Instead: (1) name the version: `options.version ?? files.version.version`; when `--version` was not given and `files.version.author.kind === "scoped"`, refuse with exactly today's words by reusing `refuseScoped` from apps/cli/src/commands/plan.ts (export it) with command "run", exit 1, nothing sent; (2) keep read-only pre-checks that already have today's wording if useful (assertSecretsHeld remote branch, requireConfirmations) — they read the plane only; (3) make ONE call to the plane's start: `startProgram(session.transport, {projectId, programId}, { version, tier?, confirmIrreversible?, idempotencyKey? })` from @nightshift/persistence/http (or the planning client's `start`), with `tier` only when `--compute` was given (parse with the existing parseTier; an invalid value refuses as today), `confirmIrreversible` from `--confirm-irreversible`; (4) print the response's runId as the FIRST line of stdout, then the carried-over lines (same wording as sayCarried today, from response.carriedStrands and response.branch.name), then a line saying the version ratified/started and the branch (created or existing) at baseSha, the tier/dispatch line, and how to watch (`nightshift remote status {id}`, Ctrl-C detaches), then `watchDispatch` exactly as today, its exit code returned; (5) a refusal from the plane (an HTTP error with code and reason, e.g. plan_not_ready, branch_moved, secrets, tier/ceiling refusals, not_latest_version, the scoped-version refusal) prints the plane's reason on stderr as the CLI prints its own refusals today (UsageError/failure path) and exits non-zero with nothing else done; (6) a `program_run_live` refusal keeps today's behaviour: the CLI's `liveRunOf` explains the live run in the same words, and a paused remote run of an earlier plan is cancelled (dispatchCancel, as today) and the start retried once. No local git command runs on the remote path (run.ts's remote branch included; `--push/--no-push` has no effect on it). The local arm (no --remote) and `remote status|pause|resume|cancel` are untouched. Remove code that becomes dead (atDispatchedBase, requireBaseUnmoved, BeforeStart.remote, and in remote.ts assertRemoteReady/dispatchRun/assertDispatchable/related helpers if nothing else uses them), with their unit tests. Update every existing test the change breaks so it holds the new behaviour against the real handler: apps/cli/src/commands/run-program.test.ts, apps/cli/src/commands/remote.test.ts, test/src/cli/reference-audit.test.ts (its remote case), test/src/cli/remote-toolchain.test.ts, and any other suite driving `run --remote`; the local control plane (apps/api/src/testing/local-control-plane.ts) already wires scriptedGitHubStart. Update the module doc comments of run-program.ts/run.ts/index.ts to say what the remote path now does. If the code shows a part of this is wrong, record a DEPARTURE decision before building on it.
  depends on: nothing (starts at once)
  touches: apps/cli/src/commands/run-program.ts, apps/cli/src/commands/run-program.test.ts, apps/cli/src/commands/run.ts, apps/cli/src/commands/remote.ts, apps/cli/src/commands/remote.test.ts, apps/cli/src/commands/plan.ts, apps/cli/src/index.ts, test/src/cli/reference-audit.test.ts, test/src/cli/remote-toolchain.test.ts
  - `nightshift run {id} --remote` makes exactly one POST to the plane's `${PROGRAM}/starts` route and no POST to the dispatch route, no startRun, and no environment.git call (a test drives it with a git runner that throws and asserts it was never called)
  - stdout's first line is the run id from the plane's response, and the output names how to watch it; watchDispatch is then called as today and its exit code returned
  - with no --version and a scoped-token-written latest version, the CLI refuses with the same two lines refuseScoped prints today, sends no start, and exits 1; with --version N the start request carries version N
  - a refusal from the plane prints its reason on stderr and exits non-zero; a program_run_live refusal prints the CLI's live-run words, and a paused earlier-plan remote run is cancelled and the start retried once
  - `nightshift run {id}` without --remote behaves exactly as before: existing local-run suites pass unchanged
  - npm run build, npm run typecheck, npm run lint and the apps/cli and test/src/cli suites pass

J2: Add a command suite test/src/cli/remote-start.test.ts that holds `nightshift run {id} --remote` against the real handler (the local control plane from apps/api/src/testing/local-control-plane.ts with scriptedGitHubStart, driven through the CLI entry as the other test/src/cli suites do, with a planned program put on the plane by a user). Cases: (a) a start with no local clone at all (cwd an empty temp dir, git runner that throws): exit code from watchDispatch path, stdout line 1 is the run id the plane stored, the output names how to watch, the scripted GitHub saw one createBranch for the program branch, the run is location remote with a dispatch; (b) a token-written latest version with no --version is refused with today's words (`was written by the token` … `nightshift run {id} --version N`), no run and no branch made; (c) the same with `--version N` starts version N; (d) a plane refusal (e.g. a missing declared secret or an unmet irreversible confirmation) prints a person-worded reason and exits non-zero with no run; (e) `--confirm-irreversible` and `--compute` reach the plane (the stored dispatch has that tier). Fix nothing in production code except a genuine bug the suite exposes, which you report.
  depends on: J1
  touches: test/src/cli/remote-start.test.ts
  - test/src/cli/remote-start.test.ts exists, uses the real API handler (no mocking of run-program/remote modules), and all its cases pass
  - case (a) asserts no git command ran and that the run id is the first stdout line
  - case (b) asserts the scoped-token refusal words and that nothing was written
  - npm run typecheck and npm run lint pass

J3: Document the as-built change: in AGENTS.md (near the 'The plane's start (program.start, A-75)' notes) add a bullet that `nightshift run {id} --remote` now calls `program.start` once (version from the scratch or --version, tier from --compute, confirmations from --confirm-irreversible), does no local git/branch/push, prints the run id first and watches as before, and that the local run is unchanged; in docs/architecture.md amend A-16 (or the A-75 row) with a one-line note that the CLI's remote run is now a thin carrier of the plane's start (D-05), the CLI's own startRun+dispatch path for remote runs removed. Match the documents' existing style; do not touch docs/programs/.
  depends on: J1
  touches: AGENTS.md, docs/architecture.md
  - AGENTS.md and docs/architecture.md describe the CLI's remote run as calling program.start once with no local git, matching the code merged in J1
  - npm run lint passes and the architecture/doc tests (if any) pass. J1 is necessarily one job: replacing the remote arm breaks the existing suites that drive `run --remote` (run-program.test.ts, remote.test.ts, reference-audit, remote-toolchain), so the same worker must update them to keep the checks green; splitting would leave a red intermediate. J2 (the dedicated end-to-end suite) and J3 (docs) both describe/hold J1's as-built behaviour, so they depend on J1 and run in parallel with each other, touching disjoint files. Design points: the CLI keeps its own scoped-token check (refuseScoped) because AC3 asks for today's words and because naming files.version.version explicitly would otherwise bypass the plane's latest-is-scoped refusal; tier is sent only from --compute so the plane decides contract/config tiers from GitHub, not the laptop; the superseded-paused-run cancel+retry is kept since users rely on it and the plane only refuses program_run_live. S-01's program.start, startProgram client and scriptedGitHubStart are already on this branch.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-03:** STRAND PLAN REVIEW: round 1 of 2 — revise (`dec_01M9NQ92W021PY5JPZJFK6QNDK`)
  Chose: The main implementation and its existing test updates belong together, and J2 and J3 can safely follow in parallel. Coverage is otherwise good, but two concrete interface assumptions must be resolved before these jobs can deliver their stated acceptance.
- [MATERIAL] The promised live-run cancel/retry cannot reuse the existing logic as described. apps/api/src/runner/plan-start.ts liveRefusal emits an HttpError with only prose; apps/api/src/errors.ts consequently omits programId/liveRunId, and persistence/http/errors.ts reconstructs ProgramRunLiveError with empty ids. Also, liveRunOf currently compares against a ratified contract's planHash, whereas the new remote arm bypasses ratification and has the draft contract; the plane may enrich that contract from GitHub before hashing. Assign an explicit solution for obtaining the live run identity and comparing the intended effective plan, with real-handler tests for blocking and superseded paused runs. Any API change needs coordination with S-01 rather than discovering that cross-strand dependency during J1. (J1)
- [MATERIAL] J2's empty-directory CLI-entry case cannot reach the start operation with the planned J1 changes. run.ts calls findProgram without a project, and program-source.ts projectOf requires nightshift.config.json or a committed contract; the run parser in cli.ts has no --project option. Decide how this test supplies project context without a clone (for example a config-only directory), or assign the necessary CLI project-selection support to J1. As written, J2 must either violate its empty-directory acceptance or add unplanned production behavior after J1, wasting a test-only job on an unresolved input contract. (J1, J2). An independent examiner reviewed decision dec_01M9NQ7VPAKREE9D4W5F2C2J7X against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-03:** STRAND PLAN: round 2 — 3 jobs, 1 starting at once (`dec_01M9NQABDC52VGSH1SXKS559HZ`)
  Chose: J1: Make `nightshift run {id} --remote` a thin carrier of the owner's yes (A-16, D-05). In apps/cli/src/commands/run-program.ts, runProgram's remote arm (options.remote === true) no longer calls ratifiedForRun/ratifyVersionOf, ensureProgramBranch, assertRemoteReady, requireBaseUnmoved, assertDispatchable, startRun or dispatchRun. Instead: (1) name the version: `options.version ?? files.version.version`; when `--version` was not given and `files.version.author.kind === "scoped"`, refuse with exactly today's words by reusing `refuseScoped` from apps/cli/src/commands/plan.ts (export it) with command "run", exit 1, nothing sent; (2) read-only pre-checks that already have today's wording may stay (assertSecretsHeld's remote branch, requireConfirmations) — they read the plane only; (3) make ONE call to the plane's start: `startProgram(session.transport, {projectId, programId}, { version, tier?, confirmIrreversible? })` from @nightshift/persistence/http (or the planning client's `start`), with `tier` only when `--compute` was given (parse with the existing parseTier; an invalid value refuses as today), `confirmIrreversible` from `--confirm-irreversible`; (4) print the response's runId as the FIRST line of stdout, then the carried-over lines (same wording as sayCarried today, from response.carriedStrands and response.branch.name), then a line naming the version started and the branch (created or existing) at baseSha, the tier/dispatch line, and how to watch (`nightshift remote status {id}`; Ctrl-C detaches), then `watchDispatch` exactly as today, its exit code returned; (5) a refusal from the plane (an HTTP error with code and reason: plan_not_ready, branch_moved, secrets, tier/ceiling, not_latest_version, the plane's own scoped-version refusal, github_*) prints the plane's reason on stderr as the CLI prints its own refusals today and exits non-zero with nothing else done; (6) LIVE RUN: today the plane's `liveRefusal` in apps/api/src/runner/plan-start.ts is an HttpError carrying only prose, so the client's ProgramRunLiveError arrives with empty ids. Change the plane (S-01's file; a small, compatible change) so both of its program_run_live refusals carry `programId` and `liveRunId` in the error body exactly as apps/api/src/errors.ts already does for ProgramRunLiveError (e.g. throw ProgramRunLiveError, or attach the same fields), keeping the 409 and a person-worded message, and keep apps/api's plan-start tests green (assert the ids). In the CLI, catch ProgramRunLiveError from the start, and keep today's behaviour via `liveRunOf`: its words for a blocking live run; and a PAUSED remote run whose root node's plan hash differs from the plan hash of the version being started (the named version's `planHash` as the plane's draft records it: files.version, or the version fetched by --version) is superseded: cancelled with dispatchCancel as today and the start retried once. Change liveRunOf's signature to take that plan hash instead of a ratified contract. No local git command runs on the remote path (run.ts's remote branch included; `--push/--no-push` has no effect on it). (7) NO CLONE: a person with no clone must be able to start; `run` today finds the project only from nightshift.config.json or a committed contract. Add a `--project <id>` option to the `run` command in apps/cli/src/cli.ts (help text and completion if the command table lists options) passed through run.ts to findProgram's existing `project` option, so `nightshift run {id} --remote --project {projectId}` works from an empty directory. The local arm (no --remote) and `remote status|pause|resume|cancel` are otherwise untouched. Remove code that becomes dead (atDispatchedBase, requireBaseUnmoved, BeforeStart.remote, and in remote.ts assertRemoteReady/dispatchRun/assertDispatchable/helpers if nothing else uses them), with their unit tests. Update every existing test the change breaks so it holds the new behaviour against the real handler (apps/api/src/testing/local-control-plane.ts already wires scriptedGitHubStart): apps/cli/src/commands/run-program.test.ts (including the live-run cases: blocking, and superseded paused earlier-plan run cancelled and retried), apps/cli/src/commands/remote.test.ts, test/src/cli/reference-audit.test.ts (its remote case), test/src/cli/remote-toolchain.test.ts, and any other suite driving `run --remote`. Update the module doc comments of run-program.ts/run.ts/index.ts to say what the remote path now does. If the code shows a part of this is wrong, record a DEPARTURE decision before building on it.
  depends on: nothing (starts at once)
  touches: apps/cli/src/commands/run-program.ts, apps/cli/src/commands/run-program.test.ts, apps/cli/src/commands/run.ts, apps/cli/src/cli.ts, apps/cli/src/commands/completion.ts, apps/cli/src/commands/remote.ts, apps/cli/src/commands/remote.test.ts, apps/cli/src/commands/plan.ts, apps/cli/src/index.ts, apps/api/src/runner/plan-start.ts, apps/api/src/runner/plan-start.test.ts, test/src/cli/reference-audit.test.ts, test/src/cli/remote-toolchain.test.ts
  - `nightshift run {id} --remote` makes exactly one POST to the plane's `${PROGRAM}/starts` route (two only in the superseded-retry case) and no POST to the dispatch route, no startRun, and no environment.git call (a test drives it with a git runner that throws and asserts it was never called)
  - stdout's first line is the run id from the plane's response, and the output names how to watch it; watchDispatch is then called as today and its exit code returned
  - with no --version and a scoped-token-written latest version, the CLI refuses with the same two lines refuseScoped prints today, sends no start, and exits 1; with --version N the start request carries version N
  - the plane's program_run_live refusals carry programId and liveRunId in the body (apps/api test asserts it); the CLI prints its live-run words for a blocking run, and a paused earlier-plan remote run is cancelled and the start retried once, both held by tests against the real handler
  - a refusal from the plane prints its reason on stderr and exits non-zero
  - `nightshift run {id} --remote --project {projectId}` works from a directory with no clone and no nightshift.config.json
  - `nightshift run {id}` without --remote behaves exactly as before: existing local-run suites pass unchanged
  - npm run build, npm run typecheck, npm run lint and the apps/cli, apps/api and test/src/cli suites pass

J2: Add a command suite test/src/cli/remote-start.test.ts that holds `nightshift run {id} --remote` against the real handler (the local control plane from apps/api/src/testing/local-control-plane.ts with scriptedGitHubStart, driven through the CLI entry as the other test/src/cli suites do, with a planned program put on the plane by a user). Cases: (a) a start with no clone at all: cwd an empty temp dir, `--project {projectId}` (added by J1), a git runner that throws: stdout line 1 is the run id the plane stored, the output names how to watch, the scripted GitHub saw one createBranch for the program branch, the run is location remote with a dispatch, and the exit code is watchDispatch's; (b) a token-written latest version with no --version is refused with today's words (`was written by the token` … `nightshift run {id} --version N`), no run and no branch made; (c) the same with `--version N` starts version N; (d) a plane refusal (e.g. a missing declared secret or an unmet irreversible confirmation) prints a person-worded reason and exits non-zero with no run; (e) `--confirm-irreversible` and `--compute` reach the plane (the stored dispatch has that tier). Fix nothing in production code except a genuine bug the suite exposes, which you report.
  depends on: J1
  touches: test/src/cli/remote-start.test.ts
  - test/src/cli/remote-start.test.ts exists, uses the real API handler (no mocking of run-program/remote modules), and all its cases pass
  - case (a) runs from an empty directory, asserts no git command ran and that the run id is the first stdout line
  - case (b) asserts the scoped-token refusal words and that nothing was written
  - npm run typecheck and npm run lint pass

J3: Document the as-built change: in AGENTS.md (near the 'The plane's start (program.start, A-75)' notes) add a bullet that `nightshift run {id} --remote` now calls `program.start` once (version from the scratch or --version, tier from --compute, confirmations from --confirm-irreversible, `--project` for no clone), does no local git/branch/push, prints the run id first and watches as before, keeps the superseded-paused-run cancel and retry, and that the local run is unchanged; note that program_run_live from the start now carries programId/liveRunId. In docs/architecture.md amend A-16 (or the A-75 row) with a one-line note that the CLI's remote run is now a thin carrier of the plane's start (D-05). Match the documents' existing style; do not touch docs/programs/.
  depends on: J1
  touches: AGENTS.md, docs/architecture.md
  - AGENTS.md and docs/architecture.md describe the CLI's remote run as calling program.start once with no local git, matching the code merged in J1
  - npm run lint passes and the architecture/doc tests (if any) pass. Revised for the review: (1) the live run's identity — J1 makes the plane's program_run_live refusals carry programId/liveRunId (the shape apps/api/src/errors.ts already gives ProgramRunLiveError), a small compatible change to S-01's plan-start.ts; S-01's start module is already merged on this branch, so this is a follow-on edit rather than a concurrent one. Superseded is judged against the plan hash of the version being started as the plane's draft records it (an enriched start appends its enriched version as the new latest, so a later start names that hash). (2) No clone — J1 adds `--project` to `run`, passed to findProgram's existing project option, so J2's empty-directory case is reachable. J1 stays one job because swapping the remote arm breaks the existing remote suites, which must be updated in the same change to keep checks green. J2 and J3 follow J1 in parallel on disjoint files.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN: round 1 — 5 jobs, 1 starting at once (`dec_01M9NQAJ60XRMEXEHB5X4EA5PK`)
  Chose: J1: Give the Studio the write ports its acts need, over the existing routes only. (a) In packages/persistence/src/http add browser-safe clients (no node: import), re-exported from ./browser (packages/persistence/src/http/browser/index.ts) and the node index: `createHttpPlanActs({ transport })` with answer(scope, PlanDraftAnswerBody) -> PlanDraftVersionResponse (POST routes.planDraftAnswers, 201), requestChanges(scope, version, note) -> PlanDraft, decline(scope, version, note?) -> PlanDraft, and start(scope, StartProgramRequest) -> StartProgramResponse (delegating to the existing startProgram); and `createHttpDispatchControls({ transport })` with pause/cancel/resume(runScope) -> Dispatch (routes.dispatchPause/Cancel/Resume). Make createHttpPlanning's answerDecision/requestChanges/decline delegate to the new client so the request shapes live once (behaviour unchanged; its tests still pass). Errors surface as the transport's ControlPlaneError with the plane's code and message intact (the UI shows them). (b) In apps/studio/src/studio.tsx add two optional ports to `Studio`, typed from those clients: `planActs?` {answer, requestChanges, decline, start} and `dispatches?` {pause, cancel, resume}, documented like the existing ports (D-01/D-04 amend the read-only rule). Wire both in apps/studio/src/main.tsx over the session transport. (c) In apps/studio/src/test-support.tsx give mountStudio memory implementations of both ports over the memory stores, on by default with an option to turn each off, and with hooks a test can use: answer appends a new draft version authored by the signed-in user (identity subject u1, kind user) with act {kind:'answer',...} and a rewritten contract document (served through the existing `documents` option map, so the page re-reads it), refusing a stale basedOn; requestChanges/decline record the act on the draft through the memory store's update (core's applyPlanDraftAct or equivalent) by the user; start records every request it received (exposed on Mounted, e.g. `starts`), can be scripted to refuse with a given code/message (e.g. irreversible_unconfirmed), and on success records a `ratified` act by the user on the named version, writes a run and a dispatch into the memory stores and returns a StartProgramResponse naming that runId; pause/cancel/resume update the stored dispatch's status and record the calls. Also add any preview-world wiring (apps/studio/src/preview/*) the new optional ports need to keep the preview building.
  depends on: nothing (starts at once)
  touches: packages/persistence/src/http/plan-acts.ts, packages/persistence/src/http/dispatch-controls.ts, packages/persistence/src/http/browser/index.ts, packages/persistence/src/http/index.ts, packages/persistence/src/http/planning.ts, packages/persistence/src/http/*.test.ts, apps/studio/src/studio.tsx, apps/studio/src/main.tsx, apps/studio/src/test-support.tsx, apps/studio/src/preview/**
  - @nightshift/persistence/http/browser exports createHttpPlanActs and createHttpDispatchControls; neither file imports node:*; unit tests with an injected transport assert each method's method, path and body and that a non-2xx answer throws carrying the plane's code and message
  - createHttpPlanning's answerDecision, requestChanges and decline call the new client; existing persistence and CLI tests pass unchanged
  - Studio interface has optional planActs and dispatches ports; main.tsx composes both from the session transport
  - mountStudio provides memory implementations of both ports as specified, with recorded calls and a scriptable start refusal; existing Studio tests pass unchanged
  - npm run build, npm run typecheck, npm run lint pass; npm --workspace @nightshift/studio test (or vitest --project studio/persistence) passes

J2: Make the plan page (apps/studio/src/pages/plan.tsx) act, through the `planActs` port J1 added, with controls rendered from the draft's state; drop the 'This page only reads' copy. (1) Each unanswered decision in the Decisions panel gets an answer form (choose one of its options or write one, optional rationale) calling planActs.answer with basedOn = the latest version the page shows; on success the draft, versions, documents and check queries are invalidated so the new version and its answer appear. (2) Request changes (note required) and decline (optional note) on the latest version, each behind a small confirm with the note field, calling planActs.requestChanges/decline. (3) A run control: names the version it approves ('Ratify and run version N'), and always sends `version` explicitly; when the latest version's author is a scoped token, it says plainly that the version was written by token <name> at <time>, not a person, and that this exact version is what is approved. It offers a tier choice (COMPUTE_TIERS, default the contract's compute tier else 'good', the plane's own fallback) and shows the estimated ceiling cost before the confirmation using the CLI's maths: org ceilings from stores.orgConfigs (orgConfig.compute ?? DEFAULT_COMPUTE_CEILINGS), hours = runHoursOf(contract.costPolicy.maxWallClockSeconds, ceilings), estimateUsd(tier, hours) — put that in a small pure lib function with a unit test. It lists the contract's `corrects` whose corrected decisions are unconfirmed irreversible (core unconfirmedCorrections over stores.decisions.get), each with a checkbox naming the decision id and reversibility, and stays disabled until all are confirmed; it sends confirmIrreversible with those ids and the chosen tier. It is disabled (with the reason shown) unless the check answers READY, the draft is not declined, and the port exists. On success it navigates to /projects/:projectId/programs/:programId/runs/:runId from the response; on a refusal it shows the plane's code and message in a role=alert and stays. All acts render in the existing Recorded acts list with their author (principalLabel), as the CLI's do; answers show in the versions list and the decision row. When `planActs` is absent the page reads as before with a muted note. Styling under the theme rule (existing ui components and theme tokens only; theme-guard/theme-restyle tests pass). Tests: a new jsdom suite (e.g. apps/studio/src/pages/plan-acts.test.tsx) over the memory stores via mountStudio covering: answering a decision (new version appears, answered by the user, form gone); request changes and decline with notes appearing in the acts list with the author; the run control disabled while the check is not ready; a token-written latest version named in the control and sent as `version`; tier and estimated cost shown before confirming and changing with the tier; an unconfirmed irreversible correction blocking until confirmed by name and sent in confirmIrreversible; a scripted refusal shown; success navigating to the run page and the ratified act listed with its author.
  depends on: J1
  touches: apps/studio/src/pages/plan.tsx, apps/studio/src/pages/plan-acts.test.tsx, apps/studio/src/pages/plan.test.tsx, apps/studio/src/components/plan/**, apps/studio/src/lib/plan-start.ts, apps/studio/src/lib/plan-start.test.ts
  - The jsdom suite described passes over the memory stores, including navigation to the run page after an accepted start
  - The start request always carries version, the chosen tier and confirmIrreversible for every unconfirmed irreversible correction; the cost shown equals estimateUsd(tier, runHoursOf(maxWallClockSeconds, ceilings)) and is visible before the confirm
  - Run control disabled unless check READY and draft not declined; disabled reason shown
  - Every act (changes_requested, declined, ratified, answers as versions) renders with its author
  - Existing plan.test.tsx, theme tests and all Studio tests pass; npm run build, typecheck, lint pass

J3: Give the run page (apps/studio/src/pages/run.tsx) D-04's controls over the existing dispatch routes, through the `dispatches` port J1 added: read the run's dispatch from stores.dispatches; show Pause when the dispatch is live/running, Resume when it is paused, and Cancel while the run is not terminal (cancel behind a confirm saying the run ends cancelled once its machine stops); disable while a call is in flight; on success invalidate the run and dispatch queries; on a refusal show the plane's code and message in a role=alert. No controls when the run has no dispatch (a local run) or the port is absent. Put the controls in a component under apps/studio/src/components/run/ (e.g. dispatch-controls.tsx). Styling under the theme rule. Tests: a jsdom suite (e.g. apps/studio/src/components/run/dispatch-controls.test.tsx or pages/run-controls.test.tsx) over the memory stores via mountStudio: pause on a running dispatch, resume on a paused one, cancel with confirm, no controls for a run with no dispatch, a refusal shown.
  depends on: J1
  touches: apps/studio/src/pages/run.tsx, apps/studio/src/components/run/dispatch-controls.tsx, apps/studio/src/components/run/dispatch-controls.test.tsx
  - The run page shows pause/resume/cancel according to the dispatch's status and calls the dispatches port; none for a run without a dispatch
  - Refusals are shown with the plane's message; state refreshes after success
  - New jsdom suite passes; existing run tests and theme tests pass; npm run build, typecheck, lint pass

J4: Prove the Studio's acts against the local instance: add test/src/planning/studio-acts.test.ts which starts the local control plane (startLocalControlPlane from @nightshift/api/testing, with scriptedGitHubStart and a recording dispatcher, as test/src/planning/plane-start.test.ts does) and drives it through exactly the clients the Studio composes in main.tsx (createHttpPlanActs and createHttpDispatchControls from @nightshift/persistence/http/browser, plus createHttpStores for reads) as a user principal: answer a decision (a new version authored by the user, act answer, check re-read); request changes with a note and decline a second draft with a note, reading the draft's acts back with the user as author; a scoped token writes the latest version, then a start without a version is refused scoped_version_unnamed and a start naming that version with a tier is accepted, the dispatch is accepted, the draft ends ratified with a `ratified` act by the user, and the run exists at the returned runId; an unconfirmed irreversible correction is refused irreversible_unconfirmed if setting one up is practical (else say so in the test's header); then pause, resume and cancel through the dispatch controls change the dispatch as the plane answers. (The test project may not import apps/studio, so the Studio's own pages are proven in jsdom by J2/J3; this suite proves the same clients against the real handler, authorize included.) Do not touch test/src/cli/**.
  depends on: J1
  touches: test/src/planning/studio-acts.test.ts
  - test/src/planning/studio-acts.test.ts passes under npm run test, offline, with no real GitHub or real dispatch
  - It uses only the browser clients the Studio composes for writes, and asserts each act's author is the user principal
  - npm run typecheck and lint pass

J5: Record what was built: in AGENTS.md add an as-built note beside the existing program.start (A-75) note describing the Studio's acts (plan page answer/request changes/decline/ratify-and-run via the planActs port, the cost estimate maths, the token-written version rule, irreversible confirmations, navigation; run page pause/resume/cancel via the dispatches port; memory implementations in test-support; the local-instance suite test/src/planning/studio-acts.test.ts). In docs/architecture.md add a short amendment note that D-P21-04's read-only plan page is superseded by D-01/D-04 of this program (the Studio answers, requests changes, declines, ratifies and starts, and pauses/resumes/cancels runs, every write through a route authorize names), next to the A-15a/A-75 note; do not edit anything under docs/programs/. Update apps/studio/README.md if it says the Studio only reads. Read the merged code to describe it accurately.
  depends on: J2, J3, J4
  touches: AGENTS.md, docs/architecture.md, apps/studio/README.md
  - AGENTS.md and docs/architecture.md describe the Studio's acts accurately against the merged code; nothing under docs/programs/ changed
  - npm run lint and the architecture tests (test/src/architecture) pass. S-01's program.start, its browser-safe startProgram client and the dispatch routes are already on this branch, so the strand is Studio UI plus the thin client/port layer it needs. J1 is the shared foundation (browser clients in persistence, Studio port types, main.tsx wiring, memory implementations in test-support) and owns every shared file, so J2 (plan page), J3 (run page) and J4 (local-instance suite in test/src) can then run in parallel on disjoint files. The architecture rules forbid test/ importing apps/studio, so 'against the local instance' is proven by J4 driving the very clients the Studio composes against the real handler (authorize included), while the pages themselves are proven in jsdom by J2/J3. Ratify-and-run is one control because program.start ratifies the version it names; no separate ratify call. The Studio always sends the tier it priced, defaulting to the contract's tier else 'good' (plan-start's own fallback); it cannot see nightshift.config.json, so a config-only tier is not the default — a person picks it. J5 docs last, small, after the code it describes.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-03:** STRAND PLAN REVIEW: round 2 of 2 — sound (`dec_01M9NQBCQN8ERWM0QCCC41VP8D`)
  Chose: The split covers all three strand acceptance criteria, including a reachable no-clone path and the structured live-run errors needed to preserve cancellation and retry. J1 keeps the coupled implementation and existing-suite updates together so its merge can stand alone; J2 and J3 then provide command-level proof and as-built documentation on disjoint files, with the S-01 follow-on edit explicitly accounted for.. An independent examiner reviewed decision dec_01M9NQABDC52VGSH1SXKS559HZ against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN REVIEW: round 1 of 2 — revise (`dec_01M9NQBXETACK4K32Q1E03GTAV`)
  Chose: The shared foundation followed by parallel plan-page, run-page and local-handler jobs is a sensible split, and the existing start client supports it. Two gaps remain: the promised conversation review surface is absent, and the run controls do not account for asynchronous dispatch transitions.
- [MATERIAL] The strand promises that the plan link lets the person read the conversation before approving, but the existing plan page never fetches or renders it: usePlanDocuments in apps/studio/src/pages/plan.tsx loads only contract texts and the latest plan. J2 adds acts without adding conversation retrieval/rendering or tests, so completing these jobs leaves that part of the review surface missing. Include the kept conversation through the existing documents port and verify it is readable before starting. (J2)
- [MATERIAL] J3 specifies invalidation only immediately after a control call, which does not cover the real pause lifecycle. apps/api/src/operations/dispatch.ts returns stopping for an existing machine; only a later runner/reconciler update makes it stopped with failure.code paused. apps/studio/src/lib/live.ts never invalidates a dispatch query, so the page can remain stuck at stopping and never offer Resume without a reload. Specify ongoing dispatch refresh through these transitions and test running -> stopping -> stopped -> resume, with realistic memory fixtures and local-handler lifecycle setup. There is no paused dispatch status; resume also requires a retained snapshot, so a recording dispatcher and an immediate pause/resume sequence alone do not prove this flow. (J1, J3, J4). An independent examiner reviewed decision dec_01M9NQAJ60XRMEXEHB5X4EA5PK against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN: round 2 — 5 jobs, 1 starting at once (`dec_01M9NQDHHD4SG71JBZ12BJ8TWT`)
  Chose: J1: Give the Studio the write ports its acts need, over the existing routes only. (a) In packages/persistence/src/http add browser-safe clients (no node: import), re-exported from ./browser (packages/persistence/src/http/browser/index.ts) and the node index: `createHttpPlanActs({ transport })` with answer(scope, PlanDraftAnswerBody) -> PlanDraftVersionResponse (POST routes.planDraftAnswers, 201), requestChanges(scope, version, note) -> PlanDraft, decline(scope, version, note?) -> PlanDraft, and start(scope, StartProgramRequest) -> StartProgramResponse (delegating to the existing startProgram); and `createHttpDispatchControls({ transport })` with pause/cancel/resume(runScope) -> Dispatch (routes.dispatchPause/Cancel/Resume). Make createHttpPlanning's answerDecision/requestChanges/decline delegate to the new client so the request shapes live once (behaviour unchanged; its tests still pass). Errors surface as the transport's ControlPlaneError with the plane's code and message intact (the UI shows them). (b) In apps/studio/src/studio.tsx add two optional ports to `Studio`, typed from those clients: `planActs?` {answer, requestChanges, decline, start} and `dispatches?` {pause, cancel, resume}, documented like the existing ports (D-01/D-04 amend the read-only rule). Wire both in apps/studio/src/main.tsx over the session transport. (c) In apps/studio/src/test-support.tsx give mountStudio memory implementations of both ports over the memory stores, on by default with an option to turn each off, and with hooks a test can use: answer appends a new draft version authored by the signed-in user (identity subject u1, kind user) with act {kind:'answer',...} and a rewritten contract document (served through the existing `documents` option map, so the page re-reads it), refusing a stale basedOn; requestChanges/decline record the act on the draft through the memory store's update (core's applyPlanDraftAct or equivalent) by the user; start records every request it received (exposed on Mounted, e.g. `starts`), can be scripted to refuse with a given code/message (e.g. irreversible_unconfirmed), and on success records a `ratified` act by the user on the named version, writes a run and a dispatch into the memory stores and returns a StartProgramResponse naming that runId. The dispatch controls mirror the plane's transitions in apps/api/src/operations/dispatch.ts as far as a fake can, using core's dispatch rules where they exist (transitionDispatch, mayResume, beginReplacement or equivalents): pause of a running dispatch answers `stopping` (not an immediate stop); cancel likewise; resume refused (cannot_resume, with mayResume's reason) unless mayResume allows it, else a replacement attempt with reason resume; every call recorded. Tests then advance a `stopping` dispatch to `stopped` (failure code paused, snapshot retained) by writing the memory store, as the runner/reconciler would. Also add any preview-world wiring (apps/studio/src/preview/*) the new optional ports need to keep the preview building.
  depends on: nothing (starts at once)
  touches: packages/persistence/src/http/plan-acts.ts, packages/persistence/src/http/dispatch-controls.ts, packages/persistence/src/http/browser/index.ts, packages/persistence/src/http/index.ts, packages/persistence/src/http/planning.ts, packages/persistence/src/http/*.test.ts, apps/studio/src/studio.tsx, apps/studio/src/main.tsx, apps/studio/src/test-support.tsx, apps/studio/src/preview/**
  - @nightshift/persistence/http/browser exports createHttpPlanActs and createHttpDispatchControls; neither file imports node:*; unit tests with an injected transport assert each method's method, path and body and that a non-2xx answer throws carrying the plane's code and message
  - createHttpPlanning's answerDecision, requestChanges and decline call the new client; existing persistence and CLI tests pass unchanged
  - Studio interface has optional planActs and dispatches ports; main.tsx composes both from the session transport
  - mountStudio provides memory implementations of both ports as specified: recorded calls, a scriptable start refusal, pause answering stopping, resume gated by mayResume; existing Studio tests pass unchanged
  - npm run build, npm run typecheck, npm run lint pass; the studio and persistence vitest projects pass

J2: Make the plan page (apps/studio/src/pages/plan.tsx) the whole review surface and make it act, through the `planActs` port J1 added, with controls rendered from the draft's state; drop the 'This page only reads' copy. (0) Conversation: the page today loads only contract texts and the latest plan document; also load the latest version's kept conversation (latest.conversation?.sha256) through the existing `documents` port and render it in its own panel (Markdown component), with a muted note when the version has no conversation or it is not retrievable; it is readable on the page before any start. (1) Each unanswered decision in the Decisions panel gets an answer form (choose one of its options or write one, optional rationale) calling planActs.answer with basedOn = the latest version the page shows; on success the draft, versions, documents and check queries are invalidated so the new version and its answer appear. (2) Request changes (note required) and decline (optional note) on the latest version, each behind a small confirm with the note field, calling planActs.requestChanges/decline. (3) A run control: names the version it approves ('Ratify and run version N'), and always sends `version` explicitly; when the latest version's author is a scoped token, it says plainly that the version was written by token <name> at <time>, not a person, and that this exact version is what is approved. It offers a tier choice (COMPUTE_TIERS, default the contract's compute tier else 'good', the plane's own fallback in apps/api/src/runner/plan-start.ts) and shows the estimated ceiling cost before the confirmation using the CLI's maths (apps/cli/src/commands/remote.ts dispatchCost): org ceilings from stores.orgConfigs (orgConfig.compute ?? DEFAULT_COMPUTE_CEILINGS), hours = runHoursOf(contract.costPolicy.maxWallClockSeconds, ceilings), estimateUsd(tier, hours) — put that in a small pure lib function with a unit test. It lists the contract's `corrects` whose corrected decisions are unconfirmed irreversible (core unconfirmedCorrections over stores.decisions.get, as start-ratification.ts does), each with a checkbox naming the decision id and reversibility, and stays disabled until all are confirmed; it sends confirmIrreversible with those ids and the chosen tier. It is disabled (with the reason shown) unless the check answers READY, the draft is not declined, and the port exists. On success it navigates to /projects/:projectId/programs/:programId/runs/:runId from the response; on a refusal it shows the plane's code and message in a role=alert and stays. All acts render in the existing Recorded acts list with their author (principalLabel), as the CLI's do; answers show in the versions list and the decision row. When `planActs` is absent the page reads as before with a muted note. Styling under the theme rule (existing ui components and theme tokens only; theme-guard/theme-restyle tests pass). Tests: a new jsdom suite (e.g. apps/studio/src/pages/plan-acts.test.tsx) over the memory stores via mountStudio covering: the conversation rendered (and the no-conversation note); answering a decision (new version appears, answered by the user, form gone); request changes and decline with notes appearing in the acts list with the author; the run control disabled while the check is not ready; a token-written latest version named in the control and sent as `version`; tier and estimated cost shown before confirming and changing with the tier; an unconfirmed irreversible correction blocking until confirmed by name and sent in confirmIrreversible; a scripted refusal shown; success navigating to the run page and the ratified act listed with its author.
  depends on: J1
  touches: apps/studio/src/pages/plan.tsx, apps/studio/src/pages/plan-acts.test.tsx, apps/studio/src/pages/plan.test.tsx, apps/studio/src/components/plan/**, apps/studio/src/lib/plan-start.ts, apps/studio/src/lib/plan-start.test.ts
  - The plan page renders the latest version's kept conversation from the documents port, tested
  - The jsdom suite described passes over the memory stores, including navigation to the run page after an accepted start
  - The start request always carries version, the chosen tier and confirmIrreversible for every unconfirmed irreversible correction; the cost shown equals estimateUsd(tier, runHoursOf(maxWallClockSeconds, ceilings)) and is visible before the confirm
  - Run control disabled unless check READY and draft not declined; disabled reason shown
  - Every act (changes_requested, declined, ratified, answers as versions) renders with its author
  - Existing plan.test.tsx, theme tests and all Studio tests pass; npm run build, typecheck, lint pass

J3: Give the run page (apps/studio/src/pages/run.tsx) D-04's controls over the existing dispatch routes, through the `dispatches` port J1 added. Read the run's dispatch from stores.dispatches in its own query. Offer Pause while the dispatch is live (requested/provisioning/ready/running), Cancel while the run is not terminal and the dispatch is not terminal (cancel behind a confirm saying the run ends cancelled once its machine stops), and Resume when the dispatch is stopped and core's mayResume(dispatch, now) allows it and the run is not terminal (there is no 'paused' status: a pause ends stopped with failure code paused; see apps/api/src/operations/dispatch.ts pauseDispatch/resumeDispatch and packages/core/src/rules/dispatch.ts). While the dispatch is in a transitional status (requested, provisioning, stopping), keep refetching the dispatch (refetchInterval at the Studio's pollMs, as the run page's live polling does) so `stopping` becomes `stopped` and Resume appears without a reload; show the transitional status ('stopping…') with controls disabled meanwhile. Disable while a call is in flight; on success invalidate the run and dispatch queries; on a refusal show the plane's code and message in a role=alert. No controls when the run has no dispatch (a local run) or the port is absent. Put the controls in a component under apps/studio/src/components/run/ (e.g. dispatch-controls.tsx). Styling under the theme rule. Tests: a jsdom suite (e.g. apps/studio/src/components/run/dispatch-controls.test.tsx) over the memory stores via mountStudio with a small pollMs: running -> Pause -> shows stopping -> the test writes the dispatch stopped (failure code paused, snapshot retained, as the runner would) -> Resume appears without remount -> Resume calls the port; cancel with confirm; Resume absent when mayResume refuses (e.g. no retained snapshot); no controls for a run with no dispatch; a refusal shown.
  depends on: J1
  touches: apps/studio/src/pages/run.tsx, apps/studio/src/components/run/dispatch-controls.tsx, apps/studio/src/components/run/dispatch-controls.test.tsx
  - The run page shows pause/resume/cancel according to the dispatch's status and mayResume, and calls the dispatches port; none for a run without a dispatch
  - A transitional dispatch is re-read until it settles: the running -> stopping -> stopped -> resume sequence is tested without remounting
  - Refusals are shown with the plane's message; state refreshes after success
  - New jsdom suite passes; existing run tests and theme tests pass; npm run build, typecheck, lint pass

J4: Prove the Studio's acts against the local instance: add test/src/planning/studio-acts.test.ts which starts the local control plane (startLocalControlPlane from @nightshift/api/testing, with scriptedGitHubStart and a recording dispatcher, as test/src/planning/plane-start.test.ts does) and drives it through exactly the clients the Studio composes in main.tsx (createHttpPlanActs and createHttpDispatchControls from @nightshift/persistence/http/browser, plus createHttpStores for reads) as a user principal: answer a decision (a new version authored by the user, act answer, check re-read); request changes with a note and decline a second draft with a note, reading the draft's acts back with the user as author; a scoped token writes the latest version, then a start without a version is refused scoped_version_unnamed and a start naming that version with a tier is accepted, the dispatch is accepted (the recording dispatcher saw a provision), the draft ends ratified with a `ratified` act by the user, and the run exists at the returned runId; an unconfirmed irreversible correction is refused irreversible_unconfirmed if setting one up is practical (else say so in the test's header). Then the dispatch lifecycle as the plane really runs it: bring the dispatch to running the way the runner does (its heartbeat/status route as the execution principal, or the plane's own stores where that is how existing suites do it), pause through the Studio's client and see `stopping`, settle it to `stopped` with failure code paused and a retained snapshot as the runner/reconciler would, resume through the client and see a replacement attempt with reason resume and a second provision; and cancel through the client. (The test project may not import apps/studio, so the Studio's own pages are proven in jsdom by J2/J3; this suite proves the same clients against the real handler, authorize included.) Do not touch test/src/cli/**.
  depends on: J1
  touches: test/src/planning/studio-acts.test.ts
  - test/src/planning/studio-acts.test.ts passes under npm run test, offline, with no real GitHub or real dispatch
  - It uses only the browser clients the Studio composes for writes, and asserts each act's author is the user principal
  - The pause -> stopping -> stopped -> resume -> cancel lifecycle is exercised against the real handler with realistic runner-side transitions
  - npm run typecheck and lint pass

J5: Record what was built: in AGENTS.md add an as-built note beside the existing program.start (A-75) note describing the Studio's acts (plan page conversation panel and answer/request changes/decline/ratify-and-run via the planActs port, the cost estimate maths, the token-written version rule, irreversible confirmations, navigation; run page pause/resume/cancel via the dispatches port with dispatch polling through transitions; memory implementations in test-support; the local-instance suite test/src/planning/studio-acts.test.ts). In docs/architecture.md add a short amendment note that D-P21-04's read-only plan page is superseded by D-01/D-04 of this program (the Studio answers, requests changes, declines, ratifies and starts, and pauses/resumes/cancels runs, every write through a route authorize names), next to the A-15a/A-75 note; do not edit anything under docs/programs/. Update apps/studio/README.md if it says the Studio only reads. Read the merged code to describe it accurately.
  depends on: J2, J3, J4
  touches: AGENTS.md, docs/architecture.md, apps/studio/README.md
  - AGENTS.md and docs/architecture.md describe the Studio's acts accurately against the merged code; nothing under docs/programs/ changed
  - npm run lint and the architecture tests (test/src/architecture) pass. Round 2: J2 now loads and renders the kept conversation through the documents port (the review surface promised reading it); J1's dispatch fakes mirror the plane's real transitions (pause answers stopping, resume gated by mayResume), J3 polls a transitional dispatch until it settles and tests running->stopping->stopped->resume without remounting, and J4 exercises that lifecycle against the real handler with runner-side transitions. Split unchanged otherwise: S-01's program.start, startProgram client and dispatch routes are already on this branch; J1 owns every shared file so J2/J3/J4 run in parallel on disjoint files; test/ may not import apps/studio, so J4 proves the Studio's exact clients against the real handler while J2/J3 prove the pages in jsdom. Ratify-and-run is one control because program.start ratifies the version it names. The Studio always sends the tier it priced (contract's tier else 'good', plan-start's fallback). Docs last.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN REVIEW: round 2 of 2 — revise (`dec_01M9NQEWCC41A909M5NETA53KR`)
  Chose: The split covers the plan-review acceptance and gives J2, J3 and J4 useful, disjoint work after J1 supplies their shared ports and fixtures. One dispatch-state restriction in J3 would leave a paused run impossible to cancel from the Studio, contrary to D-04 and the existing route's behavior.
- [MATERIAL] J3 offers Cancel only when the dispatch is nonterminal, but a paused run has a terminal `stopped` dispatch while the run remains live. apps/api/src/operations/dispatch.ts explicitly supports cancelling this state: cancelDispatch calls followCancelledRun for an already terminal dispatch, ending the run immediately and freeing the program's live-run slot. As written, the Studio loses Cancel after Pause settles; if mayResume refuses (for example, no retained snapshot), the user has no available control to end that live run. Allow cancellation of a nonterminal run even when its dispatch is stopped, mirror that behavior in J1's memory port, and cover pause -> stopped -> cancel in the jsdom and local-handler suites, including when resume is unavailable. (J1, J3, J4). An independent examiner reviewed decision dec_01M9NQDHHD4SG71JBZ12BJ8TWT against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** Plan review round 2 asked that a paused run (stopped dispatch, live run) stay cancellable from the Studio. (`dec_01M9NQGNFKF8C9JSV9WD6RJPTB`)
  Chose: Took the finding into J1 (memory fake), J3 (Cancel whenever the run is not terminal) and J4 (pause -> stopped -> cancel with resume refused against the real handler).. D-04 says a device that can start a run must be able to stop one; the existing route already ends such a run.
  Weighed: Keep Cancel only for non-terminal dispatches, rejected because A paused run that cannot resume would have no control to end it, though the cancel route supports it (followCancelledRun).
  Reversible.
  Produced: nothing that landed.
- **Job node_01M9NQBXDZBZF98WXKV84S9ME7:** DEPARTURE: the job asked the live-run cases (blocking, superseded paused earlier-plan run) in apps/cli/src/commands/run-program.test.ts to be held against the real handler. The layer table forbids apps/cli from referencing apps/api, so the real-handler cases live in test/src/cli/run-remote.test.ts; apps/cli's run-program.test.ts holds only what the CLI decides with the plane's answer fixed. (`dec_01M9NRCXPH3XP93YB3DXSVRR0S`)
  Chose: Real-handler remote tests in test/src/cli; fake-transport tests in apps/cli. Respects the architecture layer rule while still testing both live-run behaviours against the production handler.
  Weighed: Real handler inside apps/cli tests, rejected because apps/cli may not reference apps/api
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
| claude | claude-opus-5-5 | work | 7 | 18694305 | 112307 | 8.91 | 7: $8.91 | none | provider-reported; 7 of 7 attempts valued |
| codex | gpt-6-astra | examine | 13 | 6787970 | 20535 | unknown | none | none | unknown; 0 of 13 attempts valued |
| claude | claude-sonnet-5-5 | work | 20 | 25058625 | 278481 | 11.94 | 20: $11.94 | none | provider-reported; 20 of 20 attempts valued |
| claude | claude-opus-5-5 | root | 1 | 17291594 | 18732 | 5.88 | 1: $5.88 | none | provider-reported; 1 of 1 attempts valued |

## Where the time went

Elapsed not observed (as of 2026-12-12T19:00:28.900Z); elapsed is the run's window and phase figures below are interval unions. Peak concurrency 6.

- **summed work (overlapping; not elapsed):** 2h 44m, each closed work interval counted in full

- **By phase (union, counted once):** work 1h 06m, wait 1h 19m, queue 14m 04s, integration 53m 19s, examination 12m 04s, setup 12.3s, startup 35.5s, verification 45m 15s
- **Wait by blocker kind:** strand 1h 01m, parent_slot 9m 07s, job 41m 33s
- **Unattributed:** not observed. **Ambiguous (open or incomplete, in no union):** 1h 52m
- **Endings:** integrated 3, merged 20, integration conflict 0, verification failed 0, failed 0, deferred 0, examination stopped 4, examination skipped 0, other 0

Observed chain (not a claim about a faster schedule): covers 1h 51m of not observed, coverage not observed, complete; 0 ambiguous step(s).

1. node_01M9NKMS3FFASV13H599CMPZSH integration 2026-12-12T18:53:09.392Z to 2026-12-12T19:00:24.889Z (7m 15s, via end)
1. node_01M9NKMRR4TEDW23QEVFWYC6RS integration 2026-12-12T18:46:06.839Z to 2026-12-12T18:53:09.373Z (7m 03s, via queue_order)
1. node_01M9NKMS3FFASV13H599CMPZSH integration 2026-12-12T18:38:14.644Z to 2026-12-12T18:46:06.801Z (7m 52s, via queue_order)
1. node_01M9NKMRR4TEDW23QEVFWYC6RS integration 2026-12-12T18:30:45.749Z to 2026-12-12T18:38:14.611Z (7m 29s, via queue_order)
1. node_01M9NKMRR4TEDW23QEVFWYC6RS work 2026-12-12T18:09:41.201Z to 2026-12-12T18:30:45.310Z (21m 04s, via work)
1. node_01M9NKMRR4TEDW23QEVFWYC6RS startup 2026-12-12T18:09:39.936Z to 2026-12-12T18:09:41.200Z (1.3s, via attempt)
1. node_01M9NKMRR4TEDW23QEVFWYC6RS wait 2026-12-12T17:08:38.477Z to 2026-12-12T18:09:39.936Z (1h 01m, via attempt)
1. node_01M9NKMPV415BQTZVTJFAVHBZD integration 2026-12-12T18:02:24.865Z to 2026-12-12T18:09:39.208Z (7m 14s, via dependency)
1. node_01M9NKMPV415BQTZVTJFAVHBZD work 2026-12-12T18:00:52.331Z to 2026-12-12T18:02:24.448Z (1m 32s, via work)
1. node_01M9NKMPV415BQTZVTJFAVHBZD startup 2026-12-12T18:00:51.576Z to 2026-12-12T18:00:52.330Z (0.8s, via attempt)
1. node_01M9NKMPV415BQTZVTJFAVHBZD wait 2026-12-12T18:00:51.467Z to 2026-12-12T18:00:51.576Z (0.1s, via attempt)
1. node_01M9NKMPV415BQTZVTJFAVHBZD integration 2026-12-12T17:53:02.786Z to 2026-12-12T18:00:50.727Z (7m 48s, via retry)
1. node_01M9NKMPV415BQTZVTJFAVHBZD work 2026-12-12T17:51:02.478Z to 2026-12-12T17:53:02.358Z (2m 00s, via work)
1. node_01M9NKMPV415BQTZVTJFAVHBZD startup 2026-12-12T17:51:01.442Z to 2026-12-12T17:51:02.478Z (1.0s, via attempt)
1. node_01M9NKMPV415BQTZVTJFAVHBZD wait 2026-12-12T17:51:01.317Z to 2026-12-12T17:51:01.442Z (0.1s, via attempt)
1. node_01M9NKMPV415BQTZVTJFAVHBZD integration 2026-12-12T17:42:28.518Z to 2026-12-12T17:51:00.643Z (8m 32s, via retry)
1. node_01M9NKMPV415BQTZVTJFAVHBZD work 2026-12-12T17:08:38.174Z to 2026-12-12T17:42:28.095Z (33m 50s, via work)
1. node_01M9NKMPV415BQTZVTJFAVHBZD startup 2026-12-12T17:08:36.664Z to 2026-12-12T17:08:38.173Z (1.5s, via attempt)
1. node_01M9NKMPV415BQTZVTJFAVHBZD wait 2026-12-12T17:08:36.518Z to 2026-12-12T17:08:36.663Z (0.1s, via attempt)

## Delivery

20 work item(s) and 0 repair job(s) in 3 strand(s); 20 attempt(s), 13 helper call(s).

- **First-attempt success:** all jobs: 20/20 (100%), 0 unfinished; coverage complete
- **Excluding repair jobs:** jobs: 20/20 (100%), 0 unfinished
- **Outcomes:** landed 20; failed by none
- **Rework:** 0 attempt(s), each counted once
  - unknown cause: 0 attempt(s); input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed
- **First attempts:** input 25058625, output 278481 tokens (complete coverage: complete 20); estimated not observed, reported $11.94 (provider-reported)
- **All rework:** input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed

## Human verdict

A person's one-click verdict on whether the run worked. It is not a verification and says nothing about why.

- Verdict: **not rated**
- This program: 0 of 0 ended run(s) rated; 0 worked, 0 did not; positive share among rated n/a; 0 unrated.

## Review

- **Coverage:** 3 node(s) examined, 20 examined by strand, 0 landed unexamined, 0 skipped; 7 examination(s) (passed 3, findings_raised 4)
- **Dispositions:** 7 unique finding(s); latest fixed 7; rulings none. fixed means the finding was not raised again; upheld means the arbiter agreed. Neither is independently established truth.
- **Overhead by role (apart from repairs):**
  - examiner: 7 call(s); input 4759157, output 13770 tokens (partial coverage: partial 7); estimated not observed, reported not observed; 7 unpriced
  - answerer: 0 call(s); input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed
  - arbiter: 0 call(s); input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed
  - plan review: 6 call(s); input 2028813, output 6765 tokens (partial coverage: partial 6); estimated not observed, reported not observed; 6 unpriced
- **Repairs caused by review:** 4 attempt(s); input 3999059, output 14084 tokens (partial coverage: partial 4); estimated not observed, reported $1.40 (provider-reported)
- **Linkage:** findings linked 7; 0 helper call(s) unlinked; 0 repair(s) without findings

## Machine

- **Lifetime:** not observed (coverage unknown; 0 observed ending(s), 0 runner-only ending(s); last machine ending not observed, last runner ending not observed; 1 attempt(s) without an observed end; gaps between attempts 0.0s)
  - attempt 1 (dispatch): machine end unobserved, runner not ended
- **Instance:** $1.69 for 6875s (runner-metered 6875s), runner-metered seconds; machine end unobserved (lower bound) (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2; unknown)
- **Volume:** $0.04 for 6889.871s, open (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2)
- **Total:** $1.74 (Instance: 6875 s from runner-metered seconds; machine end unobserved (lower bound) at 0.88704 USD/h (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2); volume: 6889.871 s from request to asOf (not yet deleted) at 0.021917808219178082 USD/h (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2).)
- **Recorded spend:** {"estimatedUsd":21.814987397260275,"ceilingSeconds":86400,"meteredUsd":1.7358569254185694,"meteredSeconds":6875}; computed $1.74 against metered $1.74 over 6875s (computedUsd prices instance and volume together over spend.meteredSeconds, as meteredUsd does; the components above use each one's own observed lifetime.)
- **Occupancy:** coverage partial; busy 0.0s at least, idle not claimed (No attempt has an observed machine end (terminatedAt), so idle time is not claimed; busy time is observed busy time, at least.), provisioning 2m 08s, setup 7.607s; peak 0 concurrent occupant(s)
- **Per-node shares:** none. No attempt has an observed machine end (terminatedAt), so cost cannot be apportioned to nodes. Each observed-closed attempt costs its observed machine lifetime (terminatedAt - startedAt) at the instance rate, split by occupied time within that same window (concurrent occupants share each moment equally). The cost of attempts without an observed machine end (open, or machine end unobserved) is never apportioned and is listed per attempt, together with unoccupied time within closed attempts and the whole volume, as unapportioned.

## Request evidence

Per-request ledgers are stored as artifacts. Fetch one through the authorized download route:
operation `artifact.createDownloadUrl`, `POST .../artifacts/{artifactId}/download-url`.

| Attempt | Artifacts | Ids |
|---|---|---|
| node_01M9NKMPV415BQTZVTJFAVHBZD work #1 | 26 | art_01M9NKPT3CAMRB75ARRECVY6FZ, art_01M9NKSAYPZ4FWGC9E09HVCACV, art_01M9NKVMF38FZ14E8PQD8YXW3T, art_01M9NKXXE80BZ1NBRFPE9FF699, art_01M9NM0NARME3NARJEYAYY2578, art_01M9NM2XY7GK5Z1EAVW9F6QBR4, art_01M9NM57TDERVMZZ3QWV7KPQBY, art_01M9NM7ZPWY90JYT1QB0ZTDXNY, art_01M9NMAQKD6JWEV3SGH3FX3R3W, art_01M9NMD83DGRFZZ31R9FYA8W3N, art_01M9NMFA2XD6RYAXNW7PRD2Q0B, art_01M9NMJ1ZDV8VB60W13DR9SFRD, art_01M9NMM6SWTN4JP1BDKJV5RGHC, art_01M9NMPMF2HXPQ8ZPQV8AC2803, art_01M9NMSCBGH9R6EN4BQ0N66MN3, art_01M9NMV7F8M074PQ2JHVD0VYY6, art_01M9NMXYV11W6J4NCQZRJ5MBW4, art_01M9NN0EG9HPZ26BGCXKVX0HVX, art_01M9NN2HAGV81ENC4PK9F1XJRZ, art_01M9NN5972BD4N7VVGN4QM74PE, art_01M9NN7K2KC8Z015KKHTPVMHGQ, art_01M9NN9VPMECPD4PVXA4X419D9, art_01M9NNCHAZNKAD3474R42HNEP3, art_01M9NNEE65D7YY6CZDN4EQTNDR, art_01M9NNH62NSSQGVAFWPMPGG1HA, art_01M9NNJQ6M9SJ1M0V80N3C24WJ |
| node_01M9NKMPV415BQTZVTJFAVHBZD examine #1 | 2 | art_01M9NKWK41TT6H2KKZSY28MRWC, art_01M9NKWM8K3SQEWJ3GEYNSF0EQ |
| node_01M9NKMPV415BQTZVTJFAVHBZD examine #1 | 1 | art_01M9NM05BE7HD1QCFGEXJS65WG |
| node_01M9NKMPV415BQTZVTJFAVHBZD examine #1 | 2 | art_01M9NP18K1CMHDSSN2WC0YRJA5, art_01M9NP2ARYHWJ3BCCG4Z06K8QW |
| node_01M9NKMPV415BQTZVTJFAVHBZD work #2 | 2 | art_01M9NP4RH00600PMWC0Q1EP6DN, art_01M9NP62K6H9YQM7PFAK02Z8ZJ |
| node_01M9NKMPV415BQTZVTJFAVHBZD examine #1 | 2 | art_01M9NPMAFGVFACPJAMFVAM0G0W, art_01M9NPMB0GN94FT57N7JP4C9GW |
| node_01M9NKMPV415BQTZVTJFAVHBZD work #3 | 2 | art_01M9NPPGR6CJY5EG3R3AC27TBZ, art_01M9NPQ7G29K3XMW3R98T6KYQ4 |
| node_01M9NKMPV415BQTZVTJFAVHBZD examine #1 | 1 | art_01M9NQ4E2DM67KJMVE2JVFDCJQ |
| node_01M9NKMRR4TEDW23QEVFWYC6RS work #1 | 18 | art_01M9NQ6HA7WQQK1JK0W9CY8FHF, art_01M9NQ8EVH21M0Y5C94M8YK9RE, art_01M9NQAK7W2DF5ZEXD4TFXKWWZ, art_01M9NQCSB9ZHDSEEWD30EG0HFM, art_01M9NQFDK2NJ3Y56JJ3PFFG9MJ, art_01M9NQHBTTXE8H4AFMHT2S9MVS, art_01M9NQM3Q8KYJMT4GTYDF8DACR, art_01M9NQP1JNS2WBDXF2HJ3C6JYP, art_01M9NQR5Y80QKVT135MZ21S922, art_01M9NQTGSVF7CP4PCGDNJNPZW3, art_01M9NQX8PA8VDAP26KEP3N2EPE, art_01M9NR00JW8VKEGJYGVSQNFDWX, art_01M9NR21EC7T6JWYE1YDPB4NS7, art_01M9NR4K2C05F6GGGYHFVG5E3S, art_01M9NR78EQC5266DHQTX6WXJ7B, art_01M9NR941DNSBQ6F8S60NCABN6, art_01M9NRB04ZH4NRKPGBA7RJP6RK, art_01M9NRB4HBQV8NAC3PY8SDJMZ5 |
| node_01M9NKMRR4TEDW23QEVFWYC6RS examine #1 | 1 | art_01M9NQBX8R58HGP7TBX51N3BKK |
| node_01M9NKMRR4TEDW23QEVFWYC6RS examine #1 | 1 | art_01M9NQEW4QCHS63Z9VWM7A1PHG |
| node_01M9NKMRR4TEDW23QEVFWYC6RS examine #1 | 1 | art_01M9NRRTAVDFD69CPDPWEE5JJ2 |
| node_01M9NKMRR4TEDW23QEVFWYC6RS work #2 | 2 | art_01M9NRVH68AZTFHQ2N2NNF7C8H, art_01M9NRX28ERH9YP0XWNJSQ9GMS |
| node_01M9NKMRR4TEDW23QEVFWYC6RS examine #1 | 1 | art_01M9NSM38TDWH8WS1RXJ779JHT |
| node_01M9NKMS3FFASV13H599CMPZSH work #1 | 20 | art_01M9NQ6Y6W5G1X45JRNZ62052T, art_01M9NQ95ACSQZY3FHSQ797N6DJ, art_01M9NQBX6W49TPMJR7V8RW9BNE, art_01M9NQE9MJBWXEMX7Q03NYPNP1, art_01M9NQGFPEQ13A1BQ3E97SC60K, art_01M9NQK7K72857978GHBPN19KQ, art_01M9NQN8CFR3X87PGVRTD1V7EB, art_01M9NQQT2FVK26H8V4W7CFQXZZ, art_01M9NQTGC4G0RXEFZZ04KFXDFZ, art_01M9NQWCJ0YD4W8XV0AXRFMF8J, art_01M9NQZ4EGBEYKP0JWTS2SJFQK, art_01M9NR1F30GFGCMHVZC5XZ902W, art_01M9NR3PY59181MTE7HWPS4A80, art_01M9NR6ETPHBJA24AKF46X4E12, art_01M9NR8DSCCCGEBWVQWAADJNEK, art_01M9NRB1A7KFW92GSG379F2K4F, art_01M9NRDJVYHQEMSJ6ANYAZPS88, art_01M9NRFKSQPWHR69FJFEC2Q74X, art_01M9NRHEX7HY5W3T2WYWBD87RE, art_01M9NRHFNSXBNQVGCK8680QFQ6 |
| node_01M9NKMS3FFASV13H599CMPZSH examine #1 | 1 | art_01M9NQ92NW1ZHQ8KXEYAJR4D4Q |
| node_01M9NKMS3FFASV13H599CMPZSH examine #1 | 1 | art_01M9NQBCHNZ4F7W7CHHSCAPHA8 |
| node_01M9NKMS3FFASV13H599CMPZSH examine #1 | 2 | art_01M9NS773W74QQ06DXB44S78C2, art_01M9NS77G75T1VP6ATCH395T15 |
| node_01M9NKMS3FFASV13H599CMPZSH work #2 | 3 | art_01M9NSA26S2MX8AE4EKNHP6WGA, art_01M9NSBX68DZEN7V5ADXKCK163, art_01M9NSBXBYFAPYPN89FE2RVYAF |
| node_01M9NKMS3FFASV13H599CMPZSH examine #1 | 1 | art_01M9NT1CG40YK5CJKVEHA3BNQJ |
| node_01M9NM0KYMRXSCJFERG674NSTF work #1 | 2 | art_01M9NM2KHVHDHX6M9607G184JF, art_01M9NM4CT6JJCGP1QWMSK9NSGV |
| node_01M9NM0T81T7DW2NQ6KAFMACHQ work #1 | 2 | art_01M9NM2PS1TCTZ3AQAYCG0PB28, art_01M9NM2S75TD5PTFPR2T9ER2HX |
| node_01M9NM0YXD603QVXM5PQWTE8SA work #1 | 4 | art_01M9NM5KKM71S7G79XFHW6G99D, art_01M9NMHGF5E4H02W2Q1ZS33Y43, art_01M9NMWG19DYZHS19SABMFHBQY, art_01M9NN5MR6DPWBBKT1P0H062E1 |
| node_01M9NM18EW7XRAKYWYKVZ5AA58 work #1 | 3 | art_01M9NM6QG9J4MG271Q3HH40V0T, art_01M9NM8N1ECGZBKC2SCA4VZKFN, art_01M9NM9M5WN8M20R2NZA3A2RFP |
| node_01M9NM1P89WCZC2ZTKPFP0YN08 work #1 | 4 | art_01M9NN7SDHHSBAX9Z6X6GKS3YX, art_01M9NN9QYD1NCAMEX7DTFJ21JT, art_01M9NNBRDHRMVW2EGF5DG91G3F, art_01M9NNCBQ5VYXD0NBRTQBHMR1S |
| node_01M9NM1W1ZS9R5GX4HADFHFBNG work #1 | 3 | art_01M9NNF5MS6B8ZQKF6HJNEQX6C, art_01M9NNH2B3AT5R55V8025DR0GR, art_01M9NNH4R4NH9ZGHVF23S1E41W |
| node_01M9NM220AJV8ZX9TMYSV61YRF work #1 | 1 | art_01M9NNDRCJPMZN9HSW81X46J4Q |
| node_01M9NP2WAHJWE154B875NMWSQ3 work #1 | 2 | art_01M9NP4W619V9JCRTFKBY8BZWK, art_01M9NP527JG0YWTV1B6C1PT86S |
| node_01M9NPMXE8TTP2R3QKANHNCEPP work #1 | 1 | art_01M9NPP9VYFXYHR1AZHTAH7ENG |
| node_01M9NQBXDZBZF98WXKV84S9ME7 work #1 | 7 | art_01M9NQDWTP4V6W2939CAZMWYM8, art_01M9NQFSD2321H23MTD2A3J1TM, art_01M9NQHMZN6GV1WQ2R71N609CX, art_01M9NQKRCS53YVZBXWC1DJH3FE, art_01M9NQP0P1MMMDHGWYE5R27S16, art_01M9NR2VJ5TNS60Y9E7BXW4EWH, art_01M9NRDDGJ0GCKQ7RAB98S5RFG |
| node_01M9NQC4J742YT7C83DFEH1KE8 work #1 | 2 | art_01M9NRFG7SWRSTZ3BCATTQX5YS, art_01M9NRGQY2RNTHVA942T3YWQHK |
| node_01M9NQC8CQF7PS3J1T9FH659HJ work #1 | 1 | art_01M9NRE5Y635GYSWZGJ18692TR |
| node_01M9NQFCCVHP2SXEPVPM1E2W20 work #1 | 4 | art_01M9NQHSVNA79W0GSBN3MG61TV, art_01M9NQM0WCFYNKJRTSSNT701N1, art_01M9NQNYPWEHQJMVT7XVH0H7R5, art_01M9NQP5902K21RAQBY4A9C3GP |
| node_01M9NQFSWBNAJXY63KV1ESWQJ7 work #1 | 4 | art_01M9NQRX90RQHFRHPDQPNR3BCT, art_01M9NQTTKVAA49MEM01K9F1PSZ, art_01M9NQWW8G154JNTRETFZ65H1V, art_01M9NQY8XKDN1FM944FK478QX7 |
| node_01M9NQG3DMTMEVNBETF2QZQDHC work #1 | 3 | art_01M9NQR9CPENBFJ1TYQMADN6ZZ, art_01M9NQTDRHB4Z1Q8TV8AH5QGVN, art_01M9NQVZZKVNE2W9JJ3TCGBH9P |
| node_01M9NQGB58VRJZKBJRF3G4XNY2 work #1 | 4 | art_01M9NQYT5GNZJBV3VSNSQZM1JR, art_01M9NR1J202GXY3GEA48ERVR3R, art_01M9NR81A2GW3PH12PQNM1W85X, art_01M9NR8Z639FMEWQ2K12AQ8FTD |
| node_01M9NQGJPWVEHSKFQW3NPF0NKV work #1 | 1 | art_01M9NRA0PF6PFP91X87QP0G7KQ |
| node_01M9NRSC1VHE8WMHCN05RBYBVT work #1 | 2 | art_01M9NRVFQ6JFEPCYN0JY86Z3ZK, art_01M9NRW7QT05085EJD7ZX7V7BG |
| node_01M9NRSMJ61A45YNF5NZ7PN7K8 work #1 | 2 | art_01M9NRVWYS5TAWPEQ84G5P8HJS, art_01M9NRW3NHE73R4DTM7P5E88GA |
| node_01M9NS8649NT9HJG5A86D0QFKR work #1 | 2 | art_01M9NSAV77D29K4FFMSED37GQG, art_01M9NSBDAMH2A01BBD6DTZKW6Y |
| node_01M9NKF7VCFBKH63BRWBRFWPA3 root #1 | 85 | art_01M9NKNZWBXXSXFM4CVRPY423C, art_01M9NKRDDTY46W23NQBBB6YM2F, art_01M9NKTJBXV0SEA79E17C2971H, art_01M9NKXA8GD9KP6D8BGP0GKXK6, art_01M9NKZE8YXRC2BE0RDK97K1J4, art_01M9NM1WR20ZQQZAHAAJSGY2QT, art_01M9NM4MMKWZ9CEPG4J91YKZV4, art_01M9NM7CH3V6A6G54TW0SJPXP3, art_01M9NM9YHHEPK5WXAQDJJJJAZA, art_01M9NMBZ0M5BVC49TWC4ZSZ9RX, art_01M9NMEPX6TZ22S2J1K23K880J, art_01M9NMGZBSQVNSX2ASCYZH72PF, art_01M9NMK9CTFFCPVDX6VS8ERE9X, art_01M9NMP19DSZPJMZVTQWWYR1F2, art_01M9NMQZ6FR18WFS5VRTN4YQ7S, art_01M9NMTKS2FS8PZ4SM59KY0MFJ, art_01M9NMX991XXD10S73S7GKZRB6, art_01M9NMZ68J0Q03TP8W7NN8XMMK, art_01M9NN1Y52FR2DGYTS2277F8DD, art_01M9NN4B2B2BHGTB3F9EQPNBAM, art_01M9NN6GMK702ZGVPF57S1VJ6X, art_01M9NN98H6ND906VJRVV6K2NM9, art_01M9NNBDW1MXZYCK3SQH9T58TC, art_01M9NNDV0Q28N7X7JG9N2EHYJH, art_01M9NNGJXBJ5AV64139GTM7MW5, art_01M9NNJHN4ZMCZ8SCWGNJJ3B5E, art_01M9NNN5CY7RD46GAAC41GHZT1, art_01M9NNQTQSZ1XBB4GBNKVC1K99, art_01M9NNSQWHXF0QBQGPY06SMGHN, art_01M9NNWFS24G220KMBTQEHD7Y8, art_01M9NNYYG1NSDRGQKK5GT78GYC, art_01M9NP128M3KES9BYTFCMYMMJ0, art_01M9NP3T561KPQRCEDSTTQE8VS, art_01M9NP647T8PMN4874D1HVXJPJ, art_01M9NP8CMN40XFA0GQN1XCNWXC, art_01M9NPB4H8JV1S0596ZFATYJ9Z, art_01M9NPD7YX48SKN3QJRM399V23, art_01M9NPFQ0W2B45EGW0XN4JPDRD, art_01M9NPJEXEEHE6TRPQNE9T02AW, art_01M9NPMBQJ0DNTZTASGBHEJHKY, art_01M9NPQ1D2ZE7KSNKS9YTC7XAS, art_01M9NPSQRSHCB4G92R0N4N8SVW, art_01M9NPVKWNJYQBVP5HSCCD4MZ4, art_01M9NPYBS8Z5HH6BPZ7G694SHD, art_01M9NQ0VGAV7ZVD9XQE2X4B7TP, art_01M9NQ2Y8Y9C4W370E1FX4C27E, art_01M9NQ5P5AF96YKBYE7X1HEXRX, art_01M9NQ854W6MG4YJC0V535RR82, art_01M9NQA8MWBZK9A2ZJH5NK96Y8, art_01M9NQD0HJ5BMBZ4NF1J1HS4ZX, art_01M9NQF9WPGGHYA35YM2BE02H9, art_01M9NQHK17JN9NZDM3K4R94AFW, art_01M9NQMAXRPTM24ABWCA9YR2BQ, art_01M9NQPCP5TBSWC1SXXQ7YAKSF, art_01M9NQRXDDNFJJAJ95PQYSSH3C, art_01M9NQVN9XYV9MCQE5RGGK7187, art_01M9NQYD6HSKT6VJDAPMJQ9KHX, art_01M9NR10TSCP8D7B988C8MHH4T, art_01M9NR2ZP1XMVA93ACXFVM539X, art_01M9NR5QJH0E2PZYQM2Z5TMCJE, art_01M9NR83JV2D8T54KB5F6YV5QQ, art_01M9NRAA25PX0HVFPMBM9CG5CS, art_01M9NRD1YM9N7GCEF2W8FVBKK0, art_01M9NRF7AN4A2GFJ8TZEWMJX64, art_01M9NRHME87Y41SZGCZBA8JCE7, art_01M9NRMCATG156VWWRXPA5602M, art_01M9NRPB29YV103AKS90BNYD9S, art_01M9NRRYTESM04HKK6ZAGS8DCK, art_01M9NRVP59N2Z60BER643TDT0C, art_01M9NRXH9Y011KDNE4J7NEHK3Q, art_01M9NS096GWXK4C30J9M46K9JC, art_01M9NS2RXCPF0VGXGRHR5TPAWW, art_01M9NS4VP11F7SHHB49C2MRGAD, art_01M9NS7KJK9TYMW5T08TXPMH6Q, art_01M9NS9VP9N3SZ35H0RF72FEZA, art_01M9NSC62598BQS0QERX6YZ5V1, art_01M9NSEXYP3PM6T1CZ1JPXPSV7, art_01M9NSH0CR3W8K8A13FE54NY03, art_01M9NSKGEBNQQRSPREXJGSXWD9, art_01M9NSP0PGGD5AKCG08BNBZEB9, art_01M9NSR2XZRM4KP5RM7A2NH7SG, art_01M9NSTTTHC3WWT0G9N20DDXYQ, art_01M9NSX1G868KMZ7BKRFV6HCYE, art_01M9NSZDA3ZE7DT6Q48P1ZT3M1, art_01M9NT1K4Q5Y28S883QRGBFD9P |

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
