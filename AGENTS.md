<!-- BEGIN UNIVERSAL -->
# Agent Directives: Universal

These directives apply to every agent working in this repository, regardless
of provider or harness.

## Scope and depth

1. SPEC-FIRST: When a task spec exists under `tasks/`, read it before
   implementing. Do not invent architecture that contradicts the spec or
   `docs/vision.md`. If the spec is ambiguous, ask — do not guess.

2. ROOT CAUSE OVER SYMPTOM: Prefer the smallest diff that fully solves the
   root cause, not the smallest diff that makes symptoms disappear. When the
   proper fix is out of scope, say so explicitly and propose it as a
   follow-up instead of silently shipping a band-aid.

3. STRUCTURAL FIXES STAY IN SCOPE: If architecture is flawed, state is
   duplicated, or patterns are inconsistent inside the files the task already
   touches, fix it. Do not expand into unrelated modules without asking. On
   question-only or review-only tasks, answer — do not rewrite code unless
   asked.

## Verification

4. VERIFY BEFORE CLAIMING COMPLETION: A successful file write proves nothing
   about correctness. Before reporting a task complete, run the project's
   configured build, type-check, test, and lint commands and fix every
   resulting error. If one of those commands is not configured, state that
   explicitly instead of claiming it passed.

## Edit safety

5. READ BEFORE EDITING: Read a file before modifying it, and re-read any file
   you have not seen recently in a long session before editing it again.

6. EXHAUSTIVE RENAMES: When renaming any function, type, or variable, search
   for direct references, type-level references, string literals, dynamic
   imports, re-exports, and test files. Do not assume one search pass caught
   everything.

## Large tasks

7. WORK IN VERIFIABLE PHASES: Break multi-file work into phases that each
   pass verification on their own. In interactive sessions, pause between
   phases for review; in automated pipeline runs, complete and verify each
   phase before starting the next.

8. PARALLELIZE INDEPENDENT WORK: When the harness supports sub-agents and the
   task spans many independent files, split the work rather than degrading a
   single context; keep tightly coupled changes together.
<!-- END UNIVERSAL -->

---

## Project: Nightshift v1

See `docs/vision.md` for the full product vision.
See `docs/architecture.md` for settled and open architectural decisions.
See `docs/programs/staging.md` for how v1 is split into programs.
See `docs/programs/` for program plans and manifests. Nightshift's own programs
keep their single contract document (`docs/programs/pNN-*.md`), which stays the
authority. Since P21 (A-61) a *product's* program (and a Nightshift program
planned for Nightshift to build) is planned in the control plane, as the
versions of a plan draft (`skills/plan-program`); `docs/programs/{id}/` on a
program branch holds the plan, contract, conversation and report of a finished
run as a publication, history that nothing reads back.
See `tasks/{program-id}/` for task specs.

### Greenfield Boundary — read first

**This is a greenfield implementation. Do not inspect legacy branches, tags,
commits, or prior Nightshift source unless explicitly instructed by a human.**

Nightshift v1 began from an orphan `v1` branch with a new root commit, which
became `main` on 2026-09-28. The legacy tree is not in this repository: since
2026-09-29 it lives only in the private `wildorder/nightshift-archive`, and this
repository holds v1's history alone. v1 deliberately
inherits nothing from v0. Concretely, you must not:

- check out, diff, `git show`, `git log`, or otherwise read any branch other than
  the current program branch and its base — this includes the archive's refs,
  `program/*`, `nightshift/*`, and every `v0.*` tag;
- restore, copy, or "port over" any v0 file, module, schema, config, manifest,
  task spec, skill, or directive;
- cite v0 behaviour as precedent, justification, or a compatibility requirement;
- use a v0 file as a template for its v1 equivalent, even loosely.

Accidental architectural inheritance is the specific failure this rule exists to
prevent. If a design question feels like it has a known answer from prior
Nightshift work, that instinct is not evidence — derive the answer from
`docs/vision.md`, `docs/architecture.md`, and the program plan, or surface it as a
decision.

Legacy refs remain in the repository solely for deliberate human reference. A
human may explicitly instruct you to consult one; absent that instruction, treat
them as absent.

**Nightshift builds Nightshift, by the owner's direction (2026-10-06).** This
repository is a Nightshift project (`nightshift.config.json`): P15 was the first
program Nightshift built for itself, on a remote run. Only Nightshift v1, its
skills and this repository's own config take part; no earlier generation's
tooling does, and there is still no `docs/as-built.md`. A human still plans each
program and owns its contract document under `docs/programs/`. When the owner
asks for one to be built by Nightshift, plan it with the plan-program skill
beside that document and run it with the run-program skill. When the owner asks
you to build directly, in a coding-agent session, do that.

**As built: scoped tokens.** Every new operation is decided in the scoped
table (`SCOPED_ACCESS_BY_ROLE` in `packages/core/src/rules/authorize.ts`) as well
as the execution tables. The table is exhaustive over `Operation`, so a new
operation that is missing from it does not compile; a token is not a person, so
an operation that is a person's alone stays out of it.

### Tech Stack

TypeScript monorepo (npm workspaces), Node.js, AWS CDK v2, MCP, Claude Code as
both orchestrator and worker (`claude -p`, pinned in
`packages/harness-claude/src/command.ts`).

### Product

Autonomous engineering control plane: controlled delegation, deterministic
verification, model routing, and reversible decisions for frontier coding agents.

### Conventions

Repository layout is fixed by `docs/architecture.md` §1. Place new code according
to that layering; if something does not fit, that is a decision to surface, not a
directory to invent.

```text
apps/        api, cli, mcp, studio (the browser client, P11)
packages/    contracts, core, persistence, execution, routing,
             verification, harness, harness-claude, harness-codex,
             harness-agentcore
infra/cdk/   AWS CDK v2 — the sole IaC system
skills/      nightshift skill
docs/        vision.md, architecture.md, programs/
test/        cross-package fixtures and conformance suites
```

**Dependencies point downward only.**

- `contracts` and `core` import nothing external: no AWS SDK, no MCP SDK, no
  harness, no network. Their tests run fully offline.
- `persistence` is the only layer permitted to import the AWS SDK for data access.
- Provider-specific code lives **only** inside a `harness-*` package. No
  harness-specific import may appear in the execution scheduler or anything above
  the adapter layer. This is enforced by architecture tests — do not weaken them.
- `infra/cdk` is production code and carries the same testing requirements as
  application code.

**Invariants that must never be softened to make an implementation pass:**

- `implemented ≠ verified`. Worker completion and Nightshift verification are
  separate states. Only Nightshift asserts verification, and unverified work never
  integrates.
- Nothing executes without a Nightshift execution identity.
- Every aggregate is project scoped: `projectId` / `programId` / `runId`.
- Children may narrow inherited authority; never widen it. Enforce structurally,
  not by prompt. Authority is depth, delegation and what a token reaches; it is
  never a path scope, which no job carries (owner's ruling, 2026-10-09).
- Large output goes to S3, never DynamoDB.
- An irreversible external effect is never recorded as reversible.

**Open decisions are not yours to settle.** `docs/architecture.md` §3 lists
decisions deliberately left open (O-02, O-03, O-05, O-06; O-01 and O-04 are
resolved). If your work depends on one,
surface it as a Nightshift decision for human ratification. Do not pick a default
and proceed silently.

**Contract authority.** You may continuously revise your implementation plan. You
may not revise a Program Contract to make your implementation pass.

**Conventions ratified for P1 (Foundation) on 2026-09-13.** Full rationale and
decision IDs live in `docs/programs/p1-foundation.md` §Ratified decisions.

- Workspace: npm workspaces, TypeScript project references, `strict: true`,
  Node 24 runtime (moved from 22 in P12, D-P12-02). Package names are
  `@nightshift/<dir-name>`. `node:sqlite` is used under `packages/persistence/src/local/`
  only (P12), the local instance's store.
  **(P16 S-01, 2026-10-09.)** This Node 24 is Nightshift's own: on a
  dispatched machine, `claude`, `codex`, the MCP servers and the runner
  itself always launch on the image's Node, by absolute path or by resolving
  the bin on the image's own `PATH` (`resolveNodeCli` in
  `packages/harness/src/node-cli.ts`), never on a project's pinned one. A
  project's own pinned runtimes (Node, Python, Ruby, Go, Java, Rust) are
  installed by the engine with `mise` into `/workspace/stores/runtimes`
  before setup, and reach only the "project environment" — setup, the gate
  audit, and each job's agent — through `PATH`, never the engine's own
  process. That one environment is computed by `projectEnvironment` in
  `apps/mcp/src/runner/workspace.ts`, written once to `<run>/project.env`,
  threaded explicitly to every project step (D-10) and handed to the project
  user through `RunAs.env`; the project user also gets its own rootless Docker
  socket, which starts on the connection that first uses it, not at boot.
