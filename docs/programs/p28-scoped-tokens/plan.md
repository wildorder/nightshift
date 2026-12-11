# P28 Scoped tokens

## Overview

Nightshift has two kinds of caller. A **user** is a person's sign-in (or a
machine user), and may do anything in its organisation. An **execution** is one
agent of one run, and reaches that run. Nothing sits between them, so there is
nothing safe to hand an agent that lives outside Nightshift.

This program adds the third kind: a **scoped token**. A person issues one for
their organisation, names it, and says which projects it reaches and when it
expires. Whoever holds it can plan in those projects (write plan versions, check
them, mark a draft ready for its owner) and read everything those projects
record. It can do nothing else. It cannot ratify, run, answer a decision, touch
the line, or see another project. A person can revoke it at any moment.

It also closes the gap that an agent writing plans opens: `nightshift run`
ratifies whatever version is latest, so a plan a token wrote is now approved only
by naming the version that was read.

Not delivered here: approving or running a plan from the Studio; sending a plan
to the owner on any channel; carrying a phone conversation into a plan as the
owner's own words; roles other than planner; changing a token's projects after
it is made; the deep-dive agent itself; deploying.

## Who it is for

All three stories are one owner. US-01 is the reason for the program: an agent
that investigates where the logs and data are should be able to turn what it
found into a plan the owner reviews. US-02 is the same token used to ask
Nightshift how work is going. US-03 is what makes US-01 safe to say yes to: the
owner said that when a token wrote the latest plan, they should have to read it
before it runs.

The owner also thought aloud about what comes after: a written plan delivered to
them, with a way to question it, decide and approve and run from the page. That
is not this program. This program leaves the pieces it needs in place: the draft
is marked as awaiting its owner, the agent is given the Studio address of the
plan to pass on, and approval names a version.

## Architecture

**A third principal kind.** `Principal` gains `scoped` beside `user` and
`execution`:

```ts
// as the handler and every stored author see it
{ kind: "scoped", tokenId, orgId, name, role: "planner" }
```

`name` and `role` are in the principal because a plan version stores its author,
and the name is how a person recognises which agent wrote it. A token's name is
fixed once set.

**The record is the authority; the token only says who it is.** A new identity
record, above every project like an organisation's config:

```ts
ScopedToken {
  schemaVersion, tokenId /* tok_… */, orgId, name, role: "planner",
  projectIds: ProjectId[],          // at least one, all owned by orgId
  createdBy: UserId, createdAt,
  expiresAt?: IsoTimestamp,         // absent: never
  revokedAt?, revokedBy?
}
```

The token itself is a JWT signed with the key that signs execution tokens, by
the same issuer, carrying `{ kind: "scoped", tokenId, orgId }` and an `exp` when
it expires. The authorizer verifies the signature and nothing else, as it does
today, and still reads no table. `enforce` then reads the record, once per
request and uncached, and completes the principal from it, exactly as it
completes a user token with its acting organisation. Projects, role, revocation
and expiry all come from the record on that request. That is why revoking is
immediate, and why the secret never needs storing: there is nothing to compare
it with but its signature.

**One table, exhaustive.** `authorize` gains a table for the role, a `Record`
over `Operation` like the five execution tables, with two reaches: `forbidden`,
and `granted_project` (the target project is one the record grants). The
planner's table grants every read of a project's records, the signed read of an
artifact body, and three writes: the plan document upload, writing a plan
version, and marking a draft as awaiting its owner. Everything else is
forbidden, including every operation on tokens. Three new operations
(`scopedToken.create`, `.list`, `.revoke`) are a person's; a fourth lets a token
read its own record, for `whoami`.

**Nothing in infrastructure is expected to change.** The record lives in the
main table under the organisation's partition; the API already signs with the
key and the authorizer already holds its public half.

What stays exactly as it is: users, machine users, every execution role and its
table, how a plan is hashed, and the ratification route, which already ratifies
a version by its hash.

## Strands

### S-01 The scoped token in the control plane

Afterwards the control plane can issue a scoped token, recognise one on a
request, and hold it to its record and its role's table. Everything a holder
needs works against the API; nothing a holder must not do does.

**Risk.** The work on `authorize`, `enforce`, the verifier and the token routes
is **high** risk: a mistake here is one organisation reading another's project,
or an agent approving its own plan. Mark those jobs high. The store, the
examples and the fixtures are medium.

#### Approach

- **Contracts.** `ScopedPrincipalSchema` joins `PrincipalSchema`'s union; the
  `tok_` id prefix; `ScopedTokenSchema` in the identity registry;
  `ScopedTokenClaimsSchema` (strict, like the execution claims); the role enum
  with the single member `planner`, so that adding one is a deliberate edit; the
  request and response bodies. The create response is
  `{ token, record }`, and `token` appears in no other schema. The expiry is
  given as an absolute `expiresAt` or as `never`; when the body gives neither,
  the plane sets 90 days.
