/**
 * The project → organisation cache, and the shape of what `enforce` decides
 * (T3 deliverable 3).
 *
 * The matrix in `../isolation.test.ts` proves the decisions end to end. This
 * file is about the two things that are hard to see from there: how many reads
 * the cache does, and that a miss is never remembered.
 */
import type { OrgId, ScopedToken, ScopedTokenId } from "@nightshift/contracts";
import {
  createFixedClock,
  createFixtures,
  createSteppingClock,
  makeMembership,
  makeProject,
  nextUserId,
  type Operation,
} from "@nightshift/core";
import { createInMemoryStores } from "@nightshift/persistence/memory";
import { describe, expect, it } from "vitest";
import { HttpError } from "../http.js";
import {
  createProjectOrgCache,
  DEFAULT_PROJECT_ORG_TTL_MS,
  enforce,
  requestedNodeStatusFrom,
  targetFrom,
} from "./enforce.js";

const countingProjects = (stores: ReturnType<typeof createInMemoryStores>) => {
  let reads = 0;
  return {
    reads: () => reads,
    store: {
      ...stores.projects,
      get: async (projectId: Parameters<typeof stores.projects.get>[0]) => {
        reads += 1;
        return stores.projects.get(projectId);
      },
    },
  };
};

describe("the project org cache", () => {
  it("reads once and then answers from memory", async () => {
    const stores = createInMemoryStores();
    const f = createFixtures();
    const project = makeProject(f, { orgId: f.ids.next("org") });
    await stores.projects.put(project);

    const counting = countingProjects(stores);
    const clock = createSteppingClock(0, 0);
    const cache = createProjectOrgCache({ projects: counting.store, clock });

    for (let i = 0; i < 5; i += 1) {
      expect(await cache.orgOf(project.projectId)).toBe(project.orgId);
    }
    expect(counting.reads()).toBe(1);
  });

  it("reads again once the entry has aged out", async () => {
    const stores = createInMemoryStores();
    const f = createFixtures();
    const project = makeProject(f, { orgId: f.ids.next("org") });
    await stores.projects.put(project);

    const counting = countingProjects(stores);
    const clock = createSteppingClock(0, DEFAULT_PROJECT_ORG_TTL_MS + 1);
    const cache = createProjectOrgCache({ projects: counting.store, clock });

    await cache.orgOf(project.projectId);
    await cache.orgOf(project.projectId);
    expect(counting.reads()).toBe(2);
  });

  /**
   * The hole this avoids: if "no such project" were cached, a project created in
   * one organisation would be invisible to the check for the whole TTL, and a
   * caller from any other organisation would sail past `enforce`.
   */
  it("never remembers a miss, so a project created after a miss is seen at once", async () => {
    const stores = createInMemoryStores();
    const f = createFixtures();
    const project = makeProject(f, { orgId: f.ids.next("org") });

    const clock = createSteppingClock(0, 0);
    const cache = createProjectOrgCache({ projects: stores.projects, clock });

    expect(await cache.orgOf(project.projectId)).toBeUndefined();
    await stores.projects.put(project);
    expect(await cache.orgOf(project.projectId)).toBe(project.orgId);
  });
});

describe("targetFrom", () => {
  it("prefers the path's node over the body's", () => {
    const target = targetFrom(
      { projectId: "p", nodeId: "from-path" },
      { executionNodeId: "from-body" },
    );
    expect(target).toEqual({ projectId: "p", nodeId: "from-path" });
  });

  it("falls back to the body's node for a route whose path names none", () => {
    expect(targetFrom({ runId: "r" }, { executionNodeId: "from-body" })).toEqual({
      runId: "r",
      nodeId: "from-body",
    });
  });

  it("leaves the node absent when neither names one, or the body is not an object", () => {
    for (const body of [undefined, null, "text", 7, { executionNodeId: 7 }]) {
      expect(targetFrom({ runId: "r" }, body)).toEqual({ runId: "r" });
    }
  });
});

describe("requestedNodeStatusFrom", () => {
  it("reads a string status and nothing else", () => {
    expect(requestedNodeStatusFrom({ status: "implemented" })).toBe("implemented");
    expect(requestedNodeStatusFrom({ status: 3 })).toBeUndefined();
    expect(requestedNodeStatusFrom({})).toBeUndefined();
    expect(requestedNodeStatusFrom(null)).toBeUndefined();
    expect(requestedNodeStatusFrom("implemented")).toBeUndefined();
  });
});