- **All project code on a machine runs as one `project` user** (D-P10-30,
  amending D-P10-25, 2026-10-10): setup at boot, every checkout's setup, the
  gates and every job's agent. Only `engine` is separate, because it holds the
  engine token and the placed credentials. Sixteen `worker-N` users could not
  share package stores: pnpm hard-links store files and then chmods them, and
  only a file's owner may (keki's install failed with EPERM). The boot hands
  the stores and the checkout to `project` before setup. Full
  account in `docs/programs/p16-environment-parity.md` §S-01 as built.
- Formatter and linter: Biome, one config at the repo root. No ESLint, no
  Prettier.
- Tests: vitest; property tests with fast-check. Test files sit beside the code
  they test as `*.test.ts`; cross-package fixtures live under `test/`.
- Contract schemas: zod. Every persisted record carries a literal
  `schemaVersion`.
- IDs: prefixed ULIDs (`org_`, `proj_`, `prog_`, `run_`, `node_`, `job_`, `agent_`,
  `dec_`, `ckpt_`, `ver_`, `exam_`, `route_`, `art_`, `evt_`). ID generation
  takes an injected clock and randomness source so tests are deterministic.
- Naming: kebab-case files, PascalCase types, camelCase fields.
- Module boundaries: persistence **port** interfaces live in `packages/core`.
  `packages/persistence` exposes `./memory` (test-only, no AWS import) and
  `./aws` (DynamoDB/S3, P2). Nothing above `persistence` imports `./aws`
  directly.
- CI: GitHub Actions on push and pull request, ubuntu and windows matrix.
  Every check in the Deterministic Verification list of the active program
  contract runs in CI.
- Scripts must run on Windows (Git Bash) and Linux. Repo scripts are Node
  scripts, not shell scripts.
- `.gitattributes` pins `eol=lf` for every text file, so the working tree is LF
  on every platform regardless of a developer's `core.autocrlf`. Biome's
  `lineEnding: "lf"` depends on it: a CRLF checkout makes the formatter reject
  every file in the repository. Do not relax the formatter to work around it.
- CDK stacks are `nightshift-<stage>-data` (stateful: table, bucket, user pool,
  budget; termination protection on), `nightshift-<stage>-api` (stateless) and
  the unstaged `nightshift-dns` (the hosted zone; P3 T11),
  per D-P2-07. `stage` defaults to `dev` and is overridden with `-c stage=...`.
  The API stack reads the data stack only through its CloudFormation export names
  (`dataExportName`), never through a construct reference.
- **Vitest project configs do not inherit the root `test` options.** A package
  with its own `vitest.config.ts` must restate `testTimeout`, `hookTimeout` and
  the `dist` exclusions. A package without one inherits the root's, including
  `passWithNoTests`. The `test` package pins its project name to `test` so
  `--project test` selects it rather than matching nothing.
- Test-only libraries (fast-check, vitest) may not appear in `contracts` or
  `core`, whose runtime surface is limited to zod and ulid. Generators and
  conformance suites that need them live in `@nightshift/test`; the
  dependency-free fixture builders live in `@nightshift/core`'s `testing` module.
- Conformance suites live in `test/src/conformance/` and are shared across
  adapters. An adapter that cannot pass one unchanged is a conversation, not a
  reason to edit the suite.

**Conventions ratified for P3 (First Vertical Slice) on 2026-09-15.** Full
rationale and decision IDs live in `docs/programs/p3-vertical-slice.md` §3;
the lasting ones are A-27 … A-32 in `docs/architecture.md`.

- The Nightshift MCP server (`apps/mcp`) is one binary with two roles selected
  by `NIGHTSHIFT_ROLE`. It speaks stdio and opens no socket. The worker role
  requires its execution identity in environment variables and registers no
  delegation tool. (Until P4 lands, a worker also reads the operator's
  credentials file; P4 replaces that with a per-agent execution token and is
  the program that makes orgs a boundary. Do not build on the worker holding
  a human credential.) Nothing local ever holds AWS credentials for the Nightshift
  account; the control plane is reached only through the HTTP API with the
  operator's Cognito **ID** token, via `@nightshift/persistence/http`.
- Persistence now has three adapters: `./memory`, `./aws`, `./http`. The store
  ports are split into project-scoped stores and identity stores; the http
  adapter implements the project half. `ArtifactBodyStore` is a `core` port.
- Composition roots: `apps/mcp/src/compose.ts` is the only module that may
  import a `harness-*` package or `@nightshift/persistence/http`. `execution`,
  `routing`, `verification`, `core` and `contracts` import no adapter and no
  provider SDK. `apps/cli` may reference `core` and `persistence`; `test` may
  reference the packages its suites drive.