- **Core.** The role's table and `granted_project` in `authorize.ts`; the facts
  it needs join `AuthorizationTarget` as stored facts (`grantedProjectIds`,
  absent meaning unresolved, which refuses). New refusals:
  `scoped_forbidden_operation`, `scoped_out_of_scope`, `token_revoked`,
  `token_expired`. `authorize` stays pure: `enforce` passes the clock's reading
  as a fact, or decides revoked and expired itself before asking; either way no
  operation checks. A `ScopedTokenStore` port among the identity stores: put,
  get, list by organisation, revoke.
- **Persistence.** The store on memory, SQLite, DynamoDB and HTTP (the HTTP
  half is the client the CLI and the Studio call, so it belongs on the browser
  entry too), and the conformance suite.
- **API.** `POST /orgs/{orgId}/tokens`, `GET /orgs/{orgId}/tokens`, a revoke
  under `/orgs/{orgId}/tokens/{tokenId}`, and a route by which a token reads its
  own record. Create refuses a project the organisation does not own, with a
  422 that reveals nothing about a project elsewhere. Minting reuses the signer
  and `signClaims`. The verifier routes on `iss` as now and tells the two
  Nightshift-signed kinds apart by the claims' `kind`, each parsed by its own
  strict schema, so neither can be mistaken for the other. `enforce` gains its
  third branch: read the record; refuse revoked or expired; build the principal;
  place the granted projects on the target; ask `authorize`. `project.list`
  under a token returns the granted projects only.
- **A token is not a person.** Several operations test `principal.kind ===
  "user"` or `=== "execution"` to mean "a person" or "an agent" (`plans.ts`,
  `line.ts`, `dispatch.ts`, `feedback.ts`, `records.ts`, `completion.ts`, the
  local `identity.ts`). Read each one and make it say what it means with three
  kinds. The table already refuses a token those operations, so this is about
  the code staying true, not about a second check.
- **The local instance** signs and verifies with its process key pair, so it
  issues and accepts tokens with no extra work beyond its `authenticate`
  accepting the kind.
- **Everything that matches on a principal compiles.** The Studio's
  `principalLabel`, the CLI's `principalOf`, the report and anything else that
  switches on `kind` gets the minimum that keeps the build green and shows the
  token's name. S-02 and S-03 build on that.
- **Tests.** A cell for every operation in the new table, in the style of
  `authorize.test.ts`; `route-table.test.ts` stays total in both directions; an
  isolation suite in the style of `isolation.test.ts` (a granted project, an
  ungranted project in the same organisation, a project in another
  organisation, a revoked token, an expired one, a token whose record is gone);
  a suite that writes a plan version and marks it awaiting under a token and
  reads back the author; a suite that reads a run's records and opens an
  artifact body under a token. Remember the engine-token lesson in `AGENTS.md`:
  a suite driven by the operator's session proves nothing about a narrower
  token, so these run under the token itself.

#### Considered and rejected

- **An opaque secret, stored hashed.** The authorizer would need the table on
  every request; today it holds one KMS permission and reads nothing. A signed
  token keeps it that way.
- **Projects and role in the token's claims.** Then a revocation or a change
  needs a blocklist anyway, and there are two places that say what a token
  reaches. The record alone says it.
- **Caching the record in `enforce`.** Revoking would lag by the cache's life.
  One read per request from a low-volume caller is cheap.
- **A Cognito machine client with a restricted membership.** It puts roles on
  people's memberships, which nobody asked for, needs a Cognito client per
  token, and does not exist on the local instance.
- **A sixth execution role.** An execution is bound to a run, a node and an
  agent. This caller has none of them.
- **A permission list on the token.** `authorize` is deliberately a closed
  table and not a permission language; a role is a table.

### S-02 Holding a token: the CLI, the MCP server and the skill

Afterwards a person manages tokens from the CLI, and an agent with the endpoint
and a token in its environment uses the CLI, the MCP server and the
plan-program skill with no sign-in. Approving a plan a token wrote names its
version.

#### Approach

- **Token commands.** `nightshift token create --name <n> --projects <id,…>
  [--expires <90d|never|…>]`, `token list`, `token revoke <name|id>`. Create
  prints the secret once, to stdout alone so it can be piped into a secret
  store, and says it will not be shown again.
- **A session from the environment.** The MCP server's orchestrator role
  already takes `NIGHTSHIFT_API_ENDPOINT` with `NIGHTSHIFT_API_TOKEN` or
  `NIGHTSHIFT_API_TOKEN_FILE`; the CLI today reads only a profile. Move that
  rule to one place in `@nightshift/persistence/http`'s session and have
  `openSession`, `openFreshSession` and the MCP composition all use it, so the
  CLI and the server agree. The environment wins over a profile when both are
  present.