describe("enforce", () => {
  const world = async () => {
    const stores = createInMemoryStores();
    const f = createFixtures();
    const orgId = f.ids.next("org");
    const userId = nextUserId(f);
    await stores.memberships.put(makeMembership(userId, orgId));
    const project = makeProject(f, { orgId });
    await stores.projects.put(project);
    return {
      stores,
      f,
      orgId,
      userId,
      project,
      projectOrgs: createProjectOrgCache({
        projects: stores.projects,
        clock: createSteppingClock(0, 0),
      }),
    };
  };

  it("returns a complete user principal, organisation included", async () => {
    const w = await world();
    const principal = await enforce({
      principal: { kind: "user", userId: w.userId },
      operation: "project.get",
      params: { projectId: w.project.projectId },
      body: undefined,
      memberships: w.stores.memberships,
      nodes: w.stores.executionNodes,
      dispatches: w.stores.dispatches,
      programContracts: w.stores.programContracts,
      runs: w.stores.runs,
      scopedTokens: w.stores.scopedTokens,
      clock: createSteppingClock(0, 0),
      projectOrgs: w.projectOrgs,
    });
    expect(principal).toEqual({ kind: "user", userId: w.userId, orgId: w.orgId });
  });

  it("refuses a caller with no membership before it looks at the project", async () => {
    const w = await world();
    const stranger = nextUserId(w.f);
    await expect(
      enforce({
        principal: { kind: "user", userId: stranger },
        operation: "project.get",
        params: { projectId: w.project.projectId },
        body: undefined,
        memberships: w.stores.memberships,
        nodes: w.stores.executionNodes,
        dispatches: w.stores.dispatches,
        programContracts: w.stores.programContracts,
        runs: w.stores.runs,
        scopedTokens: w.stores.scopedTokens,
        clock: createSteppingClock(0, 0),
        projectOrgs: w.projectOrgs,
      }),
    ).rejects.toMatchObject({ status: 403, code: "no_membership" });
  });

  it("passes an execution principal straight to `authorize`, touching no store", async () => {
    const w = await world();
    const nodeId = w.f.ids.next("node");
    const principal = {
      kind: "execution" as const,
      projectId: w.f.scope.projectId,
      programId: w.f.scope.programId,
      runId: w.f.scope.runId,
      nodeId,
      agentId: w.f.ids.next("agent"),
      role: "worker" as const,
    };
    const unusable = {
      orgOf: async () => {
        throw new Error("an execution principal must not need the project cache");
      },
    };
    await expect(
      enforce({
        principal,
        operation: "run.get",
        params: {
          projectId: w.f.scope.projectId,
          programId: w.f.scope.programId,
          runId: w.f.scope.runId,
        },
        body: undefined,
        memberships: w.stores.memberships,
        nodes: w.stores.executionNodes,
        dispatches: w.stores.dispatches,
        programContracts: w.stores.programContracts,
        runs: w.stores.runs,
        scopedTokens: w.stores.scopedTokens,
        clock: createSteppingClock(0, 0),
        projectOrgs: unusable,
      }),
    ).resolves.toEqual(principal);
  });

  it("throws an HttpError, so every refusal reaches the client as a 403", async () => {
    const w = await world();
    const other = await world();
    const error = await enforce({
      principal: { kind: "user", userId: other.userId },
      operation: "project.get",
      params: { projectId: w.project.projectId },
      body: undefined,
      memberships: other.stores.memberships,
      nodes: other.stores.executionNodes,
      dispatches: other.stores.dispatches,
      programContracts: other.stores.programContracts,
      runs: other.stores.runs,
      scopedTokens: other.stores.scopedTokens,
      clock: createSteppingClock(0, 0),
      projectOrgs: w.projectOrgs,
    }).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 403, code: "wrong_org" });
  });
});

