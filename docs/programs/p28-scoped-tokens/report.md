# Report: A person in an organisation can issue a named, scoped token for chosen projects. An agent outside Nightshift holding it 

Run `run_01M9F84FAWQT6JZKWDMQWXHG5H` of plan `c9b221fb5372`: **succeeded**. All three strands of P28 Scoped tokens integrated with verification passed and examination passed; no retries were needed from the root, and nothing was parked, deferred, raised or skipped. S-01 (control plane: contracts, the planner table in authorize with granted_project, enforce's third branch reading the record on every request, ScopedTokenStore on memory/SQLite/DynamoDB/HTTP, token routes, suites under a real token) landed 4f610171; its examination raised one non-blocking finding. S-03 (Studio tokens page, scoped author label) landed 35c1b302 after its orchestrator fixed an examiner's finding that the token form only offered the organisation's first 100 projects. S-02 (CLI token commands, one environment session rule for the CLI and MCP, whoami/refusal messages, D-04 --version on run and plan ratify, MCP read tools under a token, skill and docs) landed bbf99cbe after its orchestrator fixed an examiner's finding that the config-merge path in ratification could approve a token version written concurrently. It now ratifies exactly the version it wrote. S-02 recorded one departure: it added `nightshift plan ready` so a token holder can mark a draft awaiting its owner from the CLI, which the skill needs.

3 of 3 strands succeeded; 0 deferred; 0 parked. Wall clock 95 min 15 s.

## Completion histories

none recorded: nightshift completion create ... groups the runs that delivered one outcome. This run's own outcome is not completion.

GitHub has every landing: `program/p28-scoped-tokens` is at `bbf99cbebe80`.

## Stories

### US-01 They issue a named token for the projects they choose and put it in the agent's environment. The agent plans a program t: done

- **Who:** An owner who investigates problems with an agent that lives outside Nightshift, where their logs and data are, and wants what it finds turned into a program
- **Today:** Nothing they can give that agent fits. It cannot hold their sign-in (an agent cannot run `nightshift login`), a run's own agents are the only other callers that may write a plan, and a machine user's credential may do anything in the organisation, ratifying and running included. So the investigation ends in a conversation, and the owner writes the plan again by hand.
- **Afterwards:** They issue a named token for the projects they choose and put it in the agent's environment. The agent plans a program there with the plan-program skill, marks it ready and points them at it. The token cannot approve or run anything, expires when they said it would, and stops working the moment they revoke it.
> "i want my deep dive agent (which runs claude code harness in ecs), to be able to write nightshift programs that I can review"

Criteria: SC-01 met, SC-02 met, SC-04 met, SC-05 met, SC-07 met, SC-08 met. Strands: S-01, S-02, S-03.

### US-02 With the token the agent reads everything recorded for the projects it was issued for, live and past, and nothing of any: done

- **Who:** The same owner, asking that agent how work is going or what an earlier program did
- **Today:** The agent can see nothing Nightshift holds: not a running program's status, not a finished run's report, decisions, transcripts or logs, not an earlier plan. It answers from the repository alone.
- **Afterwards:** With the token the agent reads everything recorded for the projects it was issued for, live and past, and nothing of any other project.
> "the deep diver could also check running program, or past program documentation... essentially i'd have a voice agent over the top of nightshift"

Criteria: SC-03 met, SC-04 met. Strands: S-01, S-02.

### US-03 When the latest version was written by a token, approving it means naming the version they read; a later one is not appr: done

- **Who:** The same owner, approving a plan an agent wrote
- **Today:** `nightshift run` ratifies whatever version of a plan is latest. An agent that can write versions could put a new one after the owner read the last, and their run would approve a plan they never saw. They also cannot tell from a version's author which agent wrote it.
- **Afterwards:** When the latest version was written by a token, approving it means naming the version they read; a later one is not approved by accident. Every version and act says which token made it, by the name the owner gave it.
> "if the latest plan was written by token, I should have to read the plan first"

Criteria: SC-02 met, SC-06 met, SC-08 met. Strands: S-01, S-02, S-03.

## Departures from the plan

**S-02 Holding a token: the CLI, the MCP server and the skill**

- **the plan says the skill has an agent holding a token "mark a READY plan as awaiting its owner", but the CLI has no command for that (only the HTTP client's planning.markAwaitingOwner and the plane's planDraft.markAwaitingOwner route exist). I am adding `nightshift plan ready <program> [--version <n>] [--note <text>] [--project <id>]`, which marks the named (default: latest) version awaiting its owner, and the skill tells the agent to use it.**
  Chose: Add `nightshift plan ready` to the CLI in the plan-commands job
  Why: The objective requires an agent with a token to end planning by marking the draft awaiting its owner with no sign-in; without a command it cannot.

## Gate health

Audit: **healthy** at `ec4bd064`, 2026-10-09T17:29:07.301Z.

### Verification time

31m 08s across 5 verifications and 0 landings.

Retained rerun time: 0.0s across 0 flaky first run(s) and failed rerun(s), included in the totals.

| Step | Runs | Total | Reruns | Per run | Quiet start | Queue / candidate / end | Forecast per run |
|------|------|-------|--------|---------|-------------|-------------------------|------------------|
| `setup:install` | 5 | 0.0s | none | 0.0s | 0.0s | 5 / 0 / 0 | — |
| `build` | 5 | 16.2s | none | 3.2s | 0.1s | 5 / 0 / 0 | — |
| `typecheck` | 5 | 13.0s | none | 2.6s | 0.1s | 5 / 0 / 0 | — |
| `lint` | 5 | 3.5s | none | 0.7s | 0.1s | 5 / 0 / 0 | — |
| `test` | 5 | 28m 47s | none | 5m 45s | 0.1s | 5 / 0 / 0 | — |
| `synth` | 5 | 1m 47s | none | 21.4s | 0.1s | 5 / 0 / 0 | — |
| `sterility` | 5 | 0.9s | none | 0.2s | 0.1s | 5 / 0 / 0 | — |

No recommendations: run `nightshift gates <program> --record` before a run to keep what the gates resolve to, and the report prices them here.

## Strands

### S-01 The scoped token in the control plane: succeeded

Acceptance, as planned:
- A third principal kind exists beside user and execution, and `authorize` holds it to a table exhaustive over `Operation`; adding an operation without deciding what a token may do with it is a type error
- A person creates, lists and revokes tokens for their own organisation through the API; the create response carries the secret once and no route returns it again
- A request under a token is allowed only for a project its record grants, only for an operation its role's table grants, and only while the record is neither revoked nor expired, all read from the record on that request
- Plan versions and acts written under a token store it as their author, with its name
- Every operation that is a person's alone refuses a token
- The local instance issues and accepts tokens as the deployed plane does
- The build, typecheck and every existing suite pass with the new principal kind handled wherever a principal is matched

| Job | Status | Commit | Attempts |
|---|---|---|---|
| J1 — Contracts for the scoped token, without joining the Principal union yet. In packages/contracts: the `tok_` id prefi | merged | 4c96feb6 | 1 |
| J2 — Join ScopedPrincipalSchema (added by the contracts job, in packages/contracts/src/v1/principal.ts) into PrincipalSc | merged | 1e7138e3 | 1 |
| J3 — The ScopedTokenStore port and its persistence (strand S-01, the scoped token in the control plane; the record schem | merged | fe1f68bd | 1 |
| J4 — The scoped token in the API (strand S-01). Contracts (ScopedPrincipalSchema in the Principal union, ScopedTokenClai | merged | 62977c81 | 1 |
| J5 — Suites that run under a real scoped token (strand S-01). Remember the engine-token lesson in AGENTS.md: a suite dri | merged | 5ba2e4b2 | 1 |
| J6 — The HTTP client half the CLI and the Studio will call (strand S-01; other strands build the CLI commands and Studio | merged | 3a3f3116 | 1 |

- J1 — Contracts for the scoped token, without joining the Principal union yet. In packages/contracts: the `tok_` id prefi
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J2 — Join ScopedPrincipalSchema (added by the contracts job, in packages/contracts/src/v1/principal.ts) into PrincipalSc
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J3 — The ScopedTokenStore port and its persistence (strand S-01, the scoped token in the control plane; the record schem
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J4 — The scoped token in the API (strand S-01). Contracts (ScopedPrincipalSchema in the Principal union, ScopedTokenClai
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J5 — Suites that run under a real scoped token (strand S-01). Remember the engine-token lesson in AGENTS.md: a suite dri
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- J6 — The HTTP client half the CLI and the Studio will call (strand S-01; other strands build the CLI commands and Studio
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded

### S-02 Holding a token: the CLI, the MCP server and the skill: succeeded

**Departed from the plan's approach:**

- **the plan says the skill has an agent holding a token "mark a READY plan as awaiting its owner", but the CLI has no command for that (only the HTTP client's planning.markAwaitingOwner and the plane's planDraft.markAwaitingOwner route exist). I am adding `nightshift plan ready <program> [--version <n>] [--note <text>] [--project <id>]`, which marks the named (default: latest) version awaiting its owner, and the skill tells the agent to use it.**
  Chose: Add `nightshift plan ready` to the CLI in the plan-commands job
  Why: The objective requires an agent with a token to end planning by marking the draft awaiting its owner with no sign-in; without a command it cannot.

Acceptance, as planned:
- `nightshift token create|list|revoke` work for a signed-in person, and create prints the secret once
- Every CLI command opens its session from the API endpoint and token in the environment when both are set, with no profile
- `nightshift whoami` and a refused command under a token read as SC-07 says
- `nightshift run` and `nightshift plan ratify` hold a token-written latest version to `--version <n>` as SC-06 says
- A suite drives the plan commands, the read commands and the MCP read tools under a token against the real handler
- The plan-program skill says what an agent holding a token does at the end of planning, and the documentation records the third principal kind

| Job | Status | Commit | Attempts |
|---|---|---|---|
| One rule for opening a control-plane session from the environment, shared by the CLI and the MCP server. In `@nightshift | merged | 74a271e1 | 1 |
| `nightshift token create --name <n> --projects <id,…> [--expires <90d/never/…>]`, `nightshift token list`, `nightshift t | merged | 83fa7b91 | 1 |
| The skill and the documentation for scoped tokens (strand S-02). (a) skills/plan-program/SKILL.md: where it now says to  | merged | 2d38bff5 | 1 |
| `whoami` and refusals under a scoped token (strand S-02, SC-07). A previous job made CLI sessions open from NIGHTSHIFT_A | merged | 442f16bb | 1 |
| The plan commands for a token-written plan (strand S-02, D-04/SC-06), `plan ready`, and the Studio address. Previous job | merged | 6a96169f | 1 |
| The MCP read tools under a scoped token (strand S-02). A previous job made the orchestrator-role MCP server open its ses | merged | ea283329 | 1 |
| The CLI suite under a real scoped token, against the real handler (strand S-02). Previous jobs added: env-pair sessions  | merged | bbf3679b | 1 |
| Fix finding F-01 in apps/cli/src/commands/plan.ts `ratifyVersionOf` (around lines 730-760). After the config-enrichment  | merged | bbf99cbe | 1 |

- One rule for opening a control-plane session from the environment, shared by the CLI and the MCP server. In `@nightshift
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- `nightshift token create --name <n> --projects <id,…> [--expires <90d/never/…>]`, `nightshift token list`, `nightshift t
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- The skill and the documentation for scoped tokens (strand S-02). (a) skills/plan-program/SKILL.md: where it now says to 
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- `whoami` and refusals under a scoped token (strand S-02, SC-07). A previous job made CLI sessions open from NIGHTSHIFT_A
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- The plan commands for a token-written plan (strand S-02, D-04/SC-06), `plan ready`, and the Studio address. Previous job
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- The MCP read tools under a scoped token (strand S-02). A previous job made the orchestrator-role MCP server open its ses
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- The CLI suite under a real scoped token, against the real handler (strand S-02). Previous jobs added: env-pair sessions 
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Fix finding F-01 in apps/cli/src/commands/plan.ts `ratifyVersionOf` (around lines 730-760). After the config-enrichment 
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded

### S-03 The Studio: an organisation's tokens, and who wrote a version: succeeded

Acceptance, as planned:
- A signed-in person sees their organisation's tokens in the Studio with name, projects, creator, expiry and revoked state, and can revoke one
- Creating a token in the Studio shows its secret once, with a way to copy it, and the secret is gone from the page and from the browser's storage once the person leaves
- The plan page shows a token-written version's or act's author as the token's name

| Job | Status | Commit | Attempts |
|---|---|---|---|
| Add an organisation tokens page to the Studio (apps/studio). (a) Add a new optional port on `Studio` in apps/studio/src/ | merged | f93187df | 1 |
| On the Studio plan page, show a scoped author as the token's name, marked as a token. `principalLabel` in apps/studio/sr | merged | dd195cec | 1 |
| Fix: the Studio's token form only offers the organisation's first 100 projects. `useProjects` in apps/studio/src/project | merged | 35c1b302 | 1 |

- Add an organisation tokens page to the Studio (apps/studio). (a) Add a new optional port on `Studio` in apps/studio/src/
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- On the Studio plan page, show a scoped author as the token's name, marked as a token. `principalLabel` in apps/studio/sr
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded
- Fix: the Studio's token form only offers the organisation's first 100 projects. `useProjects` in apps/studio/src/project
  - Route: claude-sonnet-5-5 (implementer's choice 1) by implementer: succeeded

## Success criteria

| Criterion | State | By |
|---|---|---|
| SC-01 A signed-in person creates a token for their organisation by giving it a name, one or more of the organisation's projects and an expiry (a duration, or never; 90 days when they give none), from the CLI and from the Studio. The token's secret is shown once, at creation, and nothing can read it back. They can list the organisation's tokens (name, projects, who created it and when, when it expires, whether it is revoked) and revoke one, from both places. | met | S-01, S-02, S-03 |
| SC-02 A caller holding only the token and the API endpoint in its environment, with no profile and no sign-in, runs `nightshift plan put`, `plan show`, `plan check` and `plan conversation` for a granted project and marks the draft as awaiting its owner. Each version and act it writes records the token as its author, and the CLI and the Studio show that author by the token's name. | met | S-01, S-02, S-03 |
| SC-03 Under the token, every read the CLI's read commands and the MCP server's read tools make for a granted project succeeds: a plan and its versions, a program's status, a run's report, activity, decisions, verifications, examinations and measurements, the line's status, completion histories, and the body of a job transcript or verification log. A suite proves it by driving those commands and tools with the token, not with a person's session. | met | S-01, S-02 |
| SC-04 The token is refused everything else, and a test walks every operation to prove it: ratifying, creating or changing a run, dispatching, pausing, resuming or cancelling, answering a decision, requesting changes, declining, reversing a decision or ruling, every line act, feedback, completion writes, secrets, the organisation's config, credentials and GitHub installation, and creating, listing or revoking any token. A project it was not issued for, in its own organisation or another, is refused before any record is read, and listing projects returns only the granted ones. | met | S-01 |
| SC-05 A revoked token and an expired token are refused on the very next request, with no wait for a cache to lapse, and a refusal says the token is revoked or expired rather than that it is unknown. | met | S-01 |
| SC-06 When a plan's latest version was written by a token, `nightshift run` and `nightshift plan ratify` refuse to ratify it unless `--version <n>` names that version, and say who wrote it and when. If a newer version has been written since, the named one is refused as no longer the latest. A plan whose latest version a person wrote is ratified and run exactly as today, with no flag. | met | S-02 |
| SC-07 `nightshift whoami` under a token says it is a token and gives its name, the projects it reaches, and when it expires. A command the token may not run ends with a message that says the token may not do it and what its owner does instead, and never tells the caller to run `nightshift login`. | met | S-02 |
| SC-08 The plan-program skill, followed by an agent holding a token, ends a READY plan by marking it as awaiting its owner and giving the owner the version number and the Studio address of the plan, instead of asking to run it. `nightshift plan put` and `plan show` print that Studio address. | met | S-02 |

## Parked

Nothing was parked.

## Deferred

Nothing was deferred.

## Human prerequisites still pending

None.

## Decision graph

Every decision the run recorded: what was weighed, what it produced, and whether you
reversed it. To reverse one: `nightshift decision reverse <program> <decisionId> --choice … --reason …`.

- **Plan:** D-01: What may a scoped token do inside the projects it is issued for? (`dec_01M9F84G887GBFWMWJKMEQ6044`)
  Chose: Plan and read everything: read all of its projects' records including job transcripts and verification logs, write plan versions and mark a draft ready; nothing else. The deep diver is there to dig into why something happened, so it needs the transcripts and logs; one role keeps every authorization table one column wider, not two.
  Weighed: Plan and read, without transcripts or logs
  Weighed: Two roles: a reader and a planner
  Reversible.
  Produced: nothing that landed.
- **Plan:** D-02: How long does a scoped token live? (`dec_01M9F84GB3E3BW22ZCX4838VBS`)
  Chose: The creator chooses: a duration, or never; 90 days when they give none. The owner wants to choose the expiry with never as an option, as is typical for tokens; a default means a forgotten token still dies on its own. Revoking works at any time either way.
  Weighed: No expiry unless one is set
  Weighed: Short-lived only, a day at most
  Reversible.
  Produced: nothing that landed.
- **Plan:** D-03: Where does a person create, list and revoke scoped tokens? (`dec_01M9F84GDG0QXBGS5Q9FEK5T0G`)
  Chose: The CLI and a Studio page. The owner chose both.
  Weighed: The CLI only
  Reversible.
  Produced: nothing that landed.
- **Plan:** D-04: What do `nightshift run` and `nightshift plan ratify` do when the latest version of a plan was written by a token rather than a person? (`dec_01M9F84GG73SXTAA8ZHFBR65S5`)
  Chose: Refuse without `--version <n>` naming the version read, and say who wrote the latest and when; a person-written plan runs as today. The owner: if the latest plan was written by a token, they should have to read it first. They expect to read a deep diver's plan and approve it straight away, so the cost is one flag on plans an agent wrote.
  Weighed: Print the version, author and time, and carry on
  Weighed: No change
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN: round 1 — 6 jobs, 1 starting at once (`dec_01M9F8F2Y7116BE3M2V31R7Z1M`)
  Chose: J1: Contracts for the scoped token, without joining the Principal union yet. In packages/contracts: the `tok_` id prefix and ScopedTokenIdSchema in ids.ts (with ids tests); in principal.ts: ScopedTokenRoleSchema = z.enum(["planner"]) (one member, comment says adding one is a deliberate edit); ScopedPrincipalSchema = strictObject { kind: literal "scoped", tokenId, orgId, name (non-empty string), role } (exported but NOT yet added to PrincipalSchema's union; J2 does that); ScopedTokenClaimsSchema, strict like ExecutionTokenClaimsSchema: iss, sub (= tokenId), aud EXECUTION_TOKEN_AUDIENCE, nightshift: strictObject { kind: literal "scoped", tokenId, orgId } (record facts like projects/role/name are deliberately NOT in the claims), iat, and exp optional (absent for a never-expiring token); a test showing an execution claims object fails ScopedTokenClaimsSchema and vice versa. A new contracts module (e.g. v1/scoped-token.ts): ScopedTokenSchema record (schemaVersion 1, tokenId, orgId, name, role, projectIds non-empty array of ProjectId, createdBy UserPrincipal-ish {userId}, createdAt, expiresAt: iso datetime or null meaning never, revokedAt optional/null, strict); CreateScopedTokenRequestSchema { name, projectIds (non-empty), role defaulting/required 'planner', expiry: optional, either { expiresAt: iso datetime } or { never: true } (or an equivalent discriminated shape), absent meaning the plane sets 90 days }; DEFAULT_SCOPED_TOKEN_LIFETIME_DAYS = 90; CreateScopedTokenResponseSchema = strictObject { token, record } (the ONLY schema with `token`); ListScopedTokensResponseSchema; the revoke response; the self-read response (the record). Register ScopedToken in IDENTITY_RECORD_NAMES/IDENTITY_SCHEMAS/IDENTITY_EXAMPLES with a valid example, and export everything from the package index.
  depends on: nothing (starts at once)
  touches: packages/contracts/src/ids.ts, packages/contracts/src/ids.test.ts, packages/contracts/src/v1/principal.ts, packages/contracts/src/v1/scoped-token.ts, packages/contracts/src/v1/scoped-token.test.ts, packages/contracts/src/v1/identity-registry.ts, packages/contracts/src/v1/index.ts, packages/contracts/src/index.ts, packages/contracts/src/v1/examples.ts
  - `npm --workspace @nightshift/contracts run test` and typecheck pass, including identity-registry tests over the new ScopedToken example
  - ScopedTokenClaimsSchema rejects unknown keys and rejects an execution token's claims; ExecutionTokenClaimsSchema rejects a scoped token's claims (tests)
  - No schema other than CreateScopedTokenResponseSchema has a `token` field for the scoped token; the record schema has none
  - PrincipalSchema is unchanged (still two members) so the repo builds untouched

J2: Join ScopedPrincipalSchema into PrincipalSchema's union and hold the new kind in authorize, then make every principal match in the repo true with three kinds. Core: in packages/core/src/rules/authorize.ts add a SCOPED_ACCESS (per role: PLANNER_ACCESS, plus SCOPED_ACCESS_BY_ROLE: Record<ScopedTokenRole, …>) typed Readonly<Record<Operation, ScopedAccess>> where ScopedAccess = "forbidden" | "granted_project" | "granted_listing" (granted_listing only for project.list, which the operation filters). Per D-01: planner reads every project-scoped record (projects, programs, plan document, prerequisites list, plan drafts and versions, runs, run state, nodes, jobs, agents, events, decisions, checkpoints, verifications, examinations, routing decisions, measurements, artifacts incl. artifact.createDownloadUrl for transcripts/logs, dispatch.get, publication.list, gate health get, compute/warm-cache reads, line.get) and writes exactly planDraft.putVersion and planDraft.markAwaitingOwner; everything else (ratify, answer, requestChanges, decline, any run/node/agent/event/decision write, dispatch.*, line writes, publication writes, feedback/completion, org config/credentials/secrets/github, mintToken, project/program put, prerequisite.put, createPlanUploadUrl, examination/verification writes) is forbidden. The worker decides each remaining read honestly and comments the table. AuthorizationTarget gains stored facts `grantedProjectIds?: readonly ProjectId[]` (absent = unresolved = refuse) and `scopedTokenState?: "live" | "revoked" | "expired"` (absent = refuse). AuthorizationRefusal gains scoped_forbidden_operation, scoped_out_of_scope, token_revoked, token_expired. authorize's scoped branch: state first (revoked/expired/unresolved), then table, then for granted_project: target.projectId must be in grantedProjectIds and target.orgId, when present, must equal principal.orgId; for granted_listing: target.orgId when present must equal principal.orgId. authorize stays pure (no clock). authorize.test.ts: a cell for every operation in the planner table, in the existing style, plus refusals for revoked/expired/unresolved state, ungranted project, other org. Then the union fallout, minimum but true: every `principal.kind === "user"`/`=== "execution"`/`!== …` in apps/api/src/operations (plans.ts, line.ts, dispatch.ts, feedback.ts, records.ts, completion.ts, projects.ts only if it fails to compile) and apps/api/src/local/identity.ts is read and made to say what it means with three kinds (a person = kind "user"; an agent = "execution"; a token is neither); core/src/report and anything else matching on kind; apps/studio's principalLabel and apps/cli's principalOf show the token's name (minimum only: S-02/S-03 own those apps). Do NOT add new Operations or routes (J4 does).
  depends on: J1
  touches: packages/contracts/src/v1/principal.ts, packages/core/src/rules/authorize.ts, packages/core/src/rules/authorize.test.ts, packages/core/src/report/**, apps/api/src/operations/plans.ts, apps/api/src/operations/line.ts, apps/api/src/operations/dispatch.ts, apps/api/src/operations/feedback.ts, apps/api/src/operations/records.ts, apps/api/src/operations/completion.ts, apps/api/src/local/identity.ts, apps/studio/src/lib/plan-draft.ts, apps/cli/src/commands/plan.ts
  - PrincipalSchema is a three-member discriminated union including ScopedPrincipalSchema
  - The planner table is Record<Operation, …>: removing an entry or adding an Operation without one is a type error
  - authorize.test.ts has a cell for every Operation under a planner token, plus revoked, expired, unresolved-state, missing grantedProjectIds, ungranted project and other-org refusals
  - authorize does not read a clock or any store
  - `npm run build`, `npm run typecheck`, `npm run lint` and `npm run test` pass
  - Every principal-kind test in apps/api/src/operations and apps/api/src/local/identity.ts treats a scoped token as neither a person nor an agent; any person-only operation the code checks refuses it

J3: The ScopedTokenStore port and its persistence. In packages/core/src/ports/stores.ts add ScopedTokenStore { put(record), get(orgId, tokenId), listByOrg(orgId), revoke(orgId, tokenId, at) } (revoke idempotent, returns the record or undefined; put refuses overwrite of an existing tokenId or is create-only, the worker decides and documents) and add `scopedTokens` to IdentityStores. Implement it in the memory store (which the SQLite local stores reuse), in the DynamoDB stores on the main table under the org partition (PK ORG#{orgId}, SK TOKEN#{tokenId}, keys in aws/keys.ts; no new table, no CDK change), and wherever else IdentityStores is constructed (test doubles, the api's testing fixtures) so the build stays green. Add a conformance section in test/src/conformance for the identity adapters (memory, local/SQLite, and the aws one where it runs) covering put/get/listByOrg/revoke, org isolation (another org's list never contains it, get with the wrong org is undefined), and records round-tripping through ScopedTokenSchema.
  depends on: J1
  touches: packages/core/src/ports/stores.ts, packages/persistence/src/memory/**, packages/persistence/src/local/**, packages/persistence/src/aws/**, test/src/conformance/**, apps/api/src/testing/**
  - IdentityStores has scopedTokens and every adapter that supplies IdentityStores implements it
  - The conformance suite runs the scoped-token section against memory and SQLite (and aws where its suite runs) and passes
  - A token is never listed or got under another organisation (conformance test)
  - `npm run build`, `npm run typecheck`, `npm run lint` and the persistence and conformance tests pass

J4: The scoped token in the API. (1) Operations: add scopedToken.create, scopedToken.list, scopedToken.revoke, scopedToken.getSelf to Operation in core authorize.ts; every execution role's table forbids all four; the planner table forbids create/list/revoke (person-only) and gives getSelf a self access that needs no project; cells in authorize.test.ts. (2) Routes in apps/api/src/handler.ts and a new operations/tokens module: POST /orgs/{orgId}/tokens (user only; validates CreateScopedTokenRequest; refuses any projectId the org does not own with a 422 whose body is identical for an unknown project and another org's project; sets expiresAt to now+90 days when the body gives no expiry, null for never; mints with the existing signer and signClaims from tokens/mint.ts; stores the record; answers { token, record }), GET /orgs/{orgId}/tokens (records only, never a token), POST /orgs/{orgId}/tokens/{tokenId}/revoke, GET /token (a scoped token reads its own record). Add the POST create to MASKED_BODY_OPERATIONS if response or body masking applies (the worker judges; the token must never be logged). route-table.test.ts stays total both ways. (3) Verifier: tokens/verify.ts keeps routing on iss; for a Nightshift-signed token it looks at the claims' nightshift.kind and parses execution claims with ExecutionTokenClaimsSchema and scoped claims with ScopedTokenClaimsSchema, each strictly, so neither passes as the other (tests: a scoped-claims token is refused as an execution token and vice versa; tampered kind fails signature). A scoped token's JWT exp, when present, matches the record's expiresAt; the record stays the authority. (4) RequestPrincipal gains the verified scoped token {kind:"scoped", tokenId, orgId}; lambda/authorizer.ts, lambda/api-handler.ts principalFrom, apps/api/src/local/server.ts authenticate and apps/api/src/testing/local-control-plane.ts authenticate accept it (the local instance signs and verifies with its process key pair as for execution tokens). (5) enforce.ts third branch: read the record from stores.scopedTokens (one read per request, no cache); gone record refuses (403, token_revoked or a dedicated unresolved reason); compute scopedTokenState from revokedAt and expiresAt against the clock; build ScopedPrincipal { kind, tokenId, orgId, name, role } from the record; place grantedProjectIds and the project's owning org (via projectOrgs) on the target; ask authorize; return the principal. EnforceOptions gains scopedTokens and clock. (6) operations/projects.ts: project.list under a token returns only the granted projects that still belong to the token's org. (7) Tests: enforce.test.ts cases for the scoped branch (live, revoked, expired, missing record, ungranted project, other org); handler tests for create/list/revoke/self, the 422 indistinguishability, the 90-day default, `never`, and that no route but create returns `token`.
  depends on: J2, J3
  touches: packages/core/src/rules/authorize.ts, packages/core/src/rules/authorize.test.ts, apps/api/src/handler.ts, apps/api/src/operations/tokens.ts, apps/api/src/operations/projects.ts, apps/api/src/auth/**, apps/api/src/tokens/**, apps/api/src/lambda/**, apps/api/src/local/server.ts, apps/api/src/local/main.ts, apps/api/src/testing/local-control-plane.ts, apps/api/src/route-table.test.ts, apps/api/src/handler.test.ts, apps/api/src/params.ts
  - Operation includes the four scopedToken.* operations; every table is still exhaustive; route-table.test.ts passes in both directions
  - POST /orgs/{orgId}/tokens returns { token, record } with expiresAt now+90d by default and null for never; GET list and revoke and GET /token never return the secret (tests)
  - Create with a project of another org and with a nonexistent project returns the same 422 body (test)
  - enforce reads the token's record on every request and refuses revoked, expired and missing records with 403 before any operation runs (tests)
  - The verifier refuses a scoped-claims token presented as an execution token and vice versa (tests)
  - The local instance and the test local-control-plane accept a token they minted
  - project.list under a token returns only granted projects
  - `npm run build`, `npm run typecheck`, `npm run lint`, `npm run test` pass

J5: Suites that run under a real scoped token, never under the operator's session (AGENTS.md's engine-token lesson): mint the token through POST /orgs/{orgId}/tokens as the operator, then drive every request in the suite with that token as the bearer through the local control plane / local server so verification, enforce and authorize all run. (a) An isolation suite in the style of apps/api/src/isolation.test.ts: a granted project is readable; an ungranted project in the same org and a project in another org are refused with 403 for reads and writes, revealing nothing; a revoked token, an expired token (clock advanced past expiresAt) and a token whose record is deleted are refused on every route; every person-only operation (ratify, answer, requestChanges, decline, run/dispatch writes, decisions, token create/list/revoke, org config/credentials/secrets) is refused. (b) A plan suite: under the token write a plan version and mark it awaiting the owner, then read it back and see the author and the act's by are the scoped principal with the token's name. (c) A records suite: under the token list a run's nodes, decisions, verifications and events, and open an artifact body (download URL and fetch the bytes through the local object store).
  depends on: J4
  touches: apps/api/src/scoped-token-isolation.test.ts, apps/api/src/scoped-token-plans.test.ts, apps/api/src/scoped-token-records.test.ts, test/src/local/**
  - Each suite's requests are made with the scoped token as bearer, never with the operator's session, beyond setup (minting the token and seeding records)
  - Suites (a), (b) and (c) exist and pass under `npm run test`
  - The expired case is reached by advancing the clock, not by forging a record
  - `npm run typecheck` and `npm run lint` pass

J6: The HTTP client half the CLI and the Studio will call (S-02/S-03 build on it). In packages/persistence/src/http: add the four token paths to routes.ts (POST/GET /orgs/{orgId}/tokens, POST /orgs/{orgId}/tokens/{tokenId}/revoke, GET /token) and a client (e.g. createHttpScopedTokens / a scoped-tokens.ts module) with create(orgId, body) → { token, record }, list(orgId), revoke(orgId, tokenId), self(), each parsing the response with the J1 contracts schemas; export it from the http index and from the browser entry (packages/persistence/src/http/browser) and update browser-entry.test.ts if it pins the exports. Add an adapter test in the style of apps/api/src/http-adapter.test.ts / http-planning.test.ts that runs the client against the real handler: create, list, revoke, and self under the minted token.
  depends on: J4
  touches: packages/persistence/src/http/routes.ts, packages/persistence/src/http/scoped-tokens.ts, packages/persistence/src/http/index.ts, packages/persistence/src/http/browser/**, apps/api/src/http-scoped-tokens.test.ts
  - The client is exported from @nightshift/persistence's http entry and browser entry
  - A test drives create, list, revoke and self through the real handler and passes
  - Every path is built in routes.ts
  - `npm run build`, `npm run typecheck`, `npm run lint`, `npm run test` pass. Order is forced by the type system. Adding a third member to PrincipalSchema's union breaks every exhaustive match at once, so the union join goes into one job (J2) together with authorize's new table and the minimal 'a token is not a person' fixes across apps/api, apps/studio, apps/cli and core/report, so the build stays green when it merges. J1 (contracts only: schemas, prefix, registry, bodies, but NOT the union join) comes first because J2 and J3 both need the shapes. J2 (core authorize + union join + consumers) and J3 (ScopedTokenStore port + memory/SQLite/DynamoDB + conformance) run in parallel. Their files don't overlap: J2 owns core/src/rules and contracts principal.ts's union line, and J3 owns core/src/ports and packages/persistence. The four new Operations (scopedToken.create/list/revoke/getSelf) are added in J4 together with their routes and not in J2, because route-table.test.ts must stay total in both directions and an operation without a route would fail J2's verification. J4 is the API: verifier branching on the claims' nightshift.kind, minting, the routes, enforce's third branch, project.list filtering, and the lambda/local/test-plane authenticate. J5 (the token-driven suites the plan asks for) and J6 (the HTTP client in persistence/http + browser entry) both need the real routes, so they wait on J4 and run in parallel with each other. Their files are disjoint. Route paths fixed now so J3/J4/J6 agree: POST /orgs/{orgId}/tokens, GET /orgs/{orgId}/tokens, POST /orgs/{orgId}/tokens/{tokenId}/revoke, GET /token (the token's own record). How the work is split, not a departure: revoked/expired reach authorize as a stored fact on the target (scopedTokenState), which the plan explicitly allows. That keeps every refusal in the pure function.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN REVIEW: round 1 of 2 — revise (`dec_01M9F8HHQWAGXF16G7979QA3EJ`)
  Chose: The staged union change and the J2/J3 and J5/J6 parallel pairs are broadly sensible. However, the proposed planner table blocks a prerequisite of writing plan versions and excludes project-record reads granted by D-01, so building the jobs as written would not deliver the strand.
- [MATERIAL] J2 explicitly forbids program.createPlanUploadUrl, but packages/persistence/src/http/planning.ts putVersion uploads the contract, plan and conversation through that operation before submitting their hashes. apps/api/src/operations/plan-drafts.ts requires those documents to exist and returns document_not_uploaded otherwise. A scoped holder therefore cannot write a new plan from its own documents. Include the necessary project-scoped upload capability and make J5 exercise document upload plus version creation under the scoped bearer, rather than allowing operator-seeded documents to hide this failure. (J2, J5)
- [MATERIAL] J2 says feedback/completion are forbidden wholesale. D-01 grants reads of all project records; feedback.get, feedback.listByProgram, completion.get, completion.listByRun and completion.listByProject are project-scoped reads in authorize.ts, with separate read handlers in operations/feedback.ts and operations/completion.ts. Grant those reads while retaining person-only writes, and cover them under the token so the table does not silently narrow the settled role. (J2, J5)
- [minor] The supplied jobs do not explicitly carry the required high-risk marking. Mark J2 (authorize) and J4 (enforce, verifier and token routes) high as the strand requires, so delegation and examination use the intended risk classification. (J2, J4)
- [minor] J1 names npm --workspace @nightshift/contracts run test, but packages/contracts/package.json has no test or typecheck scripts. Use the configured root checks with an appropriate contracts test selection; the listed command cannot verify J1 as written. (J1). An independent examiner reviewed decision dec_01M9F8F2Y7116BE3M2V31R7Z1M against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN: round 2 — 6 jobs, 1 starting at once (`dec_01M9F8K0MPT0Z0EY2AW40FEMRA`)
  Chose: J1: Contracts for the scoped token, without joining the Principal union yet. In packages/contracts: the `tok_` id prefix and ScopedTokenIdSchema in ids.ts (with ids tests); in principal.ts: ScopedTokenRoleSchema = z.enum(["planner"]) (one member, comment says adding one is a deliberate edit); ScopedPrincipalSchema = strictObject { kind: literal "scoped", tokenId, orgId, name (non-empty string), role } (exported but NOT yet added to PrincipalSchema's union; J2 does that); ScopedTokenClaimsSchema, strict like ExecutionTokenClaimsSchema: iss, sub (= tokenId), aud EXECUTION_TOKEN_AUDIENCE, nightshift: strictObject { kind: literal "scoped", tokenId, orgId } (projects/role/name deliberately NOT in the claims), iat, and exp optional (absent for a never-expiring token); tests showing execution claims fail ScopedTokenClaimsSchema and vice versa. A new contracts module (v1/scoped-token.ts): ScopedTokenSchema record (schemaVersion 1, tokenId, orgId, name, role, projectIds non-empty, createdBy {userId}, createdAt, expiresAt: iso datetime or null meaning never, revokedAt optional, strict); CreateScopedTokenRequestSchema { name, projectIds (non-empty), role (planner), expiry optional: either an absolute expiresAt or never, absent meaning the plane sets 90 days }; DEFAULT_SCOPED_TOKEN_LIFETIME_DAYS = 90; CreateScopedTokenResponseSchema = strictObject { token, record } (the ONLY schema with `token`); list, revoke and self-read response schemas. Register ScopedToken in IDENTITY_RECORD_NAMES/IDENTITY_SCHEMAS/IDENTITY_EXAMPLES with a valid example; export from the package index.
  depends on: nothing (starts at once)
  touches: packages/contracts/src/ids.ts, packages/contracts/src/ids.test.ts, packages/contracts/src/v1/principal.ts, packages/contracts/src/v1/scoped-token.ts, packages/contracts/src/v1/scoped-token.test.ts, packages/contracts/src/v1/identity-registry.ts, packages/contracts/src/v1/index.ts, packages/contracts/src/index.ts, packages/contracts/src/v1/examples.ts
  - `npx vitest run packages/contracts` passes, including identity-registry tests over the new ScopedToken example, and root `npm run typecheck` and `npm run lint` pass
  - ScopedTokenClaimsSchema rejects unknown keys and an execution token's claims; ExecutionTokenClaimsSchema rejects a scoped token's claims (tests)
  - No schema other than CreateScopedTokenResponseSchema carries the token secret
  - PrincipalSchema is unchanged (still two members) so the repo builds untouched

J2: Join ScopedPrincipalSchema into PrincipalSchema's union and hold the new kind in authorize; then make every principal match in the repo true with three kinds. Core authorize.ts: PLANNER_ACCESS (and SCOPED_ACCESS_BY_ROLE keyed by ScopedTokenRole) typed Readonly<Record<Operation, ScopedAccess>>, ScopedAccess = "forbidden" | "granted_project" | "granted_listing" (granted_listing only for project.list, which the operation filters). Per D-01 the planner READS every project-scoped record: project.get, program list/get, program.getPlanDocument, prerequisite.list, every planDraft read, runs, run state, nodes, jobs, agents (get/list), event.list, decisions, checkpoints, verifications, examinations, routing decisions, measurements, artifacts including artifact.createDownloadUrl (transcripts and logs), dispatch.get, publication.list, gateHealth.get, compute/warm-cache reads, line.get, feedback.get, feedback.listByProgram, completion.get, completion.listByRun, completion.listByProject. It WRITES exactly program.createPlanUploadUrl (the plan's documents are uploaded through it before a version is put), planDraft.putVersion and planDraft.markAwaitingOwner. Everything else is forbidden: ratify, planDraft.answer/requestChanges/decline, project/program put, prerequisite.put, every run/node/job/agent/event/decision/checkpoint/verification/examination/routing/measurement/artifact write, agent.mintToken, dispatch writes, line writes, publication writes, feedback/completion writes, org config/credentials/secrets/github. Comment the table. AuthorizationTarget gains stored facts `grantedProjectIds?: readonly ProjectId[]` (absent refuses) and `scopedTokenState?: "live" | "revoked" | "expired"` (absent refuses). AuthorizationRefusal gains scoped_forbidden_operation, scoped_out_of_scope, token_revoked, token_expired. The scoped branch checks state first, then the table, then for granted_project target.projectId ∈ grantedProjectIds and target.orgId (when present) === principal.orgId; for granted_listing target.orgId when present === principal.orgId. authorize stays pure. authorize.test.ts gets a cell for every operation under a planner token, in the existing style, plus refusals for revoked, expired, unresolved state, missing grantedProjectIds, an ungranted project and another org. Union fallout, minimal but true: every `principal.kind` test in apps/api/src/operations (plans.ts, line.ts, dispatch.ts, feedback.ts, records.ts, completion.ts; projects.ts only if it fails to compile) and apps/api/src/local/identity.ts is read and made to say what it means with three kinds (a person = user, an agent = execution, a token neither); core/src/report and anything else matching on kind; apps/studio principalLabel and apps/cli principalOf show the token's name (minimum only, since S-02 and S-03 own those apps). Do NOT add Operations or routes; J4 does that.
  depends on: J1
  touches: packages/contracts/src/v1/principal.ts, packages/core/src/rules/authorize.ts, packages/core/src/rules/authorize.test.ts, packages/core/src/report/**, apps/api/src/operations/plans.ts, apps/api/src/operations/line.ts, apps/api/src/operations/dispatch.ts, apps/api/src/operations/feedback.ts, apps/api/src/operations/records.ts, apps/api/src/operations/completion.ts, apps/api/src/local/identity.ts, apps/studio/src/lib/plan-draft.ts, apps/cli/src/commands/plan.ts
  - PrincipalSchema is a three-member discriminated union including ScopedPrincipalSchema
  - The planner table is Record<Operation, …>: adding an Operation without an entry is a type error
  - authorize.test.ts has a cell for every Operation under a planner token (allowed set exactly as the objective lists, including createPlanUploadUrl and the feedback/completion reads), plus revoked, expired, unresolved-state, missing grantedProjectIds, ungranted project and other-org refusals
  - authorize reads no clock and no store
  - Every principal-kind test in apps/api/src/operations and apps/api/src/local/identity.ts treats a scoped token as neither a person nor an agent
  - `npm run build`, `npm run typecheck`, `npm run lint` and `npm run test` pass

J3: The ScopedTokenStore port and its persistence. In packages/core/src/ports/stores.ts add ScopedTokenStore { put(record), get(orgId, tokenId), listByOrg(orgId), revoke(orgId, tokenId, at) } (revoke idempotent; put create-only or not, the worker decides and documents) and add `scopedTokens` to IdentityStores. Implement it in the memory store (which the SQLite local stores reuse), in the DynamoDB stores on the main table under the org partition (PK ORG#{orgId}, SK TOKEN#{tokenId}, keys in aws/keys.ts; no new table, no CDK change), and wherever else IdentityStores is constructed (test doubles, the api's testing fixtures) so the build stays green. Add a conformance section in test/src/conformance for the identity adapters (memory, local/SQLite, and aws where its suite runs) covering put/get/listByOrg/revoke, org isolation, and records round-tripping through ScopedTokenSchema.
  depends on: J1
  touches: packages/core/src/ports/stores.ts, packages/persistence/src/memory/**, packages/persistence/src/local/**, packages/persistence/src/aws/**, test/src/conformance/**, apps/api/src/testing/**
  - IdentityStores has scopedTokens and every adapter that supplies IdentityStores implements it
  - The conformance suite runs the scoped-token section against memory and SQLite (and aws where its suite runs) and passes
  - A token is never listed or got under another organisation (conformance test)
  - `npm run build`, `npm run typecheck`, `npm run lint` and the persistence and conformance tests pass

J4: The scoped token in the API. (1) Operations: add scopedToken.create, scopedToken.list, scopedToken.revoke, scopedToken.getSelf to Operation in core authorize.ts; every execution role forbids all four; the planner table forbids create/list/revoke and gives getSelf an access that needs no project (its own record only); cells in authorize.test.ts. (2) Routes in apps/api/src/handler.ts and a new operations/tokens.ts: POST /orgs/{orgId}/tokens (user only; validates the request; refuses any projectId the org does not own with a 422 whose body is identical for an unknown project and another org's project; expiresAt = now + 90 days when the body gives none, null for never; mints with the existing signer and signClaims from tokens/mint.ts; stores the record; answers { token, record }), GET /orgs/{orgId}/tokens (records only), POST /orgs/{orgId}/tokens/{tokenId}/revoke, GET /token (a scoped token reads its own record). The token is never logged. route-table.test.ts stays total both ways. (3) Verifier: tokens/verify.ts keeps routing on iss; for a Nightshift-signed token it reads the claims' nightshift.kind and parses execution claims with ExecutionTokenClaimsSchema and scoped claims with ScopedTokenClaimsSchema, each strictly, so neither passes as the other (tests). A scoped JWT's exp, when present, matches the record's expiresAt; the record stays the authority. (4) RequestPrincipal gains the verified scoped token {kind:"scoped", tokenId, orgId}; lambda/authorizer.ts, lambda/api-handler.ts principalFrom, local/server.ts authenticate and testing/local-control-plane.ts authenticate accept it (the local instance signs and verifies with its process key pair). (5) enforce.ts third branch: read the record from stores.scopedTokens (one read per request, no cache); a missing record refuses with 403; compute scopedTokenState from revokedAt/expiresAt against the clock; build ScopedPrincipal { kind, tokenId, orgId, name, role } from the record; place grantedProjectIds and the project's owning org (via projectOrgs) on the target; ask authorize; return the principal. EnforceOptions gains scopedTokens and clock. (6) operations/projects.ts: project.list under a token returns only granted projects that still belong to the token's org. (7) Tests: enforce.test.ts cases for the scoped branch (live, revoked, expired, missing record, ungranted project, other org); handler tests for create/list/revoke/self, 422 indistinguishability, the 90-day default, never, and that no route but create returns `token`.
  depends on: J2, J3
  touches: packages/core/src/rules/authorize.ts, packages/core/src/rules/authorize.test.ts, apps/api/src/handler.ts, apps/api/src/operations/tokens.ts, apps/api/src/operations/projects.ts, apps/api/src/auth/**, apps/api/src/tokens/**, apps/api/src/lambda/**, apps/api/src/local/server.ts, apps/api/src/local/main.ts, apps/api/src/testing/local-control-plane.ts, apps/api/src/route-table.test.ts, apps/api/src/handler.test.ts, apps/api/src/params.ts
  - Operation includes the four scopedToken.* operations; every table is still exhaustive; route-table.test.ts passes in both directions
  - POST /orgs/{orgId}/tokens returns { token, record } with expiresAt now+90d by default and null for never; list, revoke and GET /token never return the secret (tests)
  - Create naming another org's project and a nonexistent project return the same 422 body (test)
  - enforce reads the token's record on every request and refuses revoked, expired and missing records with 403 before any operation runs (tests)
  - The verifier refuses scoped claims presented as an execution token and vice versa (tests)
  - The local instance and the test local-control-plane accept a token they minted
  - project.list under a token returns only granted projects
  - `npm run build`, `npm run typecheck`, `npm run lint`, `npm run test` pass

J5: Suites that run under a real scoped token, never under the operator's session (AGENTS.md's engine-token lesson): mint the token through POST /orgs/{orgId}/tokens as the operator, then drive every request with that token as the bearer through the local control plane / local server, so verification, enforce and authorize all run. (a) Isolation, in the style of apps/api/src/isolation.test.ts: a granted project is readable; an ungranted project in the same org and a project in another org are refused with 403 for reads and writes, revealing nothing; a revoked token, an expired token (clock advanced past expiresAt) and a token whose record is deleted are refused; every person-only operation (ratify, answer, requestChanges, decline, run/dispatch writes, decisions, feedback/completion writes, token create/list/revoke, org config/credentials/secrets) is refused. (b) Plans: under the token upload the contract, plan and conversation through program.createPlanUploadUrl, write a plan version over them and mark it awaiting the owner, then read it back and see that the version's author and the act's by are the scoped principal with the token's name. (c) Records: under the token list a run's nodes, decisions, verifications and events; read feedback and completion records; open an artifact body (download URL, then fetch the bytes through the local object store).
  depends on: J4
  touches: apps/api/src/scoped-token-isolation.test.ts, apps/api/src/scoped-token-plans.test.ts, apps/api/src/scoped-token-records.test.ts, test/src/local/**
  - Every request beyond setup (minting the token and seeding run records) uses the scoped token as the bearer; plan documents are uploaded under the token, not seeded
  - Suites (a), (b) and (c) exist and pass under `npm run test`
  - The expired case is reached by advancing the clock, not by forging a record
  - `npm run typecheck` and `npm run lint` pass

J6: The HTTP client half the CLI and the Studio will call (S-02/S-03 build on it). In packages/persistence/src/http: add the four token paths to routes.ts (POST/GET /orgs/{orgId}/tokens, POST /orgs/{orgId}/tokens/{tokenId}/revoke, GET /token) and a client module (scoped-tokens.ts) with create(orgId, body) → { token, record }, list(orgId), revoke(orgId, tokenId), self(), each parsing responses with the J1 schemas; export it from the http index and from the browser entry (packages/persistence/src/http/browser), updating browser-entry.test.ts if it pins exports. Add an adapter test in the style of apps/api/src/http-planning.test.ts that runs the client against the real handler: create, list, revoke, and self under the minted token.
  depends on: J4
  touches: packages/persistence/src/http/routes.ts, packages/persistence/src/http/scoped-tokens.ts, packages/persistence/src/http/index.ts, packages/persistence/src/http/browser/**, apps/api/src/http-scoped-tokens.test.ts
  - The client is exported from @nightshift/persistence's http entry and browser entry
  - A test drives create, list, revoke and self through the real handler and passes
  - Every path is built in routes.ts
  - `npm run build`, `npm run typecheck`, `npm run lint`, `npm run test` pass. Revised after round-1 review. (1) The planner table now grants program.createPlanUploadUrl and program.getPlanDocument for granted projects, because the HTTP planning client uploads the contract, plan and conversation through that operation before putVersion. J5 now uploads the documents under the token instead of seeding them as the operator. (2) The planner table now grants feedback.get/listByProgram and completion.get/listByRun/listByProject as reads (D-01: read everything), and keeps their writes person-only. J5 covers them. (3) Risk at delegation: J2 and J4 high, matching the plan's marking of authorize, enforce, the verifier and the token routes as high. J1, J3, J5 and J6 medium. (4) J1 is verified through the root checks with a contracts test selection (npx vitest run packages/contracts), because the contracts package has no scripts of its own. Structure is unchanged: the union join goes into one job (J2) with authorize and the minimal consumer fixes, so the build stays green when it merges. J1 (contracts, no union join) comes first. J2 (core authorize + union + consumers) runs in parallel with J3 (ScopedTokenStore port + memory/SQLite/DynamoDB + conformance), on disjoint files. The four new Operations are added in J4 with their routes, because route-table.test.ts must stay total in both directions. J4 is the API: verifier on claims' nightshift.kind, minting, the routes, enforce's third branch, project.list filtering, lambda/local authenticate. J5 (token-driven suites) and J6 (HTTP client + browser entry) wait on J4 and run in parallel on disjoint files. Fixed paths: POST /orgs/{orgId}/tokens, GET /orgs/{orgId}/tokens, POST /orgs/{orgId}/tokens/{tokenId}/revoke, GET /token. Revoked/expired reach authorize as a stored fact on the target (scopedTokenState), which the plan allows.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-01:** STRAND PLAN REVIEW: round 2 of 2 — sound (`dec_01M9F8N9W7YBRH7ZRTGDFMVF7Z`)
  Chose: The revised split covers the strand's acceptance, including token-authenticated document uploads, author attribution, record and artifact reads, isolation, revocation, and local-instance support. The dependencies preserve buildable merge points: contracts precede the independent authorization and store jobs, operations land with their routes, and the final API suites and HTTP client can proceed in parallel without a necessary file overlap.. An independent examiner reviewed decision dec_01M9F8K0MPT0Z0EY2AW40FEMRA against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-03:** STRAND PLAN: round 1 — 2 jobs, 2 starting at once (`dec_01M9FBEN5274YAVYMBYN8B04CH`)
  Chose: J1: Add an organisation tokens page to the Studio (apps/studio). (a) A new optional port on `Studio` in apps/studio/src/studio.tsx: `tokens?: { list(orgId): Promise<readonly ScopedToken[]>; create(orgId, body: CreateScopedTokenRequest): Promise<CreateScopedTokenResponse>; revoke(orgId, tokenId): Promise<ScopedToken> }` — the shape of `ScopedTokensClient` from packages/persistence/src/http/scoped-tokens.ts minus `self`. Compose it in apps/studio/src/main.tsx with `createHttpScopedTokens({ transport })` (export it from the persistence browser/http entry if not already reachable). In apps/studio/src/test-support.tsx add a `tokens` option (default on) backed by the memory stores' `scopedTokens` store: create mints a record (createdBy u1, createdAt from now(), expiresAt from the expiry kind, 90 days when absent) and returns a fake secret; revoke calls the store. (b) A route `settings/tokens` with a page apps/studio/src/pages/tokens.tsx, reached from the organisation settings page (a link/tab on settings.tsx and/or a sidebar entry). It lists every token of the org with name, projects by name (from the project list; fall back to the id), creator (userId), created, expiry ('never' when null), and state (active / expired / revoked). Revoke sits behind a confirmation dialog (components/ui/dialog), then refreshes the list. (c) Create is a form: name, projects chosen from the organisation's project list (checkboxes; at least one), expiry from a select of 30 days / 90 days / a year / never with 90 days selected by default, role 'planner'. On success a response view shows the secret once with a copy control (navigator.clipboard.writeText) and a warning that it will not be shown again. The secret is held in React component state only: never written to localStorage, sessionStorage, the react-query cache (do not return it from a query or keep the mutation's data holding it — use useMutation with onSuccess moving it into local state and reset() the mutation, or call the port directly), nor the URL; closing the view (or leaving the page) clears it. Use semantic theme utilities only, per the theme rule in AGENTS.md (theme-guard.test.ts must pass). Without the port (`tokens` undefined) the page says tokens are not available here.
  depends on: nothing (starts at once)
  touches: apps/studio/src/studio.tsx, apps/studio/src/main.tsx, apps/studio/src/test-support.tsx, apps/studio/src/app.tsx, apps/studio/src/pages/tokens.tsx, apps/studio/src/pages/tokens.test.tsx, apps/studio/src/pages/settings.tsx, apps/studio/src/components/app-sidebar.tsx, packages/persistence/src/http/index.ts
  - Visiting /settings/tokens in a jsdom test over the memory stores lists seeded tokens with name, project names, creator, created, expiry and state (including a revoked one and a never-expiring one)
  - Revoke asks for confirmation; confirming marks the token revoked in the memory store and in the list; cancelling changes nothing
  - Creating a token with a name, one project and the default expiry stores a record expiring 90 days after now, and shows the secret once with a copy button that writes it to the clipboard
  - A test asserts that after creation the secret appears in no localStorage/sessionStorage key or value, in no query-cache entry (client.getQueryCache()/getMutationCache() serialised), and not in the router location; and that after closing the view it is no longer in the document
  - The tokens page is reachable by a link from the organisation settings page
  - apps/studio typecheck, lint, theme-guard test and the Studio's test suite pass

J2: On the Studio plan page, show a scoped author as the token's name marked as a token. `principalLabel` in apps/studio/src/lib/plan-draft.ts already returns `principal.name` for kind 'scoped'; change it so a scoped principal reads as `<name> (token)` (keep user and other kinds unchanged), so the versions/acts list ('Version N by …') and the 'answered by'/'written into the plan by' lines in apps/studio/src/pages/plan.tsx mark a token author. If the acts list renders the author elsewhere without principalLabel, route it through principalLabel too.
  depends on: nothing (starts at once)
  touches: apps/studio/src/lib/plan-draft.ts, apps/studio/src/lib/plan-draft.test.ts, apps/studio/src/pages/plan.tsx, apps/studio/src/pages/plan.test.tsx
  - principalLabel({kind:'scoped', name:'deep-diver', ...}) returns 'deep-diver (token)'; user principals still return their userId
  - A plan.test.tsx test seeds a draft whose version is authored by a scoped principal and asserts the versions list shows 'by deep-diver (token)'
  - A plan-draft test covers a decision answered by a scoped principal being attributed with the token label
  - apps/studio tests, typecheck and lint pass. Two independent jobs touching disjoint files, run in parallel. J1 is the tokens page: the port, its HTTP and memory composition, the route, the list/revoke/create views and the secret-handling tests. These share studio.tsx/test-support/app.tsx, so splitting them would just make the jobs conflict. J2 is the small plan-page author label. S-01 has already merged the contracts, the HTTP client (createHttpScopedTokens) and the memory ScopedTokenStore, so neither job waits on another strand. The creator is shown as a userId because the Studio's stores have no user directory.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-03:** STRAND PLAN REVIEW: round 1 of 2 — sound (`dec_01M9FBFX1YPTG6HV1PY3349ESJ`)
  Chose: The two jobs cover the strand's acceptance and can run independently: J1 owns token management and secret handling, while J2 updates the shared author label already used by versions, acts, and decision answers. The required contracts, memory store, and browser HTTP client are present, and the jobs have disjoint implementation and test files, allowing either merge order without an additional dependency.. An independent examiner reviewed decision dec_01M9FBEN5274YAVYMBYN8B04CH against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** DEPARTURE: the plan says the skill has an agent holding a token "mark a READY plan as awaiting its owner", but the CLI has no command for that (only the HTTP client's planning.markAwaitingOwner and the plane's planDraft.markAwaitingOwner route exist). I am adding `nightshift plan ready <program> [--version <n>] [--note <text>] [--project <id>]`, which marks the named (default: latest) version awaiting its owner, and the skill tells the agent to use it. (`dec_01M9FBG4Z0TM3WZM217YXW48HY`)
  Chose: Add `nightshift plan ready` to the CLI in the plan-commands job. The objective requires an agent with a token to end planning by marking the draft awaiting its owner with no sign-in; without a command it cannot.
  Weighed: Have the skill call the HTTP API directly with curl, rejected because the skill would carry a route and a bearer header by hand, outside every refusal message failures.ts gives
  Weighed: Add an MCP tool instead, rejected because the planning skill drives the CLI throughout (plan put / check), and the CLI command is the one place a person can use too
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN: round 1 — 6 jobs, 3 starting at once (`dec_01M9FBHS8M2YCYW1FAVJ6TSBFD`)
  Chose: J1: One rule for opening a control-plane session from the environment, shared by the CLI and the MCP server. In `@nightshift/persistence/http`'s session module (packages/persistence/src/http/session/), add a single resolver: when `NIGHTSHIFT_API_ENDPOINT` is set (non-empty) together with `NIGHTSHIFT_API_TOKEN_FILE` (read on every request, trimmed) or `NIGHTSHIFT_API_TOKEN` (static), it yields the endpoint and a token provider and NO profile; otherwise it falls back to the profile (`requireProfile` + `createTokenProvider` / local token file) exactly as today. The environment wins over a profile when both are present. It also reports the stage when it can be derived truthfully: from the profile, or from an endpoint of the exact form `https://api.<stage>.nightshift.wildorder.dev`; otherwise undefined. Move the env-name constants (`NIGHTSHIFT_API_ENDPOINT`, `NIGHTSHIFT_API_TOKEN`, `NIGHTSHIFT_API_TOKEN_FILE`) into that module and re-export them from apps/mcp/src/compose.ts so existing importers keep working. Make apps/mcp/src/compose.ts `createOrchestratorTransport`, and apps/cli/src/session.ts `openSession` and `openFreshSession`, all use it. Change the CLI `Session` so `profile` is optional (absent for an environment session) and the session carries `endpoint` and `stage?` (and for openFreshSession the bearer: the env token itself). Fix every CLI command that reads `session.profile` or calls `requireProfile` directly (grep apps/cli/src: whoami, rate, gate-health, completion and any other) so it works without a profile, keeping whoami's present output for a profile session (whoami's token-specific output is a later job; for now an env session may print the endpoint and skip profile lines). Commands that by nature need a profile (`login`, `logout`, `use`, `local`, `id`) are unchanged. Unit tests in the persistence session tests and apps/cli for: env pair with token, env pair with token file, env wins over profile, profile fallback, stage derivation (api.dev... -> dev; localhost -> undefined).
  depends on: nothing (starts at once)
  touches: packages/persistence/src/http/session/**, packages/persistence/src/http/index.ts, apps/cli/src/session.ts, apps/cli/src/commands/whoami.ts, apps/cli/src/commands/rate.ts, apps/cli/src/commands/gate-health.ts, apps/cli/src/commands/completion.ts, apps/cli/src/commands/*.ts (only where requireProfile/session.profile is read), apps/mcp/src/compose.ts
  - A single exported resolver in packages/persistence/src/http/session/ decides env-vs-profile; apps/mcp/src/compose.ts and apps/cli/src/session.ts both call it and neither re-implements the env check
  - With NIGHTSHIFT_API_ENDPOINT and NIGHTSHIFT_API_TOKEN (or _FILE) set and no config directory, `openSession` and `openFreshSession` succeed and send that token as the bearer; with both env and a profile, the env token is used
  - Session exposes endpoint and an optional stage, derived only from a profile or an `https://api.<stage>.nightshift.wildorder.dev` endpoint
  - No CLI command other than login/logout/use/local/id throws NotLoggedIn when the env pair is set; existing apps/cli and apps/mcp tests pass
  - build, typecheck, lint and the touched packages' tests pass

J2: `nightshift token create --name <n> --projects <id,…> [--expires <90d|never|…>]`, `nightshift token list`, `nightshift token revoke <name|id>` in a new apps/cli/src/commands/token.ts, registered in apps/cli/src/cli.ts (a new `case "token"`, a parser, and usage lines placed directly after the `org`/`secret` usage lines — do not edit the `plan` or `run` usage/parsers, another job does). Use `createHttpScopedTokens` from @nightshift/persistence/http over `openSession(environment).transport`; the org is the person's acting org, resolved the way existing org commands (org-config.ts / completion.ts) resolve it. `--expires` accepts `<n>d` (and `<n>h` if the contract allows) or `never`; absent means the plane's default of 90 days (D-02) — map to the contract's CreateScopedTokenRequest. Create prints the secret ALONE on stdout (one line, nothing else on stdout) and everything else — the token's name, id, projects, expiry and a sentence that the secret will not be shown again — on stderr. `list` prints name, id, projects, expiry (or never), created, and revoked/expired state. `revoke` accepts a name or a token id; a name matching no live token, or more than one, is a usage error naming the candidates. Unit tests in apps/cli/src/commands/token.test.ts against a fake transport, plus a case in test/src/cli/commands.test.ts creating, listing and revoking a token against the real local control plane as the signed-in operator.
  depends on: nothing (starts at once)
  touches: apps/cli/src/commands/token.ts, apps/cli/src/commands/token.test.ts, apps/cli/src/cli.ts, test/src/cli/commands.test.ts
  - `token create` writes exactly the secret and a newline to stdout and the not-shown-again sentence to stderr
  - `token list` and `token revoke <name>` / `token revoke <id>` work against the real local control plane in test/src/cli/commands.test.ts
  - --expires never / 30d / absent map to the contract's request correctly; a malformed value is a bad_usage error
  - Usage text lists the three token commands; `nightshift --help` test (if any) updated
  - build, typecheck, lint and the apps/cli and test/src/cli tests pass

J3: `whoami` and refusals under a token (SC-07). In apps/cli/src/commands/whoami.ts: when the session's bearer is a scoped token (an environment session whose `GET /token` via `createHttpScopedTokens(...).self()` answers), print `kind scoped`, the token's name, its id, its organisation, its projects, and its expiry (or `never`), from the token's own record — not from claims; a person's whoami is unchanged. Decide token-vs-person by asking the plane, not by decoding the JWT shape, or by decoding the `nightshift.kind` claim and then reading the record (say which in a comment). In apps/cli/src/failures.ts add FailureCodes and messages for the four refusals the plane returns as `ControlPlaneError` codes: `scoped_forbidden_operation`, `scoped_out_of_scope`, `token_revoked`, `token_expired` (and `token_not_found` alongside). Each message says what the token may not do and what its owner does instead: forbidden op -> only a person may do this; for a ratification, the owner approves it with `nightshift run <program> --version <n>` (detect ratification from the refused operation text, e.g. `planDraft.ratify`/`programContract.ratify`, or the command); out of scope -> the token reaches only its granted projects, the owner can issue a token for this project with `nightshift token create`; revoked/expired -> the owner issues a new one with `nightshift token create`. None of these messages ever advises `nightshift login`. Tests in whoami.test.ts and failures.test.ts.
  depends on: J1
  touches: apps/cli/src/commands/whoami.ts, apps/cli/src/commands/whoami.test.ts, apps/cli/src/failures.ts, apps/cli/src/failures.test.ts
  - whoami under a scoped token prints kind, name, projects and expiry from the token's record, and never prints profile/credentials lines
  - Each of the four refusal codes maps to its own FailureCode and a message naming what the token may not do and the owner's alternative; the ratification case names `nightshift run <program> --version <n>`
  - A test asserts none of the scoped refusal messages contains `nightshift login`
  - build, typecheck, lint and apps/cli tests pass

J4: The plan commands for a token-written plan (D-04, SC-06), `plan ready`, and the Studio address. In apps/cli/src/commands/plan.ts and run.ts/run-program.ts and cli.ts: (a) `planRatify` (`nightshift plan ratify <program> [--version <n>]`) and `ratifyVersionOf` (used by `nightshift run <program> [--version <n>]`, both local and --remote) resolve the latest version; when that version's `author.kind === "scoped"` they refuse (exit 1, nothing ratified, nothing written) unless `--version <n>` was given and equals it, printing the version number, the token's name (`author.name`) and when it was written (`createdAt` or equivalent on the version), and the exact command to approve it. With `--version <n>` they ratify that version's planHash (fetch that version), and the plane's existing `not_latest_version` refusal answers if a newer exists — surface it legibly. A person-written latest version needs no flag and behaves exactly as today, and `--version` on a person's plan ratifies that version. Caveat: `ratifyVersionOf` may put a new version itself when the repo's config differs; the D-04 check is made against the version the plane held BEFORE that write, and `--version` is compared to that version, then the newly written (person-authored) version is what is ratified. (b) a new `nightshift plan ready <program> [--version <n>] [--note <text>] [--project <id>]` calling `planning.markAwaitingOwner` on the named or latest version, printing the version, the draft's new state and the Studio address. (c) `plan put` and `plan show` print the Studio page of the plan: host `studio.<stage>.nightshift.wildorder.dev` (same rule as infra/cdk/src/lib/hostnames.ts `studioHostnameFor`; add `studioUrlFor` to apps/cli/src/hostnames.ts pinned by a test) and the Studio's route for a program's plan (find it in apps/studio routes). Use the session's `stage` from J1; when it is undefined (an endpoint that is not the hostname rule, e.g. localhost) print no address at all. Usage text and parsers in cli.ts for plan ratify --version, plan ready, run --version. Unit tests for each branch.
  depends on: J1, J2
  touches: apps/cli/src/commands/plan.ts, apps/cli/src/commands/run.ts, apps/cli/src/commands/run-program.ts, apps/cli/src/commands/program-run.ts, apps/cli/src/cli.ts, apps/cli/src/hostnames.ts, apps/cli/src/hostnames.test.ts, apps/cli/src/commands/*.test.ts for plan/run
  - plan ratify and run refuse a scoped-authored latest version without --version, naming version, token name and written time, and ratify nothing
  - With --version equal to the latest they ratify that version's hash; with an older --version the plane's not_latest_version answers and is printed legibly
  - A person-authored latest version ratifies with no flag as before (existing tests unchanged)
  - ratifyVersionOf's check uses the version held before its own config write, tested
  - `nightshift plan ready` marks the version awaiting_owner
  - plan put/show print `https://studio.<stage>.nightshift.wildorder.dev/...` when the stage is known and print no Studio line when it is not
  - build, typecheck, lint and apps/cli tests pass

J5: A suite under a real scoped token, against the real handler. New test/src/cli/scoped-token.test.ts (reuse test/src/cli/operator.ts; mint the token through the signed-in operator with `nightshift token create` or `POST /orgs/{orgId}/tokens`, as apps/api/src/testing/scoped-token-world.ts does) that builds a CLI environment with NO profile and only NIGHTSHIFT_API_ENDPOINT + NIGHTSHIFT_API_TOKEN and drives: `whoami` (kind, name, projects, expiry); `plan put`, `plan show`, `plan check`, `plan ready` on a granted project; the read commands (report, gates --recorded, remote status or whichever read commands exist) on a granted project; `plan ratify` and `run` refused with the scoped_forbidden_operation message (no `nightshift login` in output); a command against an ungranted project refused as out of scope; then, as the person, `plan ratify` refused without --version and succeeding with --version <n>. Also drive the MCP orchestrator-role read tools `program_status`, `program_get` and `run_activity` under the same token (compose the orchestrator server with the env pair, as test/src/mcp suites compose it) on a project with a run. Where one of these makes a read the scoped table (PLANNER_ACCESS / SCOPED_ACCESS_BY_ROLE in packages/core/src/rules/authorize.ts) refuses: grant it in the table if it reads a project's record (D-01: a token reads everything its projects record), and change the MCP tool if it reads something that is not a project's record; add a unit test in authorize's tests for any grant.
  depends on: J3, J4
  touches: test/src/cli/scoped-token.test.ts, test/src/cli/operator.ts, packages/core/src/rules/authorize.ts (only if a read was missed), packages/core/src/rules/authorize.test.ts, apps/mcp/src/** (only if a tool reads a non-project record)
  - test/src/cli/scoped-token.test.ts runs every listed command with an environment holding only the endpoint and the token, against startLocalControlPlane
  - program_status, program_get and run_activity succeed under the token in the suite
  - Every refusal asserted in the suite prints no `nightshift login` advice
  - Any table change is a grant of a project-record read only, with an authorize unit test; no write is granted
  - build, typecheck, lint and the full test suite pass

J6: The skill and the documentation. (a) skills/plan-program/SKILL.md: where it now says to ask "Run it?" when READY (around line 539), add the path for an agent holding a token (NIGHTSHIFT_API_ENDPOINT and NIGHTSHIFT_API_TOKEN in its environment, or `nightshift whoami` saying `kind scoped`): it ends a READY plan with `nightshift plan ready <program>`, reports the version number and the Studio address that command prints (if none is printed, says so), says the owner approves it with `nightshift run <program> --version <n>`, and never asks "Run it?" and never tries to ratify or run. Also state that `words` are only ever the human's own typed or transcribed messages in the planning session; an agent handed the human's wishes by another model leaves `words` out. (b) docs/architecture.md: the next free A- number (A-74 unless a higher one exists) in the decisions table, in the style of A-73: three principal kinds (user, execution, scoped), the stored token record is the authority on what a token reaches (read on every request, never cached), a token is never a person (it cannot ratify, run, answer a decision, or issue tokens; an approval of a plan a token wrote names its version, D-04), with the rejected alternatives (`nightshift login --token`; enforcing a person read it in the plane). (c) AGENTS.md: an as-built note: every new operation is decided in the scoped table (SCOPED_ACCESS_BY_ROLE in packages/core/src/rules/authorize.ts) as well as the execution tables. Do not edit docs/programs/ of any other program.
  depends on: nothing (starts at once)
  touches: skills/plan-program/SKILL.md, docs/architecture.md, AGENTS.md
  - SKILL.md tells a token-holding agent to finish with `nightshift plan ready`, report version and Studio address, and never ask "Run it?"
  - SKILL.md says `words` are only the human's own typed or transcribed messages and an agent relaying another model leaves them out
  - docs/architecture.md has a new A- row for the third principal kind with the record-as-authority and token-is-never-a-person points
  - AGENTS.md has the scoped-table note
  - npm run lint and any doc/skill reference tests (e.g. test/src/cli/reference-audit.test.ts) pass. S-01 (contracts, authorize table with token_revoked/token_expired/scoped_*, the routes and createHttpScopedTokens client, suites) is already merged onto this branch, so S-02 builds directly on it. J1 (env session) is the foundation for whoami, the Studio address (needs the stage) and the suite; it runs in parallel with J2 (token commands, a new file plus a `token` case in cli.ts) and J6 (skill/docs, which name commands fixed in this plan: `plan ready`, `--version`). J3 (whoami+failures) needs J1's session shape. J4 (all plan.ts/run changes: D-04, plan ready, Studio address) needs J1's stage, and waits for J2 only because both edit cli.ts's usage text and parsers. J3 and J4 touch disjoint files and run together. J5 is the end-to-end suite and any authorize-table fix, so it waits for J3 and J4. Departure recorded: the CLI had no command to mark a draft awaiting its owner, so J4 adds `nightshift plan ready`. SC-06/SC-07 are the program's criteria for D-04 and whoami/refusals; their content is restated in J3/J4 from the strand objective.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN REVIEW: round 1 of 2 — revise (`dec_01M9FBKM2FSKVJ5C5N34Y32A5R`)
  Chose: The split covers the strand's acceptance, and the main dependency edges keep overlapping CLI edits apart. Two behavioral requirements need clarification before implementation: J4 gives incompatible instructions for an older explicit version, and the session-to-Studio URL rule invents a hosted address for local profiles.
- [MATERIAL] J4 requires refusing locally unless --version equals the scoped-authored latest version, but also requires an older --version to reach the plane and return not_latest_version. Those cannot both hold for an already-stale explicit version. Specify one consistent path for missing versus stale explicit versions, including the config-write case, so the worker can implement and test the stated acceptance without choosing between contradictory requirements. (J4)
- [MATERIAL] J1 derives stage from every profile and J4 constructs a hosted Studio URL whenever stage is defined. apps/cli/src/commands/local.ts writes a profile with stage local and a loopback API endpoint, so this produces https://studio.local.nightshift.wildorder.dev/... for an existing supported session. That is not its Studio address. Distinguish a known hosted Studio address from a profile's stage, and cover the local-profile case as well as the profile-less localhost case; omit the address when it cannot be derived truthfully. (J1, J4)
- [minor] The skill's proposed test treats the environment endpoint/token pair itself as proof of a scoped principal. apps/mcp/src/compose.ts already supports that pair for machine-client credentials, and J1 preserves the general bearer-token path. Use whoami's scoped kind to select the owner-handoff behavior rather than equating the credential source with the principal kind; this also covers NIGHTSHIFT_API_TOKEN_FILE. (J6). An independent examiner reviewed decision dec_01M9FBHS8M2YCYW1FAVJ6TSBFD against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN: round 2 — 6 jobs, 3 starting at once (`dec_01M9FBN34G3TJ9VCC8B2QXV04F`)
  Chose: J1: One rule for opening a control-plane session from the environment, shared by the CLI and the MCP server. In `@nightshift/persistence/http`'s session module (packages/persistence/src/http/session/), add a single resolver: when `NIGHTSHIFT_API_ENDPOINT` is set (non-empty) together with `NIGHTSHIFT_API_TOKEN_FILE` (read on every request, trimmed) or `NIGHTSHIFT_API_TOKEN` (static), it yields the endpoint and a token provider and NO profile; otherwise it falls back to the profile (`requireProfile` + `createTokenProvider` / local token file) exactly as today. The environment wins over a profile when both are present. It also reports `hostedStage`: the stage ONLY when the API endpoint (whether from the environment or a profile) is exactly of the hosted form `https://api.<stage>.nightshift.wildorder.dev` (optionally with a trailing slash); for anything else — a loopback/localhost endpoint, the local profile written by `nightshift local` (stage `local`), any other host — it is undefined. It is never taken from a profile's `stage` field alone. Move the env-name constants (`NIGHTSHIFT_API_ENDPOINT`, `NIGHTSHIFT_API_TOKEN`, `NIGHTSHIFT_API_TOKEN_FILE`) into that module and re-export them from apps/mcp/src/compose.ts so existing importers keep working. Make apps/mcp/src/compose.ts `createOrchestratorTransport`, and apps/cli/src/session.ts `openSession` and `openFreshSession`, all use it. Change the CLI `Session` so `profile` is optional (absent for an environment session) and the session carries `endpoint` and `hostedStage?` (and for openFreshSession the bearer: the env token itself). Fix every CLI command that reads `session.profile` or calls `requireProfile` directly (grep apps/cli/src: whoami, rate, gate-health, completion and any other) so it works without a profile, keeping whoami's present output for a profile session (whoami's token-specific output is a later job; for now an env session may print the endpoint and skip profile lines). Commands that by nature need a profile (`login`, `logout`, `use`, `local`, `id`) are unchanged. Unit tests in the persistence session tests and apps/cli for: env pair with token, env pair with token file, env wins over profile, profile fallback, hostedStage (env api.dev endpoint -> dev; hosted profile -> its stage; local profile -> undefined; localhost env endpoint -> undefined).
  depends on: nothing (starts at once)
  touches: packages/persistence/src/http/session/**, packages/persistence/src/http/index.ts, apps/cli/src/session.ts, apps/cli/src/commands/whoami.ts, apps/cli/src/commands/rate.ts, apps/cli/src/commands/gate-health.ts, apps/cli/src/commands/completion.ts, apps/cli/src/commands/*.ts (only where requireProfile/session.profile is read), apps/mcp/src/compose.ts
  - A single exported resolver in packages/persistence/src/http/session/ decides env-vs-profile; apps/mcp/src/compose.ts and apps/cli/src/session.ts both call it and neither re-implements the env check
  - With NIGHTSHIFT_API_ENDPOINT and NIGHTSHIFT_API_TOKEN (or _FILE) set and no config directory, `openSession` and `openFreshSession` succeed and send that token as the bearer; with both env and a profile, the env token is used
  - Session exposes endpoint and an optional hostedStage, set only when the endpoint matches `https://api.<stage>.nightshift.wildorder.dev`; a `nightshift local` profile and a localhost endpoint give undefined, tested
  - No CLI command other than login/logout/use/local/id throws NotLoggedIn when the env pair is set; existing apps/cli and apps/mcp tests pass
  - build, typecheck, lint and the touched packages' tests pass

J2: `nightshift token create --name <n> --projects <id,…> [--expires <90d|never|…>]`, `nightshift token list`, `nightshift token revoke <name|id>` in a new apps/cli/src/commands/token.ts, registered in apps/cli/src/cli.ts (a new `case "token"`, a parser, and usage lines placed directly after the `org`/`secret` usage lines — do not edit the `plan` or `run` usage/parsers, another job does). Use `createHttpScopedTokens` from @nightshift/persistence/http over `openSession(environment).transport`; the org is the person's acting org, resolved the way existing org commands (org-config.ts / completion.ts) resolve it. `--expires` accepts `<n>d` (and `<n>h` if the contract allows) or `never`; absent means the plane's default of 90 days (D-02) — map to the contract's CreateScopedTokenRequest. Create prints the secret ALONE on stdout (one line, nothing else on stdout) and everything else — the token's name, id, projects, expiry and a sentence that the secret will not be shown again — on stderr. `list` prints name, id, projects, expiry (or never), created, and revoked/expired state. `revoke` accepts a name or a token id; a name matching no live token, or more than one, is a usage error naming the candidates. Unit tests in apps/cli/src/commands/token.test.ts against a fake transport, plus a case in test/src/cli/commands.test.ts creating, listing and revoking a token against the real local control plane as the signed-in operator.
  depends on: nothing (starts at once)
  touches: apps/cli/src/commands/token.ts, apps/cli/src/commands/token.test.ts, apps/cli/src/cli.ts, test/src/cli/commands.test.ts
  - `token create` writes exactly the secret and a newline to stdout and the not-shown-again sentence to stderr
  - `token list` and `token revoke <name>` / `token revoke <id>` work against the real local control plane in test/src/cli/commands.test.ts
  - --expires never / 30d / absent map to the contract's request correctly; a malformed value is a bad_usage error
  - Usage text lists the three token commands; `nightshift --help` test (if any) updated
  - build, typecheck, lint and the apps/cli and test/src/cli tests pass

J3: `whoami` and refusals under a token (SC-07). In apps/cli/src/commands/whoami.ts: when the session's bearer is a scoped token, print `kind scoped`, the token's name, its id, its organisation, its projects, and its expiry (or `never`), from the token's own record via `createHttpScopedTokens(...).self()` (GET /token) — not from claims; a person's whoami is unchanged. Decide token-vs-person by decoding the bearer's `nightshift.kind` claim and then reading the record, or by asking the plane; say which in a comment. A non-scoped bearer from the environment (e.g. a machine client's token) prints what can be known (endpoint, subject) and no profile lines. In apps/cli/src/failures.ts add FailureCodes and messages for the four refusals the plane returns as `ControlPlaneError` codes: `scoped_forbidden_operation`, `scoped_out_of_scope`, `token_revoked`, `token_expired` (and `token_not_found` alongside). Each message says what the token may not do and what its owner does instead: forbidden op -> only a person may do this; for a ratification, the owner approves it with `nightshift run <program> --version <n>` (detect ratification from the refused operation text, e.g. `planDraft.ratify`/`programContract.ratify`); out of scope -> the token reaches only its granted projects, the owner can issue a token for this project with `nightshift token create`; revoked/expired -> the owner issues a new one with `nightshift token create`. None of these messages ever advises `nightshift login`. Tests in whoami.test.ts and failures.test.ts.
  depends on: J1
  touches: apps/cli/src/commands/whoami.ts, apps/cli/src/commands/whoami.test.ts, apps/cli/src/failures.ts, apps/cli/src/failures.test.ts
  - whoami under a scoped token prints kind, name, projects and expiry from the token's record, and never prints profile/credentials lines
  - Each of the four refusal codes maps to its own FailureCode and a message naming what the token may not do and the owner's alternative; the ratification case names `nightshift run <program> --version <n>`
  - A test asserts none of the scoped refusal messages contains `nightshift login`
  - build, typecheck, lint and apps/cli tests pass

J4: The plan commands for a token-written plan (D-04, SC-06), `plan ready`, and the Studio address. In apps/cli/src/commands/plan.ts, run.ts/run-program.ts/program-run.ts and cli.ts, for both `nightshift plan ratify <program> [--version <n>]` (`planRatify`) and `nightshift run <program> [--version <n>]` (`ratifyVersionOf`, local and --remote). The rule, exactly: (1) Read the latest version L the plane holds (before any write). (2) WITHOUT --version: if L.author.kind is `scoped`, refuse: exit 1, nothing written, nothing ratified, print L's version number, the token's name (`author.name`), when it was written (the version's creation time), and the command to approve it (`nightshift run <program> --version <L>` / `nightshift plan ratify <program> --version <L>`). If L's author is a person, behave exactly as today (including ratifyVersionOf's config write). (3) WITH --version n, regardless of who wrote L: if n equals L, proceed as today for L (for ratifyVersionOf this includes the config write when the repository's config differs, after which the newly written version — the person's own — is what is ratified); if n is not L, fetch version n (unknown n is a usage error), do NOT do the config write, and ratify version n's planHash, letting the plane answer `not_latest_version` (n older than L), which is printed legibly (naming L as the latest). The check is never made against the version ratifyVersionOf itself wrote. (b) A new `nightshift plan ready <program> [--version <n>] [--note <text>] [--project <id>]` calling `planning.markAwaitingOwner` on the named or latest version, printing the version, the draft's new state and the Studio address (when known). (c) `plan put` and `plan show` print the Studio page of the plan when the session's `hostedStage` (from J1) is defined: host `studio.<hostedStage>.nightshift.wildorder.dev` (same rule as infra/cdk/src/lib/hostnames.ts `studioHostnameFor`; add `studioUrlFor` to apps/cli/src/hostnames.ts pinned by a test) and the Studio's route for a program's plan (find it in apps/studio routes). When hostedStage is undefined (local profile, localhost or any non-hosted endpoint) print no Studio line at all. Usage text and parsers in cli.ts for plan ratify --version, plan ready, run --version. Unit tests for each branch of (a), including the config-write case.
  depends on: J1, J2
  touches: apps/cli/src/commands/plan.ts, apps/cli/src/commands/run.ts, apps/cli/src/commands/run-program.ts, apps/cli/src/commands/program-run.ts, apps/cli/src/cli.ts, apps/cli/src/hostnames.ts, apps/cli/src/hostnames.test.ts, apps/cli/src/commands/*.test.ts for plan/run
  - plan ratify and run refuse a scoped-authored latest version without --version, naming version, token name and written time, writing and ratifying nothing
  - With --version equal to the latest they ratify it (run: after its config write if any, ratifying the written version); with an older --version they write nothing and the plane's not_latest_version is printed legibly
  - A person-authored latest version ratifies with no flag as before (existing tests unchanged)
  - `nightshift plan ready` marks the version awaiting_owner
  - plan put/show print `https://studio.<stage>.nightshift.wildorder.dev/...` when hostedStage is known and print no Studio line for a local profile or localhost endpoint, tested
  - build, typecheck, lint and apps/cli tests pass

J5: A suite under a real scoped token, against the real handler. New test/src/cli/scoped-token.test.ts (reuse test/src/cli/operator.ts; mint the token through the signed-in operator with `nightshift token create` or `POST /orgs/{orgId}/tokens`, as apps/api/src/testing/scoped-token-world.ts does) that builds a CLI environment with NO profile and only NIGHTSHIFT_API_ENDPOINT + NIGHTSHIFT_API_TOKEN and drives: `whoami` (kind, name, projects, expiry); `plan put`, `plan show`, `plan check`, `plan ready` on a granted project; the read commands (report, gates --recorded, remote status or whichever read commands exist) on a granted project; `plan ratify` and `run` refused with the scoped_forbidden_operation message (no `nightshift login` in output); a command against an ungranted project refused as out of scope; then, as the person, `plan ratify` refused without --version and succeeding with --version <n>. Also drive the MCP orchestrator-role read tools `program_status`, `program_get` and `run_activity` under the same token (compose the orchestrator server with the env pair, as test/src/mcp suites compose it) on a project with a run. Where one of these makes a read the scoped table (PLANNER_ACCESS / SCOPED_ACCESS_BY_ROLE in packages/core/src/rules/authorize.ts) refuses: grant it in the table if it reads a project's record (D-01: a token reads everything its projects record), and change the MCP tool if it reads something that is not a project's record; add a unit test in authorize's tests for any grant.
  depends on: J3, J4
  touches: test/src/cli/scoped-token.test.ts, test/src/cli/operator.ts, packages/core/src/rules/authorize.ts (only if a read was missed), packages/core/src/rules/authorize.test.ts, apps/mcp/src/** (only if a tool reads a non-project record)
  - test/src/cli/scoped-token.test.ts runs every listed command with an environment holding only the endpoint and the token, against startLocalControlPlane
  - program_status, program_get and run_activity succeed under the token in the suite
  - Every refusal asserted in the suite prints no `nightshift login` advice
  - Any table change is a grant of a project-record read only, with an authorize unit test; no write is granted
  - build, typecheck, lint and the full test suite pass

J6: The skill and the documentation. (a) skills/plan-program/SKILL.md: where it now says to ask "Run it?" when READY (around line 539), add the path for an agent holding a token, identified by `nightshift whoami` printing `kind scoped` (not by which environment variables are set: a machine client or a token file may also come from the environment): it ends a READY plan with `nightshift plan ready <program>`, reports the version number and the Studio address that command prints (if none is printed, says so), says the owner approves it with `nightshift run <program> --version <n>`, and never asks "Run it?" and never tries to ratify or run. Also state that `words` are only ever the human's own typed or transcribed messages in the planning session; an agent handed the human's wishes by another model leaves `words` out. (b) docs/architecture.md: the next free A- number (A-74 unless a higher one exists) in the decisions table, in the style of A-73: three principal kinds (user, execution, scoped), the stored token record is the authority on what a token reaches (read on every request, never cached), a token is never a person (it cannot ratify, run, answer a decision, or issue tokens; an approval of a plan a token wrote names its version, D-04), with the rejected alternatives (`nightshift login --token`; enforcing a person read it in the plane). (c) AGENTS.md: an as-built note: every new operation is decided in the scoped table (SCOPED_ACCESS_BY_ROLE in packages/core/src/rules/authorize.ts) as well as the execution tables. Do not edit docs/programs/ of any other program.
  depends on: nothing (starts at once)
  touches: skills/plan-program/SKILL.md, docs/architecture.md, AGENTS.md
  - SKILL.md tells an agent whose whoami says `kind scoped` to finish with `nightshift plan ready`, report version and Studio address, and never ask "Run it?"
  - SKILL.md says `words` are only the human's own typed or transcribed messages and an agent relaying another model leaves them out
  - docs/architecture.md has a new A- row for the third principal kind with the record-as-authority and token-is-never-a-person points
  - AGENTS.md has the scoped-table note
  - npm run lint and any doc/skill reference tests (e.g. test/src/cli/reference-audit.test.ts) pass. Revised after review: J4 now states one rule for --version (equal to the latest pre-write version -> as today, including run's config write; any other n -> no write, ratify n's hash and let the plane's not_latest_version answer; no flag on a scoped latest -> refuse locally). J1's stage is now `hostedStage`, derived only from an endpoint matching the hosted API rule, so a `nightshift local` profile or localhost endpoint yields no Studio address. J6's skill keys off whoami's `kind scoped`, not the env pair. Split and dependencies unchanged: J1, J2, J6 in parallel; J3 after J1; J4 after J1 and J2 (shared cli.ts); J5 suite after J3 and J4. Departure recorded: J4 adds `nightshift plan ready` because no CLI command marked a draft awaiting its owner.
  Weighed: the plan as authored
  Weighed: one job for the whole strand, rejected because it builds nothing in parallel and is reviewed as one
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** STRAND PLAN REVIEW: round 2 of 2 — revise (`dec_01M9FBQF7SA2PAWSMBPSBEWVHW`)
  Chose: The jobs cover the CLI, version approval, skill and documentation requirements, and their internal dependencies sensibly separate shared-file edits. However, J5 overlooks a write-dependent prerequisite of the MCP read tools, so its prescribed fixes cannot deliver acceptance criterion 5 as written.
- [MATERIAL] The MCP read tools requireAttached(state) in apps/mcp/src/orchestrator.ts, but the public run.attach path calls attachRun in apps/mcp/src/session.ts, which creates/starts an agent, can update the run and root node, and emits events before setting state.current. A scoped token cannot perform those writes under D-01. J5 only authorizes fixes for refused reads (grant project-record reads or change non-project reads), leaving this prerequisite unaddressed. Include a read-only way to select/read a run through the public MCP flow, and prove the three tools work from a fresh token-authenticated server without privileged attachment or granting writes. (J5). An independent examiner reviewed decision dec_01M9FBN34G3TJ9VCC8B2QXV04F against the strand's brief and acceptance.
  Weighed: build the plan as authored
  Weighed: revise the plan before building
  Reversible.
  Produced: nothing that landed.
- **Strand S-02:** Plan review round 2: the MCP read tools (program_status, program_get, run_activity) requireAttached(state), and run.attach goes through attachRun, which writes (agent, run, root node, events) — writes a scoped token may not make under D-01. (`dec_01M9FBQS1AJSQWNXD37X6Y55TC`)
  Chose: Add J7: a read-only way for the orchestrator-role MCP server under a scoped token to select a run/program (e.g. an observe-only attach, or the read tools taking ids directly), with no write, and a suite driving the three tools from a fresh token-authenticated server. J7 owns any authorize-table read grant; J5 (CLI suite) now also depends on J7 so the two never edit authorize.ts at the same time.. The reviewer is right; acceptance 5 cannot be met without it.
  Weighed: Grant the attach writes to the scoped role, rejected because D-01 allows a token to write only plan versions and mark a draft ready
  Weighed: Leave it in the CLI suite job J5, rejected because it is MCP product work, not a test, and it only needs J1; running it apart lets it go in parallel with J3/J4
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
| claude | claude-opus-5-5 | work | 5 | 14095028 | 90092 | 6.84 | 5: $6.84 | none | provider-reported; 5 of 5 attempts valued |
| codex | gpt-6-astra | examine | 10 | 4552119 | 15582 | unknown | none | none | unknown; 0 of 10 attempts valued |
| claude | claude-sonnet-5-5 | work | 17 | 18333839 | 215808 | 9.08 | 17: $9.08 | none | provider-reported; 17 of 17 attempts valued |
| claude | claude-opus-5-5 | root | 1 | 9157560 | 12415 | 3.27 | 1: $3.27 | none | provider-reported; 1 of 1 attempts valued |

## Where the time went

Elapsed not observed (as of 2026-12-10T07:27:17.954Z); elapsed is the run's window and phase figures below are interval unions. Peak concurrency 5.

- **summed work (overlapping; not elapsed):** 2h 29m, each closed work interval counted in full

- **By phase (union, counted once):** work 1h 09m, wait 1h 00m, queue 0.1s, integration 36m 24s, examination 10m 10s, setup 9.4s, startup 26.6s, verification 31m 18s
- **Wait by blocker kind:** strand 54m 06s, job 32m 43s, parent_slot 7m 44s
- **Unattributed:** not observed. **Ambiguous (open or incomplete, in no union):** 1h 32m
- **Endings:** integrated 3, merged 17, integration conflict 0, verification failed 0, failed 0, deferred 0, examination stopped 2, examination skipped 0, other 0

Observed chain (not a claim about a faster schedule): covers 1h 31m of not observed, coverage not observed, complete; 0 ambiguous step(s).

1. node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z integration 2026-12-10T07:20:04.000Z to 2026-12-10T07:27:13.789Z (7m 10s, via end)
1. node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z work 2026-12-10T07:18:49.365Z to 2026-12-10T07:20:03.607Z (1m 14s, via work)
1. node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z startup 2026-12-10T07:18:48.565Z to 2026-12-10T07:18:49.365Z (0.8s, via attempt)
1. node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z wait 2026-12-10T07:18:48.421Z to 2026-12-10T07:18:48.565Z (0.1s, via attempt)
1. node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z integration 2026-12-10T07:11:06.316Z to 2026-12-10T07:18:47.676Z (7m 41s, via retry)
1. node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z work 2026-12-10T06:49:21.613Z to 2026-12-10T07:11:05.889Z (21m 44s, via work)
1. node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z startup 2026-12-10T06:49:20.303Z to 2026-12-10T06:49:21.613Z (1.3s, via attempt)
1. node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z wait 2026-12-10T05:55:15.231Z to 2026-12-10T06:49:20.302Z (54m 05s, via attempt)
1. node_01M9F8A8KY4KEEQ919TPCYKG46 integration 2026-12-10T06:41:51.942Z to 2026-12-10T06:49:19.533Z (7m 28s, via dependency)
1. node_01M9F8A8KY4KEEQ919TPCYKG46 work 2026-12-10T05:55:14.933Z to 2026-12-10T06:41:51.534Z (46m 37s, via work)
1. node_01M9F8A8KY4KEEQ919TPCYKG46 startup 2026-12-10T05:55:13.586Z to 2026-12-10T05:55:14.932Z (1.3s, via attempt)
1. node_01M9F8A8KY4KEEQ919TPCYKG46 wait 2026-12-10T05:55:13.346Z to 2026-12-10T05:55:13.585Z (0.2s, via attempt)

## Delivery

17 work item(s) and 0 repair job(s) in 3 strand(s); 17 attempt(s), 10 helper call(s).

- **First-attempt success:** all jobs: 17/17 (100%), 0 unfinished; coverage complete
- **Excluding repair jobs:** jobs: 17/17 (100%), 0 unfinished
- **Outcomes:** landed 17; failed by none
- **Rework:** 0 attempt(s), each counted once
  - unknown cause: 0 attempt(s); input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed
- **First attempts:** input 18333839, output 215808 tokens (complete coverage: complete 17); estimated not observed, reported $9.08 (provider-reported)
- **All rework:** input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed

## Human verdict

A person's one-click verdict on whether the run worked. It is not a verification and says nothing about why.

- Verdict: **not rated**
- This program: 0 of 0 ended run(s) rated; 0 worked, 0 did not; positive share among rated n/a; 0 unrated.

## Review

- **Coverage:** 3 node(s) examined, 17 examined by strand, 0 landed unexamined, 0 skipped; 5 examination(s) (passed 2, findings_raised 3)
- **Dispositions:** 3 unique finding(s); latest unresolved 1, fixed 2; rulings none. fixed means the finding was not raised again; upheld means the arbiter agreed. Neither is independently established truth.
- **Overhead by role (apart from repairs):**
  - examiner: 5 call(s); input 2705208, output 7905 tokens (partial coverage: partial 5); estimated not observed, reported not observed; 5 unpriced
  - answerer: 0 call(s); input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed
  - arbiter: 0 call(s); input not observed, output not observed tokens (complete coverage); estimated not observed, reported not observed
  - plan review: 5 call(s); input 1846911, output 7677 tokens (partial coverage: partial 5); estimated not observed, reported not observed; 5 unpriced
- **Repairs caused by review:** 2 attempt(s); input 1275537, output 4535 tokens (partial coverage: partial 2); estimated not observed, reported $0.45 (provider-reported)
- **Linkage:** findings linked 2, unresolved 1; 0 helper call(s) unlinked; 0 repair(s) without findings

## Machine

- **Lifetime:** not observed (coverage unknown; 0 observed ending(s), 0 runner-only ending(s); last machine ending not observed, last runner ending not observed; 1 attempt(s) without an observed end; gaps between attempts 0.0s)
  - attempt 1 (dispatch): machine end unobserved, runner not ended
- **Instance:** $1.40 for 5700s (runner-metered 5700s), runner-metered seconds; machine end unobserved (lower bound) (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2; unknown)
- **Volume:** $0.03 for 5710.427s, open (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2)
- **Total:** $1.44 (Instance: 5700 s from runner-metered seconds; machine end unobserved (lower bound) at 0.88704 USD/h (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2); volume: 5710.427 s from request to asOf (not yet deleted) at 0.021917808219178082 USD/h (priceBasis COMPUTE_TIERS (AWS on-demand price feed, D-P10-26), as of 2026-09-25, region us-west-2).)
- **Recorded spend:** {"estimatedUsd":21.814987397260275,"ceilingSeconds":86400,"meteredUsd":1.439183196347032,"meteredSeconds":5700}; computed $1.44 against metered $1.44 over 5700s (computedUsd prices instance and volume together over spend.meteredSeconds, as meteredUsd does; the components above use each one's own observed lifetime.)
- **Occupancy:** coverage partial; busy 0.0s at least, idle not claimed (No attempt has an observed machine end (terminatedAt), so idle time is not claimed; busy time is observed busy time, at least.), provisioning 2m 13s, setup 6.959s; peak 0 concurrent occupant(s)
- **Per-node shares:** none. No attempt has an observed machine end (terminatedAt), so cost cannot be apportioned to nodes. Each observed-closed attempt costs its observed machine lifetime (terminatedAt - startedAt) at the instance rate, split by occupied time within that same window (concurrent occupants share each moment equally). The cost of attempts without an observed machine end (open, or machine end unobserved) is never apportioned and is listed per attempt, together with unoccupied time within closed attempts and the whole volume, as unapportioned.

## Request evidence

Per-request ledgers are stored as artifacts. Fetch one through the authorized download route:
operation `artifact.createDownloadUrl`, `POST .../artifacts/{artifactId}/download-url`.

| Attempt | Artifacts | Ids |
|---|---|---|
| node_01M9F8A8KY4KEEQ919TPCYKG46 work #1 | 36 | art_01M9F8D228XA2HXWHRC3HFMAX8, art_01M9F8F4PYMXY2X7S5NFEZX21P, art_01M9F8HMHQHKSR18VRKWHD7W84, art_01M9F8MCE9F6AZY4CPAWJP6FY8, art_01M9F8PA95XB9VRBK8YYGZWRD7, art_01M9F8RYXT3EQBE6ZGB4J8M9H5, art_01M9F8VBFAPA46985PTAJJQAAX, art_01M9F8XHDBKF8305M6KDD64DH2, art_01M9F903VCAQQZF75TVCX9863A, art_01M9F923WWPPQSP5PDQAR4YNA3, art_01M9F94VSCVVRDNDP282W33EZG, art_01M9F972J0CCPZ7GGQA2XWCKQC, art_01M9F99E8W092YSVNCBC2P4W4P, art_01M9F9C65DSCNAKG0VP2ES4G4P, art_01M9F9EY1YRJNSP407T6V6GXVX, art_01M9F9H6TGBG76SJMC3SYREVRP, art_01M9F9K3CJ9FS3HTS06WDVH2Q0, art_01M9F9NB4JEY2VJRCPZEWF8VQQ, art_01M9F9R3142V46BR924D0E3SJA, art_01M9F9T05WQ4Q1HX5RA06697A1, art_01M9F9WNGNW8HF3XZCV28WQZ3S, art_01M9F9Z48R6P4X9729GM18NYXK, art_01M9FA1807CFBV0EQQGTW9J1PD, art_01M9FA3ZWQ1D3NEESBWH067QDQ, art_01M9FA62ZE02QJVF31HMYDBXJG, art_01M9FA8JC8KY3FQ1ZBSGKN0K7C, art_01M9FABA8Q5D6DE2EXSCYX1HR5, art_01M9FAE258V7Y5J5S8YPMR1K7P, art_01M9FAGJ079AYPTCP8MFBJNP2D, art_01M9FAJGGMN58VG12KXSV1XR19, art_01M9FAMF7YT0X8JE336QZG7KNX, art_01M9FAQ74CECFF5Y36XRPCTP1E, art_01M9FASE823B6AEEQFB2TZXMB2, art_01M9FAVSKYYBSV35CXJHDNBC1N, art_01M9FAYHGE6HTKQKWERN9DV9XW, art_01M9FAZNM2R3VM4F9YBX0WW1HK |
| node_01M9F8A8KY4KEEQ919TPCYKG46 examine #1 | 2 | art_01M9F8HH524NFXMYJPWTHCGZ40, art_01M9F8HHG171QJSRCS4ZBCAF0Y |
| node_01M9F8A8KY4KEEQ919TPCYKG46 examine #1 | 2 | art_01M9F8N95K7XT7QEX2RPECQBJQ, art_01M9F8N9MGC5F3ANGS2RYT5YNX |
| node_01M9F8A8KY4KEEQ919TPCYKG46 examine #1 | 2 | art_01M9FBD8S0V5NKAQ1NQP4PHFEQ, art_01M9FBD9622BSVB0H25KKCBGBC |
| node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z work #1 | 18 | art_01M9FBFGB921RQAMFKNST3Q5ZZ, art_01M9FBHTK2MDTZDW1702CNTQXR, art_01M9FBKSVVFHMYERXGRSCMAAYD, art_01M9FBPHRB671SW2W5E9677AKZ, art_01M9FBRFH8CRJ520YXYMVN14DV, art_01M9FBV47WTR03G05KDWJP50WY, art_01M9FBX3ZZVCYB3MTZAKWGYN15, art_01M9FBZPQS5629FH9M3RA8F75T, art_01M9FC2186Y2RATFJJFEWK12TP, art_01M9FC496WV2JR3EZH4X40457F, art_01M9FC6JSVB3FHZHA3CBNXETPF, art_01M9FC8VPC6MPA8DMTT47SAF5W, art_01M9FCBKJY3AJP40MCE30JQXB4, art_01M9FCDGGT6CHJZ86MF1F9VHEF, art_01M9FCG62G9FARF8TP39MRY1P8, art_01M9FCJNJYSBZ1KVBGF71E64F1, art_01M9FCMN2SK1K8EG6X19TJ3QEK, art_01M9FCN6W2B633AFP9WD5BNT47 |
| node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z examine #1 | 1 | art_01M9FBKKTZXCSHJRKQQT4BP2YZ |
| node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z examine #1 | 2 | art_01M9FBQEHMW804XMXNBKP45HDF, art_01M9FBQF07G5YM671TN62V9KR9 |
| node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z examine #1 | 2 | art_01M9FD38FV90G7HFGNCB4YX1AJ, art_01M9FD38X6QPFDNX8KRH5MN14D |
| node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z work #2 | 2 | art_01M9FD59S7PW22JN8P944TETC0, art_01M9FD5KYMK06CGYMSH97B67CE |
| node_01M9F8AAF8BR12ZF9JPAQ5JZ3Z examine #1 | 1 | art_01M9FDJNZ4V8VYSZN1X1S99EK4 |
| node_01M9F8AASW0E1F12H1T6AS6VTA work #1 | 4 | art_01M9FBG5TATRA2DS21JQGYY7V8, art_01M9FBJ1JCF7N5DDR8V55Q3KYS, art_01M9FBM9VENF3GESX8RE40DX01, art_01M9FBMSX6MGAKBTZ4PCXTR160 |
| node_01M9F8AASW0E1F12H1T6AS6VTA examine #1 | 1 | art_01M9FBFWVNTTK1VG7A0D50BQZM |
| node_01M9F8AASW0E1F12H1T6AS6VTA examine #1 | 1 | art_01M9FC1VJSDS13B5A0B491F6S4 |
| node_01M9F8AASW0E1F12H1T6AS6VTA work #2 | 2 | art_01M9FC3ZDN1Q6V5F771NTPJ8YA, art_01M9FC4DCB3Q0SFWSRJYG6GPBC |
| node_01M9F8AASW0E1F12H1T6AS6VTA examine #1 | 1 | art_01M9FCGYGDS0PZFTENCQTYEPW2 |
| node_01M9F8NMC3MZTGEDEJD92DSXB5 work #1 | 2 | art_01M9F8QKJ3577N10T0GQVXAJC2, art_01M9F8QRVSA0C82G7Y0CT52X86 |
| node_01M9F8P33DZSA78C7TPSR6ZAF4 work #1 | 4 | art_01M9F8SQX6ZQM434RDZG96YQVK, art_01M9F8WDNVAPFPQY85WHQXB4CN, art_01M9F962H7E67DRNJWKVP6TSGP, art_01M9F9H429V6207JFG4FCH7CBD |
| node_01M9F8P8WV6DCF6Z2SSNEMC6SZ work #1 | 3 | art_01M9F8SS2YS747XG1CW9FBC9F5, art_01M9F8VPMEKTPAQ1Y7PZCS7VYB, art_01M9F8WJTK11WTGNJC2C2XX0E5 |
| node_01M9F8PP5PH3AMD2PRDAMTTXZK work #1 | 7 | art_01M9F9K2V3BKE1TF8VHFTR2BY3, art_01M9F9MZCZGQXG08S3N7PN087B, art_01M9F9PV06BXXR6NNPQZ8FXRY2, art_01M9F9S85P61MR4JC5XVTBES4C, art_01M9F9V8CY7C6S9ECC9YMV47CF, art_01M9FA5RN7S0WSFBSM12791SB4, art_01M9FA5YF56K8Q47EFTW0J1KGD |
| node_01M9F8PY4912BZ98GYRJTFX3VR work #1 | 5 | art_01M9FA86X98HQ4RXYYAJJYGQSX, art_01M9FAA2FW24J6GM3QWHDS3YCS, art_01M9FACDG0DJ4WBRTK0PQX98H8, art_01M9FAKQVYBQ2YWPQ2ZQZ9N8YR, art_01M9FAYPC8CXDDBQWTE4MN6GKR |
| node_01M9F8Q2BN3C59EYB40W64AB55 work #1 | 2 | art_01M9FA8SFECMKXCPEZ6RNY69W7, art_01M9FAJDP4WAZHFV8TTGP5SPEE |
| node_01M9FBG738W5V79VHXPQ6PV8YW work #1 | 3 | art_01M9FBJ3GKBKG0VQKD3N516D3H, art_01M9FBM2Y2EW04QWT73H7JVRM0, art_01M9FBM5CP89Z8SWT16ZC4ZEM6 |
| node_01M9FBGAHEF19XYP5E5N5P6GG1 work #1 | 1 | art_01M9FBHYDMDH0HQY8325VZVQKJ |
| node_01M9FBR26HD4XJC58KK179KQ53 work #1 | 3 | art_01M9FBT0MY1NDGS17G0JN0HCRV, art_01M9FBW04D0AH9XPRYSG44NYPQ, art_01M9FBW5G13A5AS568PBNVZXXQ |
| node_01M9FBR83DBK7HKSW0ESR511SR work #1 | 3 | art_01M9FBTA14MSAJER9FB2NBRX08, art_01M9FBWT3V3GAXR93P9HGZEFCP, art_01M9FBWZNCMBBS1KNEVCNS2CF0 |
| node_01M9FBREGCPCYAH9WABN01Z44A work #1 | 1 | art_01M9FBX0SXKZPRZXYYTG97EYRQ |
| node_01M9FBRPY8G3Y788G6RSGYPM0H work #1 | 2 | art_01M9FBZ2D9PWGXX4DWFFD7N5V1, art_01M9FBZMMC1HDTTNA3AVDZC7MQ |
| node_01M9FBRZR9B4NB0SR8W1MC8B3Y work #1 | 3 | art_01M9FBYYQ110ZG1YAJAE6P7TSN, art_01M9FC0X7HQ2DZA2SD081T65Q3, art_01M9FC1WD43GXBBAXD3A7ZDX29 |
| node_01M9FBS88MHD0CC60PPY8E0N5K work #1 | 3 | art_01M9FC1JGMDDABJJG9BG1PKQ55, art_01M9FC3WR5ZRC44R2S4DWKM6V7, art_01M9FC4Q68K8KX9X2SMH8N0R76 |
| node_01M9FBSHD16W17TD34CJAMG5MR work #1 | 5 | art_01M9FC6XZAD9V6NTEM44BC7M7T, art_01M9FC8SHVB3F6M1MCBJNWGSNN, art_01M9FCB8DHRX8EW6X6EYHKFP40, art_01M9FCMBR0GZRCXH34352AJEQT, art_01M9FCMH347XNF68Q9H0M556HW |
| node_01M9FC2871XEQDMJP7D996B8RN work #1 | 1 | art_01M9FC3TXQ0V5ECMXRTHK8S2D3 |
| node_01M9FD3Q3RPDJ87TQD6BD0ACRC work #1 | 1 | art_01M9FD5656AF6X6XRK0YGM17F2 |
| node_01M9F84FAWQT6JZKWDMQWXHG5J root #1 | 70 | art_01M9F8BES9JKYCNF46XA1J1037, art_01M9F8DYC0J8RYB7T3EMXQ678H, art_01M9F8G18SCYP6YJCYGF1XQJ34, art_01M9F8JS5B2JVH0YGAESHM938D, art_01M9F8MW91VFEFP2ZA43YT2P54, art_01M9F8QBMZ6KM8GAZMC2MSJVFT, art_01M9F8T1FJ7HEGHJPHME73YZ01, art_01M9F8VY4QTMR55R3RTQK0GN61, art_01M9F8YP10QQ96NTCPNJT5H8XF, art_01M9F90ZBVDZAK9Z4KRXBN0C3C, art_01M9F938GMAXV8W8BES50W6TMR, art_01M9F960D40DFNNN3DY581A63E, art_01M9F97V9D2QMTP7RMP83AYYXH, art_01M9F9AJWPCPM0QA7F4F3X2WWX, art_01M9F9D1ENGSVT8ZQ59XDZ39N0, art_01M9F9F5C98QAVN6Y947XT2YH4, art_01M9F9HX8V7XKF1R5AY2VZQZB3, art_01M9F9KZB0R7VH07S0KZ165GKW, art_01M9F9PFRCC9025VJYR7QYH3W2, art_01M9F9S2JW7HZ4B8SV1WZ3SNTT, art_01M9F9V28318SRADS0K9P4FYAM, art_01M9F9XT4GJSEFJ0PDYWMNKTPW, art_01M9F9ZZFQ0YQCE527V1EM4B9D, art_01M9FA2CM41P0DQ2W339B5V03V, art_01M9FA53P72VK9STB0NBYS97XT, art_01M9FA6Z3SM7G15WADAVEGZW88, art_01M9FA9Q09H0PX9VVHR2CMFE90, art_01M9FAC0K9TTJ21DZA0P78RTXV, art_01M9FAE9FYM534BM12H5QHHW0K, art_01M9FAH1CFMJ7DCFQQ30QA8WGK, art_01M9FAJXFK0MJ5PZ25ZSV2XGJ7, art_01M9FANKW1DY5ANRYNC76PE3BG, art_01M9FAR3N8GHR9H044ZAB4XQ0K, art_01M9FAT6BM1ADJGBFZDV2JBR2P, art_01M9FAWY856KCFJ6FQA6H43H4B, art_01M9FAZ0J1SZB148B53N8R1DK2, art_01M9FB1GQQ3D7DCV378KGQY607, art_01M9FB46QMJYAZAEB0XA9M1N50, art_01M9FB637CK4RVHZM88T6YGHFB, art_01M9FB8V3YS0F9MK3GMCD1BX27, art_01M9FBB3MCXHJ4CC73PNQ6NYH0, art_01M9FBDDKXS14E3HWXKFQVCFGN, art_01M9FBG5G5Y4TG27RW0G6YT30R, art_01M9FBJP2980N2RP9RKM3TV2EF, art_01M9FBMQZR0YRNKDXVB8R19BXG, art_01M9FBQFWAZG5A7WT42SMZJ19F, art_01M9FBSMXD7HFYTKJ86SDBWV1P, art_01M9FBW2BV8VV4RQ12RKFJ8YA3, art_01M9FBYT8AXM1DMV0H26QZKM41, art_01M9FC1J4W5MZJHAH9TFD8KJN0, art_01M9FC446740QMW2NVFTBZE447, art_01M9FC64MECVX0FDB739FWKFBP, art_01M9FC8WH1N8FQKR0RKSPW43BA, art_01M9FCB22AVYWAJ3GCGQM2YENR, art_01M9FCDF0N1Z5GDCENSDBGWJ6T, art_01M9FCG6X7KZGKBEMPFZCNPFKF, art_01M9FCJTAFPGT3CHDQGAMRFYZD, art_01M9FCMSCRBZMHABKXJ6HPZ80D, art_01M9FCQH9A08QQBP6F1GQRX1N8, art_01M9FCSQ76N55DHEX2K6BMSDC7, art_01M9FCW3RWWBHG56NH907HHJE8, art_01M9FCYVND99P4JT3ECDQTBJED, art_01M9FD1KHY8T3NTQ8Z5HKE1PJA, art_01M9FD44HGF2QYB9ZPJPN8YEHS, art_01M9FD661GH6JWVC430R8SAJDQ, art_01M9FD8XY34HJTB1AGTXE1EGZZ, art_01M9FDB1E44R1ZJFN14XMMWTSR, art_01M9FDDGDQK8VGWG0QW22VRZXT, art_01M9FDG6M9CPQCWYFGSZMHMJS3, art_01M9FDJ2XA12WPVYB12NRPXC00 |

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