- **whoami and refusals.** `whoami` under a token prints the kind, name,
  projects and expiry from the token's own record. `failures.ts` maps the four
  new refusals to messages that say what the token may not do and what its
  owner does instead (for `scoped_forbidden_operation` on a ratification: the
  owner approves it with `nightshift run <program> --version <n>`), and never
  advise `nightshift login`.
- **Naming the version (D-04).** `ratifyPlan` and `plan ratify` both resolve
  the latest version and ratify its hash. When that version's author is a
  scoped principal, they refuse unless `--version <n>` was given and equals it,
  and print the version, the token's name and when it was written. With the
  flag they ratify that version's hash, and the plane's existing
  `not_latest_version` answers if a newer one exists. One caveat to handle
  honestly: `ratifyPlan` sometimes writes a new version itself, when the
  repository's config adds something the stored version lacks; that version is
  the person's own and is what gets ratified, so the check is made against the
  version the plane held before that write. A plan whose latest version a
  person wrote takes none of this path.
- **The Studio address.** `plan put` and `plan show` print the Studio page of
  the plan, from the stage's hostname rule. For a profile-less session the
  stage is not known from a profile; derive the address only where it can be
  derived truthfully and print nothing otherwise.
- **MCP.** `program_status`, `program_get` and `run_activity` under a token,
  in the suite. Fix whatever read they make that the table missed by granting
  the read in S-01's table if it is a project's record, and by changing the
  tool if it is not.
- **The skill.** `skills/plan-program/SKILL.md`: an agent holding a token ends a
  READY plan by marking it as awaiting its owner and reporting the version
  number and the Studio address, and never asks "Run it?". It also says that
  `words` are only ever the human's own typed or transcribed messages in the
  planning session; an agent that was handed the human's wishes by another
  model leaves `words` out.
- **Documentation.** `docs/architecture.md` gets the decision (the next free
  `A-` number): three principal kinds, the record as the authority, a token is
  never a person. `AGENTS.md` gets an as-built note: decide every new operation
  in the scoped table too.
- **Tests.** The command suite in `test/src/cli/` holds the commands to the
  real handler, as it does today, under a token.

#### Considered and rejected

- **`nightshift login --token`, writing a token profile.** It leaves a secret
  in a file in a container that already receives it as an environment secret,
  and the MCP server already established the environment pair.
- **Enforcing "a person read it" in the plane.** The plane cannot know what a
  person read. It already pins approval to a hash; the gap was only the CLI
  choosing "latest" for them.
- **Refusing a token's write onto a draft a person last wrote.** It would stop
  the agent revising after the owner asks for changes, which is the flow.

### S-03 The Studio: an organisation's tokens, and who wrote a version

Afterwards the Studio has a page for an organisation's tokens, and shows which
token wrote a plan version.

#### Approach

- A tokens section reached from the Studio's settings, listing each token's
  name, projects (by name), creator, created, expiry and state, with revoke
  behind a confirmation.
- Create is a form: name, projects from the organisation's list, expiry from a
  short set (30 days, 90 days, a year, never, with 90 days selected). The
  secret is shown once in the response view with a copy control. It is held in
  component state only: never in `localStorage`, `sessionStorage`, the query
  cache or the URL, and it is gone when the view closes.
- The plan page's `principalLabel` and the acts list show a scoped author as
  the token's name, marked as a token.
- Styling follows the theme rule in `AGENTS.md`; tests in jsdom over the memory
  stores, as the other pages are.

#### Considered and rejected

- **Approve and run on the plan page.** Out of scope by the owner's own
  framing; it also needs the plane to make the program branch, which today the
  CLI does from a checkout.
- **Keeping the secret retrievable in the Studio.** Then it is stored, and the
  point of showing it once is that it is not.

## Decisions

D-01 to D-04 were the owner's, answered in planning; the answers and reasons are
in the contract.

### D-01 What may a scoped token do inside its projects?

### D-02 How long does a scoped token live?

### D-03 Where does a person manage scoped tokens?

### D-04 What do run and ratify do with a version a token wrote?

## Risks

- **The table is the product.** A read granted that should not be, or a write
  missed, is the whole failure. The exhaustive cell test and the suites that
  run under a token are what tell early; a suite under a person's session
  tells nothing.
- **Replacing the signing key revokes every scoped token.** KMS does not rotate
  asymmetric keys, and execution tokens live eight hours, so replacing the key
  was a deploy and a wait. A token that never expires makes it a reissue of
  every token. The documentation should say so.
- **A token that never expires and is forgotten.** Mitigated by the default,
  the list showing expiry, and immediate revocation; not prevented.
- **The owner's words on a phone call.** How the conversation reaches the
  deep-dive agent's session is unsettled, so this program does not carry it
  into a plan. Until it is, plans that agent writes should have stories without
  quotes, and the skill says so.
- **The config merge in `ratifyPlan`.** It is the one place where "the latest
  version" changes during approval. If D-04's check is made after that write
  rather than before, it never fires.