describe("enforce, for a scoped token (S-01)", () => {
  const NOW = Date.parse("2026-09-17T10:00:00.000Z");

  const world = async () => {
    const stores = createInMemoryStores();
    const f = createFixtures();
    const orgId = f.ids.next("org");
    const otherOrgId = f.ids.next("org");
    const granted = makeProject(f, { orgId });
    const ungranted = makeProject(f, { orgId, projectId: f.ids.next("proj") });
    const foreign = makeProject(f, { orgId: otherOrgId, projectId: f.ids.next("proj") });
    for (const project of [granted, ungranted, foreign]) await stores.projects.put(project);
    const record: ScopedToken = {
      schemaVersion: 1,
      tokenId: f.ids.next("tok"),
      orgId,
      name: "planner",
      role: "planner",
      projectIds: [granted.projectId, foreign.projectId],
      createdBy: { userId: nextUserId(f) },
      createdAt: new Date(NOW - 1000).toISOString(),
      expiresAt: new Date(NOW + 60_000).toISOString(),
    };
    await stores.scopedTokens.put(record);
    let reads = 0;
    const scopedTokens = {
      get: async (o: OrgId, t: ScopedTokenId) => {
        reads += 1;
        return stores.scopedTokens.get(o, t);
      },
    };
    const ask = (
      operation: Operation,
      projectId: string | undefined,
      token: { tokenId: ScopedTokenId; orgId: OrgId } = record,
      at = NOW,
    ) =>
      enforce({
        principal: { kind: "scoped", tokenId: token.tokenId, orgId: token.orgId },
        operation,
        params: projectId === undefined ? {} : { projectId },
        body: undefined,
        memberships: stores.memberships,
        nodes: stores.executionNodes,
        dispatches: stores.dispatches,
        programContracts: stores.programContracts,
        runs: stores.runs,
        scopedTokens,
        clock: createFixedClock(at),
        projectOrgs: createProjectOrgCache({
          projects: stores.projects,
          clock: createFixedClock(at),
        }),
      });
    return { stores, f, record, granted, ungranted, foreign, ask, reads: () => reads };
  };

  it("builds the principal from the record and allows a granted project", async () => {
    const w = await world();
    await expect(w.ask("project.get", w.granted.projectId)).resolves.toEqual({
      kind: "scoped",
      tokenId: w.record.tokenId,
      orgId: w.record.orgId,
      name: "planner",
      role: "planner",
    });
  });

  it("reads the record on every request, never from a cache", async () => {
    const w = await world();
    await w.ask("project.get", w.granted.projectId);
    await w.ask("project.get", w.granted.projectId);
    expect(w.reads()).toBe(2);
  });

  it("refuses a revoked record, at once, with 403", async () => {
    const w = await world();
    await w.ask("project.get", w.granted.projectId);
    await w.stores.scopedTokens.revoke(
      w.record.orgId,
      w.record.tokenId,
      new Date(NOW).toISOString(),
    );
    await expect(w.ask("project.get", w.granted.projectId)).rejects.toMatchObject({
      status: 403,
      code: "token_revoked",
    });
  });

  it("refuses an expired record, and treats the instant itself as expired", async () => {
    const w = await world();
    const expiry = Date.parse(w.record.expiresAt as string);
    await expect(w.ask("project.get", w.granted.projectId, w.record, expiry)).rejects.toMatchObject(
      {
        status: 403,
        code: "token_expired",
      },
    );
    await expect(
      w.ask("project.get", w.granted.projectId, w.record, expiry + 1),
    ).rejects.toMatchObject({
      status: 403,
      code: "token_expired",
    });
  });

  it("allows a record that never expires", async () => {
    const w = await world();
    await w.stores.scopedTokens.put({ ...w.record, tokenId: w.f.ids.next("tok"), expiresAt: null });
    const never = (await w.stores.scopedTokens.listByOrg(w.record.orgId)).find(
      (t) => t.expiresAt === null,
    ) as ScopedToken;
    await expect(
      w.ask("project.get", w.granted.projectId, never, NOW + 10 * 365 * 24 * 3600_000),
    ).resolves.toMatchObject({ kind: "scoped" });
  });

  it("refuses a token with no record, with 403", async () => {
    const w = await world();
    await expect(
      w.ask("project.get", w.granted.projectId, {
        tokenId: w.f.ids.next("tok"),
        orgId: w.record.orgId,
      }),
    ).rejects.toMatchObject({ status: 403, code: "token_not_found" });
  });

  it("refuses a project the record does not grant", async () => {
    const w = await world();
    await expect(w.ask("project.get", w.ungranted.projectId)).rejects.toMatchObject({
      status: 403,
      code: "scoped_out_of_scope",
    });
  });

  it("refuses a granted project that another organisation owns", async () => {
    const w = await world();
    await expect(w.ask("project.get", w.foreign.projectId)).rejects.toMatchObject({
      status: 403,
      code: "scoped_out_of_scope",
    });
  });

  it("does not find a record under another organisation", async () => {
    const w = await world();
    await expect(
      w.ask("project.get", w.granted.projectId, {
        tokenId: w.record.tokenId,
        orgId: w.foreign.orgId,
      }),
    ).rejects.toMatchObject({ status: 403, code: "token_not_found" });
  });

  it("refuses what the table forbids, and lets a token list and read itself", async () => {
    const w = await world();
    await expect(w.ask("program.ratify", w.granted.projectId)).rejects.toMatchObject({
      code: "scoped_forbidden_operation",
    });
    await expect(w.ask("program.start", w.granted.projectId)).rejects.toMatchObject({
      code: "scoped_forbidden_operation",
    });
    await expect(w.ask("scopedToken.create", undefined)).rejects.toMatchObject({
      code: "scoped_forbidden_operation",
    });
    await expect(w.ask("project.list", undefined)).resolves.toMatchObject({ kind: "scoped" });
    await expect(w.ask("scopedToken.getSelf", undefined)).resolves.toMatchObject({
      kind: "scoped",
    });
  });
});