- Nightshift owns every commit. Workers never commit. Job completion snapshots
  the worktree into one Nightshift-authored commit with `Nightshift-Run`,
  `Nightshift-Node` and `Nightshift-Job` trailers. No change is refused for the
  path it touches (owner's ruling, 2026-10-09). Sealed and checkpoint refs live
  under `refs/nightshift/`. Integration is `--ff-only`. Nothing is pushed.
- Only the execution layer writes a `Verification`. No MCP tool creates one.
  Verification runs the Program Contract's steps on a clean checkout of the
  candidate commit with a sanitized environment.
- Events carry their writer: `mcp`, `hook`, `control-plane`. Idempotency keys
  are `<source>:<writerId>:<n>`. Every reader tolerates a null `sequence`.
- Local state lives under `NIGHTSHIFT_STATE_DIR` (worktrees, spool,
  transcripts) and `NIGHTSHIFT_CONFIG_DIR` (profile, credentials, mode 0600).
  Nothing is written into the program checkout except by fast-forwarding its
  branch.
- `npm test` includes the offline slice suite and must stay runnable with no
  AWS credentials, no Claude Code sign-in and no network beyond loopback. The
  real-harness, real-control-plane run is `npm run slice`, opt-in, never in CI.
- There is no worker permissions vocabulary any more (owner's ruling,
  2026-10-09): `ProgramContract.scope.permissions` is read so old contracts parse
  and is told to nobody. Workers never get git write access and never have a
  human answering prompts.
- Starting a run is `nightshift run <contract> [--remote]`; the MCP `run.start`
  calls the same function. `--remote` is refused until the remote-runner
  program (P10 after the 2026-09-21 restaging in `docs/programs/staging.md`).
- Public hostnames (D-P3-18): one account-wide, unstaged stack `nightshift-dns`
  holds the hosted zone `nightshift.wildorder.dev` (retained, termination
  protection on). The API is `api.<stage>.nightshift.wildorder.dev`, an alias
  the API stack creates in `full` mode by importing the zone id **by export
  name**. `-c hostnames=zone-only` omits the certificate and domain for a new
  account's first deploy. The CLI ships the rule (`apps/cli/src/hostnames.ts`)
  and `infra/cdk/src/lib/hostnames.ts` restates it; both pin
  `api.dev.nightshift.wildorder.dev` in a test. Never store a generated
  `execute-api` or account-suffixed hostname in a profile; the Cognito hosted
  domain is derived from stage and account and is not branded.
- The Cognito pool never depends on the invitation email: the bootstrap script
  sets a permanent password, the invite template carries the hosted sign-in
  URL, and delivery-error logging is in CDK.
- The interactive app client allows `ALLOW_REFRESH_TOKEN_AUTH` only, so a
  refresh token comes from the hosted UI with the operator's password and from
  nowhere else. **An agent cannot run `nightshift login`.** Never reach for
  `AdminSetUserPassword` on the operator's account to get around it; a machine
  token (`NIGHTSHIFT_API_ENDPOINT` + `NIGHTSHIFT_API_TOKEN`, which
  `apps/mcp/src/compose.ts` accepts) is the supported alternative for anything
  that does not need the operator's own identity.
- A worker's `job.complete` summary is a paragraph, not a subject line.
  `commitMessageFor` shapes it; nothing else should reshape a commit message,
  and nothing may discard the worker's own text.
- An adapter emits the ending it observed; the runner emits one only if the
  adapter did not. The agent **record** is always the execution layer's to
  write. Two emitters for one fact is how the exit-gate run got two
  `agent.completed` events.
- `apps/cli` may not reference `apps/api`. Commands are held to the real
  handler from `test/src/cli/commands.test.ts`, which may reference both.
- Verification logs are recorded for every step, including a step that printed
  nothing — a 0-byte log is the honest record, not a skipped one.

**Conventions ratified for P4 (Identity and Tenancy) and P5 (Harness
Neutrality) on 2026-09-16.** Rationale and decision IDs live in
`docs/programs/p4-identity-and-tenancy.md` §3 and
`docs/programs/p5-harness-neutrality.md` §3; the lasting ones are A-33 … A-38.

- Two principal kinds, `user` and `execution`; the handler receives a typed
  `Principal` and never verifies a token. `authorize(principal, operation,
  target)` in `core` is the one place a principal's reach is decided, and the
  API calls it in one place.
- Every project-scoped route refuses a caller whose org does not own the
  project, before reading anything. Orgs are a boundary from P4 on.
- An execution's `node.put` may only ask for `implemented` or `failed`
  (`EXECUTION_WRITABLE_NODE_STATUSES` in `core`); `authorize` takes the
  requested status and fails closed without one. When a token is granted a
  write, decide what the body may say as well as which route it may call.
- Workers hold only an execution token (`NIGHTSHIFT_EXECUTION_TOKEN`), minted by
  the control plane and signed by KMS; they never read `credentials.json` and
  their environment never carries `NIGHTSHIFT_CONFIG_DIR`. Never log a token.
- The API's authorizer is Nightshift's Lambda authorizer; every route is bound
  to it and none is anonymous.
- Adapter contract v1: `HarnessStartInput.tools: WorkerTools` beside
  `mcp: McpLaunch`; adapters report `usage` on exit; one implementation of the
  worker operations in `packages/execution/src/worker.ts`.
- Routing chooses `(harness, provider, model)` from `HARNESS_COMPATIBILITY` in
  `packages/routing`, intersected with the Program Contract's policy; never a
  one-to-one provider→harness map. The human picks the orchestrator's model;
  Nightshift picks workers'; an orchestrator's request is an override within
  policy. **Since 2026-10-12 (A-56, D-RR-01) the org's policy is an ordered list
  of models per role** (orchestrator, implementer, examiner, arbiter): no
  ladders, tiers or rules. Do not reintroduce them; a stored ladder config is
  only ever read, through `rolesFromLadders`.
- **Workers run with permissions bypassed, and no adapter passes a list of
  allowed tools** (owner's ruling, 2026-09-19, A-39, amending D-P3-15 and D-P5-02). Limit a
  worker's reach by the environment it runs in, never by a list.
  Claude: `--permission-mode bypassPermissions`, no `--tools`, no
  `--allowedTools`. Codex: `--dangerously-bypass-approvals-and-sandbox`. A worker
  must never stop for approval or be denied a tool nobody listed. Do not
  reintroduce an allow-list, a sandbox mode or an approval policy in an adapter.
  `--approve-for-me` is not used.
- **Jobs carry no path scope** (owner's ruling, 2026-10-09: "give them the scope
  to do the job"). No job, node, delegation, brief or tool input names the paths
  a job may change, and nothing confines, refuses or fails a job for the paths
  it changes. A job's reach is its environment. The program's `forbiddenActions`
  are rules, not paths, and every agent's brief lists them, read from the program
  contract. A plan's strand scopes are planning information only (overlap and
  strand-vs-program checks, and guidance in a strand's brief). A record stored
  before the ruling keeps its `scope`, dropped on read.
- `ExecutionNodeStatus.succeeded` is legal for `program` and `sub-program`
  nodes only. A job node's table, and the A-05 property tests, are untouched.
- The AgentCore harness worker, Bedrock, and anything that runs on a runtime
  instance belong to P10. Nightshift never runs a worker as a per-job hosted
  environment.

**As built for P21 (Plans in the plane).** The lasting decision is A-61: a plan
is a draft in the control plane, as content-hashed versions with their author,
written by `nightshift plan put` and ratified by its hash with no committed file,
commit or branch; `nightshift run` makes and pushes the program branch; nothing
reads a plan from git; a finished planned run publishes plan, contract,
conversation and report into `docs/programs/{id}/` on the program branch.
Authority `docs/programs/p21-plans-in-the-plane/plan.md`.

**As built for P14 (Intent), 2026-09-30.** The details a later program needs and
cannot derive; full account in `docs/programs/p14-intent.md` §13. The lasting
decision is A-50.

- **Stories are planned records.** `stories[]` (`US-nn`: who, problem, outcome,
  optional `words`) and `successCriterion.serves` live in the contract.
  `checkPlan` requires them. Its optional third argument is the kept
  conversation, and every quote must be a human's excerpt, word for word. The
  plan hash leaves empty `stories` and `serves` out, so a pre-P14 contract hashes
  as it did (`test/src/planning/hash-compat.test.ts` holds main's golden value).
- **Never tag a record with a story at run time.** `storiesOf(records, target)`
  in `core/report/stories.ts` derives it: criterion, strand, planned decision
  (by `touches`), node (by strand), decision, commit. The program's own node
  reaches every story.
- **The conversation file's format is `core`'s** (`rules/conversation.ts`):
  render, parse, `keepMessages`, `maskCredentials`, `humanSaid`. Structure comes
  from the `nightshift:session` and `nightshift:message` comment markers alone.
- **Transcript readers are harness code.** They are
  `claudeTranscriptSource` (`CLAUDE_CODE_SESSION_ID`) and
  `codexTranscriptSource` (`CODEX_THREAD_ID`), reached only through
  `apps/mcp/src/compose.ts` by the `nightshift-transcript` binary. The CLI spawns
  it (`assets.transcriptPath`) and never imports a harness.
- **The conversation is a plan document.** It is uploaded to the same
  program-scoped store and route under its own SHA-256 (`conversationSha256` on
  the ratify request), and recorded on the contract and its ratification as
  `conversation`. It is outside the plan hash.
- **Studio.** `components/stories.tsx` (`StoryLines`, `CardStories`,
  `StoryCard`, `Serves`) and `components/markdown.tsx` (react-markdown with
  `skipHtml`). The run page's tabs are now
  `status|why|graph|work|timeline|decisions|artifacts`. `Studio.documents` reads
  a stored document by hash.

**As built for P13 (Studio UI), 2026-09-29.** The details a later program needs
and cannot derive; full account in `docs/programs/p13-studio-ui.md` §13. The
lasting decision is A-49.

- **Styling rule.** Every colour, radius and font is a variable in
  `apps/studio/src/theme.css`. Pages use semantic utilities (`bg-card`,
  `text-muted-foreground`, `text-status-danger-foreground`) or component
  variants, never a palette class or a colour literal; `theme-guard.test.ts`
  fails the build otherwise. A new status is one row in `lib/status.ts`. Add
  components with `npx shadcn@latest add <name>` (they land in
  `components/ui/`, which the guard exempts) and do not edit them to set a
  colour.
- **The Studio's tsconfig** uses bundler resolution with `@/` for `src/`, and
  turns `exactOptionalPropertyTypes` off for itself alone (Radix's types).
- **`programStatus(report)`** in `core` is the one program-status computation;
  the Studio loads it through `useRunStatus` (query key `run-status`).
- **The run graph's model is pure** (`lib/run-graph.ts`: `buildRunGraph`,
  `reachOf`); the canvas is React Flow laid out by dagre, loaded on demand.
  Never add a "caused by" set to `reachOf` (A-47).

**As built for P12 (Local Instance), 2026-09-28.** The details a later program
needs and cannot derive; full account in `docs/programs/p12-local-instance.md`
§13. The lasting decision is A-48.

- **Node 24.** `engines >=24 <25`, `.node-version` 24, the Lambda on
  `nodejs24.x`. `node:sqlite` is used under `packages/persistence/src/local/`
  only. The slice fixture names `--test-reporter=tap`: Node 24 prints `spec` to a
  pipe, and the suites read TAP's summary.
- **The memory store runs over a `TableFactory`** (`scoped-map.ts`:
  `KeyValueTable`, `mapTables`, `Atomically`). Its sequence counters are a table
  like the rest. `createLocalStores({ file })` is the same code over SQLite
  tables; a multi-write step (an event append, a deferred stamp) is one
  transaction. Do not add a store method to one adapter only: there is one.
- **One loopback server**, `apps/api/src/local/server.ts`, for the product and
  the harness. `authenticate` is injected: the product accepts the operator's
  secret or an execution token it signed, and nothing else; the harness adds
  its default principal and `test-principal.`. The product serves the API under
  `/api` because the Studio's page paths are API paths.
- **Profiles per stage.** `profilePath(env, stage?)`, `currentStage`,
  `selectStage`, `knownStages`; `writeProfile` selects its stage; a flat pre-P12
  profile is moved once. A profile is Cognito (no `auth` key) or
  `{ auth: "token", tokenFile }`; `createTokenProvider` reads a token profile's
  file on every request. `login` refuses the `local` stage.
- **The Studio's `config.json`** is Cognito (flat pair, and since P12 `auth:
  { kind: "cognito", … }`) or `auth: { kind: "token" }`; a local tab takes its
  bearer from the start URL's fragment into `sessionStorage`.
- **`npm run local:e2e`** is the stranger's path end to end; it runs in `npm test`
  too (`test/src/local/`).

**As built for P11 (Studio), 2026-09-28.** The details a later program needs and
cannot derive; full account in `docs/programs/p11-studio.md` §13. The lasting
decision is A-15a.

- **The Studio is `apps/studio`**: Vite, React, TanStack Query, React Router,
  Tailwind; tests in jsdom over `@nightshift/persistence/memory`. It typechecks
  itself (`npm run typecheck --workspace @nightshift/studio`: it needs the DOM
  lib and JSX, which the Node-wide typecheck program excludes) and the root
  `build` runs `vite build` after `tsc -b`. Its layer-table row is `contracts`,
  `core`, `persistence`; never `execution`, never a harness.
- **`@nightshift/persistence/http/browser` is the entry a bundler sees**: the
  transport, routes, errors, stores, the execution-token minter and the JWT
  claim readers (`claims.ts`, shared with the Node session). No `node:` import
  and no `Buffer`, held by `browser-entry.test.ts`. The session (`session/`),
  the plan upload and the artifact body store stay on `./http`.
- **The report and the decision graph live in `core`** (`packages/core/src/report/`):
  `gatherReport`, `renderReport`, `gatherDecisionGraph`, `gatherCorrections`.
  They read records through the store ports and nothing else, which is why they
  may. `execution` no longer exports them; import from `core`.
- **One reversal builder.** `buildReversal` and `whyNotReversible` in `core`'s
  `decisions.ts`; `nightshift decision reverse` and the Studio's decision page
  both call them. Do not build a reversal by hand anywhere else.
- **Composition** is `apps/studio/src/main.tsx`: the browser session
  (`auth/session.ts`: PKCE against the Studio client, the refresh token in
  `localStorage` under one key and nowhere else, the ID token in memory) over
  `createFetchTransport` and `createHttpStores`; the acting org is learned as
  `whoami` learns it, from the projects the token can list. Pages take a
  `Studio` from context (`studio.tsx`) and are mounted over memory stores by
  `test-support.tsx`.
- **Live runs are followed by polling** (`lib/live.ts`): events after the last
  numbered sequence, a few seconds apart while `run.status` is `pending` or
  `running`; each new event invalidates the queries `keysNamedBy` maps it to.
  Unnumbered events never advance the cursor (A-22).
- **Artifact bodies** open through `POST …/artifacts/{id}/download-url`
  (`artifact.createDownloadUrl`; user principals only; the API role's second S3
  read, `artifacts/*`).
- **Hostnames**: `studio.<stage>.nightshift.wildorder.dev`; the Studio restates
  the rule in `src/hostnames.ts` and pins the `dev` literals in a test, as the
  CLI and the CDK do. The `dev` Studio client alone registers
  `http://localhost:5173/callback` (D-P11-01).

**As built for P9 (Decision Graph & Correction), 2026-09-27.** The details a
later program needs and cannot derive; full account in
`docs/programs/p9-decision-graph-replay.md` §13. The lasting decision is A-47.

- **Reversal is correction, not replay.** Nothing computes a cone, reverts, or
  tags downstream work (the owner's direction). Do not add it back without them.
- **A decision changes after it is recorded only by its stamp**: `checkpointAfter`
  and `produced`, each once, from the operator's session or the engine
  (`explainDecisionStamp`, `isDecisionStamp` in `core`, used by the API). Stamping
  is in `packages/execution/src/stamp.ts`, called from `integrateNode`,
  `finishSubProgram` and `endProgramNode`; a stamp that fails is left off.
  Reversals and the owner's confirmations are never stamped.
- **A plan decision is found again by its context**, `D-xx: question`, which
  `startRun` writes; its `touches` come from the ratified contract.
- **`ProgramContract.corrects`** names `{ programId, runId, decisionId,
  reversedBy }`; `explainCorrection` in `core` is the rule, applied by `plan
  check` (which then needs a login) and again by the API at ratification.
  `unconfirmedCorrections` and the confirmation's context
  (`irreversibleConfirmationContext`) are how `run --confirm-irreversible` works.
- **The report's decision graph** is `packages/execution/src/decision-graph.ts`;
  `RunReport` has `graph` and `corrections` where it had `decisions` and
  `humanDecisions`. `nightshift report` writes a report again.
- **`resumeDeferred(environment, session, retry?)`**: with a `ResumeRetry`
  (`nightshift-resume` passes the run's `routeJob` and the worker launch) a check
  that fails is retried one rung up with a `retry_failed_check` task, at most
  twice; later nodes are replayed onto the head (`replayedOntoHead`); a replay
  that conflicts ends the node `cancelled`. `ResumeResult` has `retried` and
  `failed`; nothing is `discarded`.
- The live suite is `npm run correction`.

**As built for P8 (Routing & Examination), 2026-09-25.** The details a later
program needs and cannot derive; full account in
`docs/programs/p8-routing-examination.md` §13. The lasting decisions are A-45 and
A-46.

- **Routing policy is the org's record, not code.** `OrgConfig` (in `contracts`,
  an identity record like a membership) lives at `ORG#{orgId}/CONFIG` behind
  `GET|PUT /orgs/{orgId}/config`; a write names `replacesVersion` and a stale one
  is `StaleWriteError` (409). An org nobody configured reads as
  `defaultOrgConfig` at version 0, whose ladders are the owner's. Read a run's
  policy with `policyOfRun` (the recorded `run.policy`, or the seeded default
  for a run from before P8), never from the org's current config: a run's policy
  is fixed at `startRun`. `effectivePolicy` narrows; examination is
  stricter-of per field.
- **`ruleRoute` in `packages/routing` is the only router.** P5's
  `configuredRoute` is gone. `apps/mcp/src/routing.ts` (`routeJob`,
  `examinationServices`) is the one place the app composes it; `api` and
  `execution` still may not import `routing`, so the engine takes a `route`
  callback and `ExaminationServices`. Whether a retry climbs is `core`'s
  `failureClimbs`, keyed on the node's status and the reason's prefix
  (`NO_CLIMB_REASON_PREFIXES`): keep new reasons prefixed if they say nothing
  about the model.
- **An adapter reports a route that could not start as `unavailable`** on the
  exit (Claude: `api_error` with its status before any work; Codex: the JSON
  error's status), and the runner falls back on the **same node** without a
  failure. Adapters keep sessions now (no `--no-session-persistence`, no
  `--ephemeral`), carry `sessionId` and the final message on the exit, and take
  `resume`, because the examiner's questions resume the builder.
- **Examination is `packages/execution/src/examine.ts`.** A candidate
  verification has `phase: "candidate"` and is never evidence for landing. An
  examination binds `commitSha` and `patchIdOf` (what `git patch-id --stable`
  computes, done in-process), and the queue carries it over only for the same
  patch id. Examiner and arbiter are
  execution roles with tables of their own; the orchestrator may write an
  examination only to dispute (`finding.dispute`), and a resolution moves only
  forward (`explainExaminationUpdate`). A ruling's `checkpointAfter` may be set
  once, after it lands. `answerer` is an agent role with no token: an answer
  runs with no MCP server at all.
- **A job an examiner stops beside the queue ends `failed`**, its reason
  beginning `examination_failed:` (`describeBlocking`), because the node is still
  `implemented` and P1's table lets it only `fail`; one stopped *in* the queue
  (a changed patch id) ends in the status `examination_failed`. Read both through
  the reason's prefix. A retry of either is a fix (`fixAttemptOf`), and the
  engine refuses a third with `FixLimitError`.
- **An upheld ruling is carried out, never a dead end** (D-P8-13 as amended).
  `fixOf` takes a node's examinations and, after an upheld finding, answers a
  `fix` task with `rulings`; the engine starts that attempt itself
  (`continueRuling`, once it has let go of the last one, or the retry finds it
  still active). Its examination carries `followsRulings` and only a finding
  that `concerns` a ruled one blocks it (`blockingFindings` in `contracts`, used
  everywhere blocking is asked); it cannot be disputed. An upheld examination
  never carries over through the queue, or the very change it was upheld
  against would land. Two attempts that cannot carry a ruling out end
  `examination_ruling_unmet:`.
- **In a planned run, strand orchestrators delegate every job, and they read
  their brief (`renderSubOrchestratorBrief`), never the `nightshift` skill.** P8
  first taught only the skill, and the owner's foodfly runs showed it: no job
  claimed low ambiguity, so nothing ran on the cheap rung, and a stopped job was
  redelegated around the fix limit. Guidance an orchestrator needs goes in both;
  the delegate tools share `CLASSIFICATION_INPUTS` (`apps/mcp/src/classification.ts`).
- **The arbiter never drops a tier** (`arbiterRoute`): the highest tier, a
  model neither side used, else the examiner's, else the builder's, always a
  fresh agent. `mayArbitrate` refuses only an arbiter that is a side's agent.
  The report's rulings section names each arbiter's model and counts how often
  one on a side's model sided with it (`whoRuled`, from the examination's
  agents).
- **A cost nobody reported or priced is unknown** (`UsageRow.unpriced`), never
  $0.00. Budgets (`spendOf`) count only priced routes; the default price table is
  empty until the org fills it.
- **`nightshift land` lands through `apps/mcp`'s `nightshift-resume`** (a
  process, like `nightshift-orchestrate`), because deferred work the run's
  policy says to examine is examined there once its checks pass (D-P8-14) and
  the CLI may not start an agent (A-31). `resumeDeferred` handed an environment
  with no `examination` refuses such work with `awaiting_examination` and leaves
  it deferred; a CLI built without `assets.resumePath` lands in process that
  way.
- The live suite is `npm run routing` (`apps/api/src/smoke/routing.smoke.ts`); it
  writes the throwaway org's config to make a route unavailable and puts it
  back.

**As built for P7 (Planning), 2026-09-21.** The details a later program needs and
cannot derive; full account in `docs/programs/p7-planning.md` §13. The lasting
decisions are A-42, A-43 and A-44.

- **A plan is two documents and a gate.** A plan and a contract, stored in the
  control plane as a draft's versions since P21 (A-61; before it they were the
  committed files `docs/programs/{id}/plan.md` and `contract.json`, which a
  finished run now publishes); a contract inherits what it does not state from
  `nightshift.config.json` (`inheritFromConfig` in `contracts`), and the **merged**
  contract is what is checked, hashed, ratified and run. The planned fields on
  `ProgramContract` are `.optional()` with no zod defaults, so a contract written
  before P7 parses to exactly what it was: read them through `strandsOf`,
  `prerequisitesOf`, `isPlanned` and `mayRunContract` in `core`, never directly.
- **`planHash` takes its SHA-256 as a parameter**, because `core` imports no
  `node:crypto`. It leaves out `status`, `planHash`, `planDocument`,
  `ratifications`, each prerequisite's `status` and `lastCheck`, and prerequisites
  with `discoveredInRunId`, or ratifying and preflight would move the hash. The
  plan component is the SHA-256 of the **LF-normalised** text, and that text is
  what is uploaded.
- **Ratification is its own route**, `POST …/programs/{id}/ratifications`, and the
  control plane trusts none of it: it reads the document from its own store,
  rehashes, recomputes the hash and runs `checkPlan` itself. A plain `PUT program`
  never accepts `ratified`, a hash, a document or a history, and a ratified
  contract changes only by being ratified again. `startRun` never writes a planned
  contract; it holds what is on disk to the ratified hash (`PlanNotRatifiedError`,
  `PlanChangedError`) and stamps `plan` on the program node, which the API
  requires of a run of a ratified plan and refuses of any other node.
- **Nobody says "satisfied".** A prerequisite write is `{kind: "check", exitCode}`
  or `{kind: "discovered", …}`, and the status follows from the exit code.
  Executions have a new access level, `own_program`, for `prerequisite.list` and
  nothing else. Add an operation and you still decide it in both tables.
- **Plan documents live under `plans/<projectId>/<programId>/<sha256>.md`**, and
  the API role holds `s3:GetObject` on `plans/*` **only**, its one S3 read. S3
  answers a missing key with `AccessDenied` when the role lacks `ListBucket`; the
  plan store reads that as absent. Do not "fix" it by granting `ListBucket`.
- **`splitPlanSections` and `strandBrief` are `core`'s**, because the API, the
  CLI and the MCP server all need them. A strand's heading begins with its id. A
  strand's Job Contract is built by `strand.delegate` from the ratified plan **as
  the control plane holds it**, from nothing the caller says but the strand id:
  the section verbatim, then the answered decisions that touch it, then where the
  plan expects the other strands' work. Do not let a root orchestrator write a
  strand's objective.
- **The root of a planned run delegates its ratified strands and may delegate
  bounded supporting jobs**, including environment or baseline fixes, without
  a special repair role. `run.finish succeeded` is refused unless every strand
  succeeded. The engine
  reads where strands stand from the run's records on every pass
  (`strandAttempts`, `strandOutcomes`), never from memory, so an engine that
  attaches to a run under way gates as the first one did.
- **The headless root is `apps/mcp`'s** (`headless.ts`,
  `bin/nightshift-orchestrate.js`), spawned as a process by the CLI, because only
  `compose.ts` may construct an adapter. It is an agent like any other, started
  with a synthetic, unpersisted Job Contract whose objective is the plan, in a
  **detached checkout to read**; its MCP server is told the program checkout in
  `NIGHTSHIFT_REPO_PATH` and adopts the launcher's agent through
  `NIGHTSHIFT_ROOT_AGENT_ID`. The root brief and tool list apply only to a
  `program` node **of a contract with strands**: P5's adapter tests start a
  program node as a worker.
- **`deferred` is done for now, not settled.** `isDoneForNow` (settled, or
  deferred) is what `job.wait`, `mayEndProgramNode`, a sub-orchestrator's
  completion and the engine's cleanup ask; `isSettled` still means what it did.
  The table gained `verifying → deferred` (`defer`), `deferred → verifying`
  (`resume_verification`) and `deferred → cancelled`, the last because P1's own
  law makes `cancel` legal from every non-terminal status. **A deferral sets no
  `outcomeReason`**: the API lets a node's reason be written once, and a deferral
  is not an outcome. Why a node waits is in its `Verification` (a deferred command
  has no exit code and names its prerequisite) and on the `node.deferred` event.
- **Once anything is deferred, everything is.** The merge queue reconciles onto
  `effectiveHead` (the provisional ref when there is one) and new worktrees are
  cut from it, so a node on the provisional line is `deferred` even when every
  one of its steps ran and passed: it is not yet known to be the commit that
  lands. A run that ends that way is `run.finish deferred`, recorded as run status
  `interrupted` because P7 was not authorised to touch the run table; the CLI
  exits 3.
- **`nightshift land` discards only on a verdict.** It checks the checkout
  before touching any node (`checkoutBlocked`), and only a check that *ran and
  failed* discards what was built on it; a refused landing leaves the rest
  deferred. There is **no automatic fix job or cone replay** at resume: the fix is
  the next program, planned with the report in hand.
- A project's **line** is the branch its work ships from; programs start from it
  and their work reaches it as it lands (A-69). Promotion beyond it is the
  project's own CI/CD, unless the line names `line.promote` (A-70): Nightshift
  then keeps one pull request open from the line to that branch, its head the
  moving line branch. The team merges it with a merge commit (not squash or
  rebase) and protects the target so only the promotion merges into it;
  Nightshift never merges it.
  A program may wait at the line's door (A-72, A-73): its contract's
  `lineEntry: "hold"`, or, when the contract states no `lineEntry`, the
  project's `line.entry` in nightshift.config.json, decides; flow when neither
  says. A held program publishes its branch as usual but is not queued onto the
  line. `nightshift line accept` queues it, and `nightshift line discard` leaves
  it off for good (its branch is kept); only a person runs either.
  `nightshift line revert` asks the line's run to take a program's work back out
  of the line, as a new commit and never a force-push. Where that conflicts with
  later work, or the line's checks fail without it, a line repair job repairs the
  line so the revert completes, and the line run's report says what the repair
  changed. The reverted program then waits at the door like a held one, and
  `nightshift line accept` brings it back. `nightshift line status` lists what
  waits at the door; the line holds only accepted work.
- `isDirty` lists untracked files individually and ignores an untracked
  `docs/programs/*/report.md`, which older runs left in the checkout (since P21
  the report is published at finish, on the program branch).
- **A planned repository has no `nightshift.program.json`.** Since P21 the plan
  is in the control plane, and `run.attach` resolves the program from there, by
  the run named or the only pending run; `docs/programs/{id}/` is written only
  as a publication when `run.finish` ends a planned run, attended or not. An attended
  session sees below the root through `job.wait`, which returns the record's
  lines since the last call labelled by strand and job, and `run.activity`,
  which replays the run (`apps/mcp/src/activity.ts`). `run-program` is attended
  by default; dark is the opt-in. Found by the exit gate on `foodfly`.
- A suite that runs **real worker processes** needs the real clock
  (`signIn({ realTime: true })`, `createLocalContext({ realTime: true })`). The
  stepping clock advances a second per reading, a worker's execution token expires
  inside one run, and the symptom is a hang, not a failure.
- The scripted harness has a `follow-plan` root script and
  `[orchestrate prefix= fail=1 depart=1]` for strands, whose tag is a line of the
  plan section. `test/src/planning/` is the planned fixture, end to end.

**As built for P6 (Parallel and Recursive Execution), 2026-09-20.** The details
a later program needs and cannot derive; full account in
`docs/programs/p6-parallel-recursive.md` §12 and §13. The lasting decisions are
A-40 and A-41.

- **Delegation is a record; the engine starts work.** `delegate` (root or
  sub-orchestrator) writes a Job Contract and a node and returns. One `Engine`
  per run (`packages/execution/src/engine.ts`), in the root orchestrator's
  process, starts a `queued` node when `core`'s `maySlotStart` says its parent
  has a slot. Nothing else starts, verifies or integrates anything. A queued node
  has no agent, token or worktree.
- **The concurrency limit is the start edge's, per parent.** The API refuses
  `queued → running` past the limit (429, "not yet"), and no longer refuses node
  creation for concurrency. `checkDelegation` and its P1 property are unchanged;
  `checkAuthority` is the same rule asked with concurrency held open. **Do not
  change a P1 rule to make P6 work: nothing in P6 needed to.**
- **The merge queue is the only route to the program branch**
  (`packages/execution/src/merge-queue.ts`): reconcile onto the current head,
  **verify there**, seal, fast-forward, checkpoint, one node at a time, in
  `core`'s `nextToIntegrate` order among what is ready *now*. Never verify a node
  anywhere but on the commit that will land, and never move a verified node's
  commit. A conflict is `integration_conflict` with the paths, and **Nightshift
  never resolves one**. `runJob` without an engine still integrates inline, and
  is only correct with one job in flight.
- **Sub-programs.** `delegate { kind: "sub-program" }` starts an
  `orchestrator`-role agent through the same adapters, in MCP role
  `sub-orchestrator` (`apps/mcp/src/sub-orchestrator.ts`), with a **delegating
  execution token** (`role: "orchestrator"`), a detached checkout to read, and
  nothing to integrate. It has a Job Contract like a job. It ends `succeeded` or
  `failed`; the engine cancels its subtree when its process goes.
- **`authorize` has two tables**, `EXECUTION_ACCESS` (worker) and
  `ORCHESTRATOR_ACCESS`, both exhaustive over `Operation`. A delegating token
  reaches only its own subtree, and where a node stands (`NodeRelation`) is
  resolved by `enforce` **from the stored tree, never from the request**. It may
  ask a node to be: `validated` (a new child of its own node), `cancelled` or
  `queued` (a descendant: stop, or retry), `succeeded` or `failed` (itself).
  Never `running` or anything past it. Add an operation and you decide it in
  both tables, with a cell in both `authorize*.test.ts` files. (There are more
  tables now: `EXAMINER_ACCESS`, `ARBITER_ACCESS` and P10's `ENGINE_ACCESS`;
  decide an operation in every one.)
- **A machine's engine reads its whole program and writes only its own run**
  (D-P10-29). Every other execution suite drives the engine with the
  operator's session, which may do anything in the org, so a launch that needs
  an operation the engine's table forbids passes them all and fails on the
  first remote run (keki, 2026-10-08: rulings read across runs, "an execution
  token may not run.list"). `test/src/execution/engine-token.test.ts` launches,
  verifies and integrates under an `engine` token (`createWorld({ engine: true })`);
  a feature that adds a read or write to the launch path runs there too.
- **The engine takes back what it granted before removing it.** A worktree
  handed to the project user (D-P10-30) is released through `releaseWorktree`,
  which calls the environment's `reclaim` (a root `chown` to the engine on a
  machine) and then `removeWorktree`, which frees the branch or throws git's
  reason. Never `.catch(() => {})` a removal: a branch left silently is a
  retry that fails later with no cause.
- **A sub-orchestrator has no channel to the engine but the control plane.** The
  engine reads the run's nodes once a second while one is running and adopts what
  it finds. Do not add a socket, a port or an IPC path: P10 and P11 depend on this
  being the only channel.
- No program or sub-program node may end `succeeded` while anything under it is
  unsettled (`mayEndProgramNode`, enforced by the API). `core`'s `isSettled` is
  the one definition of settled; use it rather than a local list.
- A retry is a new attempt at the same node: fresh worktree from the current
  head, new agent, `RoutingDecision.attempt + 1` linked by `previousRouteId`. The
  API lets `outcomeReason` be cleared on the `retry` edge and nowhere else.
- **A process outlives its node's ending** with a real model. `run.finish` calls
  `engine.releaseSettled`, which waits briefly for such a process and then stops
  it, and never touches one whose node is in flight.
- The scripted harness picks a job's script from a tag at the front of its
  objective (`[add-module alpha wait=2 group=root]`), and barriers between worker
  processes are files under the state directory. **Assert concurrency from the
  event sequence, never from timing.** A run has more events than one page.
- `npm run slice` ends with a **tree** phase (`apps/api/src/smoke/tree.smoke.ts`):
  both real adapters at once and a real sub-orchestrator, against the deployed
  plane. `NIGHTSHIFT_TREE_MAX_CONCURRENCY=1` forces it serial for the benchmark.
  `npm run benchmark:parallel` is the scripted one. Smoke is 86 tests.

**As built for P5 (Harness Neutrality), 2026-09-19.** The details a later
program needs and cannot derive; full account in
`docs/programs/p5-harness-neutrality.md` §12 and §13.

- The worker operations have **one implementation**, `createWorkerTools` in
  `packages/execution/src/worker.ts`, and two callers: the worker-role MCP server
  and `HarnessStartInput.tools`. The function form is built over
  `ExecutionEnvironment.workerEnvironment(launch)`, which the composition root
  supplies: stores and an outbox holding **that worker's execution token and
  nothing else**. Never call a worker operation with the orchestrator's stores.
- An adapter uses exactly one transport per worker. Both local adapters use the
  MCP launch and never call `input.tools`.
- `succeeded` is **not in the node transition table**: no event reaches it and
  `transition()` cannot produce it. `maySucceed` and `finishRun` in `core` are
  the only way in, for a `running` program or sub-program node; the API refuses a
  node created as `succeeded`. Legality in the table still depends on status and
  event alone (SC-P1-15). Do not add a kind guard to the table.
- A `RoutingDecision` may be updated once: `usage` from empty, `outcome` from
  `pending` (`explainRoutingUpdate` in `core`). The runner does both in one write
  when a job settles, and always records its own `wallClockMs`.
- **Token counts are not comparable across harnesses.** Claude's `inputTokens`
  excludes cache reads; Codex's includes cached input and carries no cost on a
  ChatGPT login. `RouteUsage` records what each harness said. Normalising is
  P8's job.
- What bounds a worker is **not** the harness: A-29 (Nightshift owns every
  commit and integrates only what it verified), the execution token, and the
  environment allowlist. Since 2026-10-09 no path scope and no permission list
  is told to a worker or checked (owner's ruling). A worker can write outside its
  worktree and reach the network; on the operator's machine it is trusted as the
  operator is, and remotely its reach is the runner's machine (P10).
- The one list that remains is a **deny** of git write commands, on both
  adapters: Claude's `--disallowedTools` patterns (verified to hold in
  `bypassPermissions`), and for Codex a `git` guard script on
  `shell_environment_policy.set` with `allow_login_shell=false`. **Never put the
  guard on the Codex process's own `PATH`**: the worker's MCP server inherits it
  and `job.complete` needs the real `git`. It is a courtesy; A-29 is the
  enforcement.
- Codex, measured on 0.154.0: a `SIGTERM`ed `codex exec` exits 0, so completion
  is exit 0 **and** `turn.completed`.
- `apps/mcp/src/compose.ts` names both adapters and builds one only when a route
  first chooses it (`createRoutedHarness`). `NIGHTSHIFT_HARNESS_MODULE` still
  replaces the lot, for the scripted harness.
- Two conformance suites: `test/src/conformance/harness.ts` (version 0, a
  handle's lifecycle) and `adapter.ts` (version 1, three fixture jobs and the
  nine Stage 4 items, read from the control plane). `npm test` runs version 1
  over the scripted harness on both transports. `npm run conformance -- --harness
  claude|codex|all` runs it for real against the deployed plane;
  `NIGHTSHIFT_CONFORMANCE_HARNESS=codex npx vitest run
  test/src/harness/adapter-conformance.test.ts` runs it against the local plane,
  on the system clock, because the stepping clock expires a real worker's token.
- When a real worker fails a fixture, read its transcript before touching the
  suite: both P5 failures were Nightshift's, and the worker said so.

**As built for P4 (Identity and Tenancy), closed 2026-09-17.** The details a
later program needs and cannot derive; full account in
`docs/programs/p4-identity-and-tenancy.md` §12.

- `Operation` in `packages/core/src/rules/authorize.ts` is a closed union with
  **one member per API route**, and `EXECUTION_ACCESS` is a `Record` over it, so
  adding a route without deciding what an execution may do with it is a type
  error. `apps/api/src/route-table.test.ts` holds the two halves total against
  each other in both directions. Add a route and you add an operation, a table
  entry, and a cell in `packages/core/src/rules/authorize.test.ts`.
- `enforce` in `apps/api/src/auth/enforce.ts` is the **only** caller of
  `authorize`, and `handleRequest` is its only caller. Nothing else may check a
  principal; an operation that wants to is a sign the target is missing
  something.
- Two of a worker's three writes name their node in the **body**, not the path
  (`event.append`, `decision.put`). `targetFrom` reads `executionNodeId` from
  the body when the path names no node. Do not move that check into those
  routes.
- The project → org cache **never caches a miss**. Remembering "no such project"
  leaves a window in which a newly created project is invisible to the check and
  every caller sails past it.
- The execution-token key is **RSA-2048 / RS256**, asymmetric sign/verify,
  retained, in the data stack. Verification is the hot path and KMS returns
  ECDSA signatures DER-encoded where JOSE wants raw `r‖s`. Do not switch to ECC
  without re-reading `apps/api/src/tokens/mint.ts`.
- The gateway answers **401** when the `Authorization` header is absent (the
  request never reaches the authorizer) and **403** when the authorizer denies.
  That is API Gateway's choice for a request authorizer, not Nightshift's; the
  JWT authorizer gave 401 for both.
- `@nightshift/api/testing`'s local control plane signs and verifies execution
  tokens with a process-wide key pair and routes bearers by `iss`, exactly as
  the deployed authorizer does. A suite switches caller with
  `encodeTestPrincipal(...)` as a bearer; anything else falls through to the
  plane's default principal.
- A worker's environment is the seven identity variables, the execution token
  and the API endpoint — and **nothing else**. No `NIGHTSHIFT_CONFIG_DIR`, no
  `NIGHTSHIFT_API_TOKEN`. `apps/mcp/src/compose.test.ts` asserts the absences.
- `npm run smoke` runs two files, `fileParallelism: false`, because both seed a
  membership for the machine principal and two memberships make the acting org
  unresolvable.

- **The Studio's acts (S-02, D-01/D-04; amends A-15a).** The Studio decides and
  runs, as a client of the plane and nothing else; every write is a route
  `authorize` names, user principals only, and no new state surface exists.
  - Ports: the plan page writes through `planActs` (`createHttpPlanActs`,
    `packages/persistence/src/http/plan-acts.ts`, re-exported through
    `@nightshift/persistence/http/browser`): answer, request changes, decline
    and `start`. The run page's pause/resume/cancel go through `dispatches`
    (`createHttpDispatchControls`, `.../http/dispatch-controls.ts`). Both are
    optional on `useStudio()`; without a port the controls are not rendered.
  - Plan page (`apps/studio/src/pages/plan.tsx`, controls in `plan-controls.tsx`):
    the latest version's kept conversation panel, an answer form per decision
    (based on the latest version), and request changes / decline behind a
    confirm with a note. Each act re-reads the draft, versions, documents and check.
  - Ratify and run: the control always names its version, the exact latest
    version it shows, and says who wrote it, including a scoped token's name
    ("not a person"): the owner approves that version, never "latest". The
    start carries the tier (default from the contract) and, for planned
    corrections of irreversible decisions, `confirmIrreversible` listing their
    decision ids; the run control stays disabled until each is ticked, or while
    the contract, check, corrected decisions or org config are unread. On
    success it navigates to `/projects/:p/programs/:g/runs/:runId`.
  - Cost estimate (`apps/studio/src/lib/plan-start.ts`, `startCost`): the same
    maths as the CLI: `runHoursOf(contract wall-clock seconds, org compute
    ceilings)` then `estimateUsd(tier, hours)`, both from `@nightshift/core`;
    the org's ceilings come from `stores.orgConfigs`, defaults until set.
  - Run page (`components/run/dispatch-controls.tsx`): offered acts follow the
    dispatch status, core's `mayResume` and the run status. There is no
    `paused` status: a pause ends `stopped` with failure code `paused`. The
    dispatch is polled (`pollMs`) while `requested`, `provisioning` or
    `stopping`, and only then. A stopped run that cannot be resumed (no
    retained snapshot) stays cancellable; cancel of a paused run ends it at once,
    and cancel of a running one answers `stopping` and ends once the machine stops.
    Cancel asks for a confirm.
  - Tests: `apps/studio/src/test-support.tsx` (`mountStudio`) supplies memory
    implementations of `planActs` and `dispatches` over the memory stores,
    recording start requests (and scripted refusals) and dispatch calls for
    assertions; `planActs`/`dispatches` mount unless `false`.
    `test/src/planning/studio-acts.test.ts` runs the same HTTP clients against
    the local instance (scripted GitHub, recording dispatcher): answers,
    request changes, decline, token-written-version start, irreversible
    confirmation, and the dispatch lifecycle (pause, resume, cancel of a paused
    run). The test project cannot import `apps/studio`; the pages are proven in jsdom.

- **The plane's start (`program.start`, A-75).** `apps/api/src/operations/start.ts`
  is the handler (`POST ${PROGRAM}/starts`); the work is
  `apps/api/src/runner/plan-start.ts` (`planStart`). A user principal only:
  every scoped and execution access table says `forbidden`.
  `operations/start-ratification.ts` (`prepareStartRatification`) is the
  ratification half: it writes nothing and makes every refusal a ratification
  makes, then `commit()` writes the enriched version (when the config added
  something, authored by the starter) and the ratification of exactly that
  version by its hash.
  - Order, checks first and nothing written: (1) project, GitHub and
    `nightshift.config.json` read at the base branch's head; (2) prepare the
    ratification; (3) effective policy; (4) secrets held; (5) tier;
    (6) the base, which is the existing program branch's head else the base
    branch's head (`expectedHead` mismatch is `branch_moved`); (7) carried
    strands; (8) a live run (`program_run_live`); (9) `checkDispatchAdmission`,
    against a deps view whose `branchHead` answers the base for a branch not
    yet made. Then the writes: (a) the program branch, create-only; (b)
    `commit()` of the ratification; (c) run, root node with plan stamp,
    checkpoint record, planned decisions, irreversible confirmations, events;
    (d) `admitDispatch`, the one admission, whose refusal ends the run
    interrupted. Post-write races are named in A-75 and leave consistent state.
  - `nightshift run {id} --remote` (`apps/cli/src/commands/run-program.ts`,
    `runRemote`) now calls `program.start` once: the version from the scratch or
    `--version`, the tier from `--compute`, the confirmations from
    `--confirm-irreversible`, and `--project` when there is no clone. It does no
    local git, branch or push; the plane does all of that. It prints the run id
    first and watches as before, and it keeps the cancel-and-retry of a
    superseded paused run. The local run is unchanged. `program_run_live` from
    the start now carries `programId` and `liveRunId` in the body.
  - `GitHubStartClient` (`packages/core/src/ports/github.ts`) is the port:
    `fileAt`, `createBranch` (create-only, a contents:write token for the one
    repository; an existing ref is left and its head returned) and `compare`.
    It has no update, force or delete of a ref, and a test asserts that. The
    GitHub App client (`apps/api/src/github/app.ts`) implements it; `ApiDeps.github`
    lacking any of the three is a 501 `github_unavailable`.
  - The carry-over rule lives once, in `packages/core/src/rules/carry-over.ts`
    (`carriedStrandsOf`, records only, with `isOnBase` supplied by the caller).
    It has two answerers: `packages/execution/src/carry-over.ts`
    (`carriedStrandsFor`, local `git merge-base --is-ancestor`) and the plane's
    GitHub compare (`behindBy === 0`).
  - The browser-safe client is `startProgram` in
    `packages/persistence/src/http/start.ts` (no `node:` import; re-exported
    through `./browser` for the Studio and used by the Node planning client's
    `start`).

### Dependency Versions (pin these)

| Package | Version | Introduced |
|---------|---------|------------|
| typescript | 7.0.2 | P1 |
| @types/node | 22.20.2 | P1 |
| aws-cdk-lib | 2.269.0 | P1 |
| constructs | 10.8.1 | P1 |
| aws-cdk | 2.1141.0 | P1 |
| vitest | 5.0.0 | P1 |
| fast-check | 4.10.0 | P1 |
| zod | 4.6.4 | P1 |
| @biomejs/biome | 2.5.13 | P1 |
| ulid | 3.0.2 | P1 |
| @aws-sdk/client-dynamodb | 3.1131.0 | P2 |
| @aws-sdk/lib-dynamodb | 3.1131.0 | P2 |
| @aws-sdk/util-dynamodb | 3.996.9 | P2 |
| @aws-sdk/client-s3 | 3.1131.0 | P2 |
| @aws-sdk/client-cognito-identity-provider | 3.1131.0 | P2 |
| @aws-sdk/client-cloudformation | 3.1131.0 | P2 |
| @aws-sdk/client-sts | 3.1131.0 | P2 |
| @types/aws-lambda | 8.10.163 | P2 |
| esbuild | 0.28.2 | P2 |
| @modelcontextprotocol/sdk | 1.30.0 | P3 |
| @aws-sdk/s3-request-presigner | 3.1131.0 | P3 |
| @aws-sdk/client-kms | 3.1131.0 | P4 |
| react-markdown | 10.1.0 | P14 |
| remark-gfm | 4.0.1 | P14 |

`fast-check` and `vitest` are also declared on `@nightshift/test`, which needs
them at build time because its generators and conformance suites are built
modules rather than test files.

Populate this table as each program introduces its dependencies. An unpinned
version in this table is a gap, not a default.
