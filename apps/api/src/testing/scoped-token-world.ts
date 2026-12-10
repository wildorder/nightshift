/**
 * A world for the suites that run under a real scoped token (S-01, J5).
 *
 * The operator's session is used for setup only: minting the token through
 * `POST /orgs/{orgId}/tokens` and seeding what a run records. Every request a
 * suite then makes carries the minted token as its bearer, so the verifier,
 * `enforce` and `authorize` all run. A suite driven by the operator proves
 * nothing about a narrower token (AGENTS.md, the engine-token lesson).
 *
 * The clock is the plane's own and a suite advances it: an expired token is one
 * whose `expiresAt` has passed, never a record forged to say so.
 */
import {
  type Artifact,
  type CreateScopedTokenRequest,
  CreateScopedTokenResponseSchema,
  type OrgId,
  type ScopedToken,
  type UserId,
} from "@nightshift/contracts";
import {
  type Clock,
  createFixtures,
  type Fixtures,
  makeAgent,
  makeCompletionHistory,
  makeDecision,
  makeEvent,
  makeMembership,
  makeNode,
  makeProgramContract,
  makeProject,
  makeRootNode,
  makeRun,
  makeRunFeedback,
  makeVerification,
  nextUserId,
} from "@nightshift/core";
import {
  createFetchTransport,
  createHttpArtifactBodyStore,
  createHttpPlanning,
  type PlanningClient,
  staticTokenProvider,
  type Transport,
} from "@nightshift/persistence/http";
import { createInMemoryStores, type InMemoryStores } from "@nightshift/persistence/memory";
import {
  encodeTestPrincipal,
  type LocalControlPlane,
  startLocalControlPlane,
} from "./local-control-plane.js";

export const WORLD_START = Date.parse("2026-09-17T12:00:00.000Z");
export const DAY_MS = 24 * 60 * 60 * 1000;
export const ARTIFACT_TEXT = "the transcript the planner reads";

/** A clock a suite moves. */
export interface AdjustableClock extends Clock {
  advance(ms: number): void;
}

const adjustableClock = (startMs: number): AdjustableClock => {
  let at = startMs;
  return {
    now: () => at,
    advance: (ms) => {
      at += ms;
    },
  };
};

/** What a seeded project holds: a run with a node, and everything the run records. */
export interface SeededProject {
  readonly f: Fixtures;
  readonly orgId: OrgId;
  readonly projectId: Fixtures["scope"]["projectId"];
  readonly programId: Fixtures["scope"]["programId"];
  readonly runId: Fixtures["scope"]["runId"];
  readonly scope: Fixtures["scope"];
  readonly nodeId: string;
  readonly agentId: string;
  readonly decisionId: string;
  readonly verificationId: string;
  readonly completionHistoryId: string;
  readonly artifactId: string;
}

export interface ScopedTokenWorld {
  readonly stores: InMemoryStores;
  readonly plane: LocalControlPlane;
  readonly clock: AdjustableClock;
  readonly orgId: OrgId;
  readonly otherOrgId: OrgId;
  readonly operatorId: UserId;
  /** In the token's org, and granted. */
  readonly granted: SeededProject;
  /** In the token's org, not granted. */
  readonly ungranted: SeededProject;
  /** In another org. */
  readonly foreign: SeededProject;
  /** The operator's session, for setup only. */
  mint(
    request?: Partial<CreateScopedTokenRequest>,
  ): Promise<{ token: string; record: ScopedToken }>;
  /** A transport that carries `token` as the bearer. */
  transportFor(token: string): Transport;
  planningFor(token: string): PlanningClient;
  /** A request under `token`: the bearer is the only credential it carries. */
  as(
    token: string,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; text: string; code: string | undefined; json: unknown }>;
  /** Removes the token's stored record, as a purge would. */
  deleteRecord(tokenId: string): void;
  close(): Promise<void>;
}

const seedProject = async (
  stores: InMemoryStores,
  plane: () => LocalControlPlane,
  orgId: OrgId,
  owner: UserId,
): Promise<SeededProject> => {
  const f = createFixtures();
  const project = makeProject(f, { orgId });
  const root = makeRootNode(f);
  const node = makeNode(f, root.executionNodeId);
  const agent = makeAgent(f, node.executionNodeId, { status: "started" });
  const decision = makeDecision(f, node.executionNodeId);
  const verification = makeVerification(f, node);
  const completion = makeCompletionHistory(f);
  await stores.projects.put(project);
  await stores.programContracts.put(makeProgramContract(f));
  await stores.runs.put(makeRun(f));
  await stores.executionNodes.put(root);
  await stores.executionNodes.put(node);
  await stores.agents.put(agent);
  await stores.decisions.put(decision);
  await stores.verifications.put(verification);
  await stores.events.append(makeEvent(f, { executionNodeId: node.executionNodeId }));
  await stores.feedback.put(makeRunFeedback(f));
  await stores.completionHistories.put(completion);

  // The bytes go in through the plane's own signed upload, as a runner's would.
  const artifactId = f.ids.next("art");
  const transport = createFetchTransport({
    endpoint: plane().url,
    // The org owner's session: setup only, and the plane refuses a stranger's upload.
    tokens: staticTokenProvider(
      encodeTestPrincipal({ kind: "user", userId: owner, activeOrg: orgId }),
    ),
  });
  const stored = await createHttpArtifactBodyStore({ transport }).put(
    f.scope,
    artifactId,
    ARTIFACT_TEXT,
    "text/plain",
  );
  const artifact: Artifact = {
    schemaVersion: 1,
    ...f.scope,
    artifactId,
    executionNodeId: node.executionNodeId,
    kind: "transcript",
    uri: stored.uri,
    sizeBytes: stored.sizeBytes,
    contentType: "text/plain",
    sha256: stored.sha256,
    createdAt: new Date(WORLD_START).toISOString(),
  };
  await stores.artifacts.put(artifact);

  return {
    f,
    orgId,
    ...f.scope,
    scope: f.scope,
    nodeId: node.executionNodeId,
    agentId: agent.agentId,
    decisionId: decision.decisionId,
    verificationId: verification.verificationId,
    completionHistoryId: completion.completionHistoryId,
    artifactId,
  };
};

export const startScopedTokenWorld = async (): Promise<ScopedTokenWorld> => {
  const backing = createInMemoryStores();
  // The port has no delete; a record "deleted" from the table reads as absent.
  const deleted = new Set<string>();
  const stores: InMemoryStores = {
    ...backing,
    scopedTokens: {
      ...backing.scopedTokens,
      get: async (org, tokenId) =>
        deleted.has(tokenId) ? undefined : backing.scopedTokens.get(org, tokenId),
    },
  };
  const clock = adjustableClock(WORLD_START);
  const f = createFixtures();
  const orgId = f.ids.next("org");
  const otherOrgId = f.ids.next("org");
  const operatorId = nextUserId(f);
  await stores.memberships.put(makeMembership(operatorId, orgId));
  const otherOwner = nextUserId(f);
  await stores.memberships.put(makeMembership(otherOwner, otherOrgId));

  // The plane's default caller is the operator: a request that carries no
  // bearer is the operator's. The suites never rely on it beyond setup.
  const plane = await startLocalControlPlane({
    stores,
    clock,
    principal: { kind: "user", userId: operatorId, activeOrg: orgId },
  });
  const granted = await seedProject(stores, () => plane, orgId, operatorId);
  const ungranted = await seedProject(stores, () => plane, orgId, operatorId);
  const foreign = await seedProject(stores, () => plane, otherOrgId, otherOwner);

  const as: ScopedTokenWorld["as"] = async (token, method, path, body) => {
    const response = await fetch(`${plane.url}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    const code = (json as { error?: { code?: string } } | undefined)?.error?.code;
    return { status: response.status, text, code, json };
  };

  const transportFor = (token: string): Transport =>
    createFetchTransport({ endpoint: plane.url, tokens: staticTokenProvider(token) });

  return {
    stores,
    plane,
    clock,
    orgId,
    otherOrgId,
    operatorId,
    granted,
    ungranted,
    foreign,
    mint: async (request = {}) => {
      const response = await fetch(`${plane.url}/orgs/${orgId}/tokens`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "outside-planner",
          projectIds: [granted.projectId],
          role: "planner",
          ...request,
        }),
      });
      if (response.status !== 201) throw new Error(`minting answered ${response.status}`);
      return CreateScopedTokenResponseSchema.parse(await response.json());
    },
    transportFor,
    planningFor: (token) => createHttpPlanning({ transport: transportFor(token) }),
    as,
    deleteRecord: (tokenId) => void deleted.add(tokenId),
    close: () => plane.close(),
  };
};
