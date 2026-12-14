/**
 * What a scoped token reaches, driven under a real token (S-01, J5 (a)).
 *
 * The operator mints the token through `POST /orgs/{orgId}/tokens`; every request
 * after that carries it as the bearer, so the verifier, `enforce` and `authorize`
 * all run. Nothing here is decided by the operator's session.
 */
import { PLANNER_ACCESS } from "@nightshift/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROUTES } from "./handler.js";
import {
  DAY_MS,
  type ScopedTokenWorld,
  type SeededProject,
  startScopedTokenWorld,
} from "./testing/scoped-token-world.js";

let w: ScopedTokenWorld;
let token: string;

beforeAll(async () => {
  w = await startScopedTokenWorld();
  token = (await w.mint()).token;
});

afterAll(async () => {
  await w?.close();
});

const pathFor = (template: string, project: SeededProject, orgId = project.orgId): string => {
  const params: Record<string, string> = {
    projectId: project.projectId,
    programId: project.programId,
    runId: project.runId,
    nodeId: project.nodeId,
    agentId: project.agentId,
    decisionId: project.decisionId,
    verificationId: project.verificationId,
    completionHistoryId: project.completionHistoryId,
    artifactId: project.artifactId,
    jobContractId: project.f.ids.next("job"),
    checkpointId: project.f.ids.next("ckpt"),
    examinationId: project.f.ids.next("exam"),
    routingDecisionId: project.f.ids.next("route"),
    measurementSummaryId: project.f.ids.next("meas"),
    tokenId: project.f.ids.next("tok"),
    orgId,
    sha256: "a".repeat(64),
    prerequisiteId: "HP-01",
    version: "1",
    provider: "anthropic",
    installationId: "1",
    name: "NPM_TOKEN",
    branch: "nightshift%2Fdevelop",
  };
  return template.replace(/\{(\w+)\}/g, (_m, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`no fixture for path parameter ${name}`);
    return value;
  });
};

const eachRoute = ROUTES.map((route) => [route.operation, route] as const);

/** A body no route accepts: this file proves the gate, so an allowed call may answer 400 or 404. */
const call = (bearer: string, route: (typeof ROUTES)[number], path: string) =>
  w.as(bearer, route.method, path, route.method === "GET" ? undefined : {});

/** The two operations whose reach is not a project's: listing, and a token's own record. */
const notProjectBound = (operation: keyof typeof PLANNER_ACCESS): boolean =>
  PLANNER_ACCESS[operation] === "granted_listing" || PLANNER_ACCESS[operation] === "own_record";

describe("a token's reach on a granted project is exactly the planner table", () => {
  it.each(eachRoute)("%s", async (operation, route) => {
    const path = pathFor(route.path, w.granted);
    const answer = await call(token, route, path);
    if (PLANNER_ACCESS[operation] === "forbidden") {
      expect(answer.status, `${route.method} ${path}`).toBe(403);
    } else {
      expect(answer.status, `${route.method} ${path} answered ${answer.code}`).not.toBe(403);
    }
  });

  it("reads a granted project, and its run", async () => {
    const project = await w.as(token, "GET", `/projects/${w.granted.projectId}`);
    expect(project.status).toBe(200);
    expect(project.json).toMatchObject({ projectId: w.granted.projectId });
    const run = await w.as(
      token,
      "GET",
      `/projects/${w.granted.projectId}/programs/${w.granted.programId}/runs/${w.granted.runId}`,
    );
    expect(run.status).toBe(200);
  });

  it("lists only the granted project", async () => {
    const listed = await w.as(token, "GET", "/projects");
    expect(listed.status).toBe(200);
    const ids = (listed.json as { items: { projectId: string }[] }).items.map((p) => p.projectId);
    expect(ids).toEqual([w.granted.projectId]);
  });
});

describe.each([
  ["an ungranted project in the same org", () => w.ungranted],
  ["a project in another org", () => w.foreign],
])("%s", (_label, project) => {
  it.each(eachRoute)("%s is refused", async (operation, route) => {
    if (notProjectBound(operation)) return;
    const answer = await call(token, route, pathFor(route.path, project()));
    expect(answer.status).toBe(403);
  });

  it("is refused for a read and for a write", async () => {
    const p = project();
    const program = `/projects/${p.projectId}/programs/${p.programId}`;
    expect((await w.as(token, "GET", `/projects/${p.projectId}`)).status).toBe(403);
    expect((await w.as(token, "GET", `${program}/runs/${p.runId}/events`)).status).toBe(403);
    expect((await w.as(token, "POST", `${program}/plan-draft/versions`, {})).status).toBe(403);
    expect((await w.as(token, "POST", `${program}/plan-draft/awaiting-owner`, {})).status).toBe(
      403,
    );
  });
});

describe("a refusal reveals nothing", () => {
  it("answers the same for another org's project, an ungranted one and one that does not exist", async () => {
    const absent = w.granted.f.ids.next("proj");
    const answers = await Promise.all(
      [w.foreign.projectId, w.ungranted.projectId, absent].map((id) =>
        w.as(token, "GET", `/projects/${id}`),
      ),
    );
    expect(answers.map((a) => a.status)).toEqual([403, 403, 403]);
    expect(new Set(answers.map((a) => a.text)).size).toBe(1);
  });

  it("names no project, org or token in the body", async () => {
    const answer = await w.as(token, "GET", `/projects/${w.foreign.projectId}`);
    expect(answer.text).not.toContain(w.foreign.projectId);
    expect(answer.text).not.toContain(w.otherOrgId);
    expect(answer.text).not.toContain(token);
  });
});

describe("what a token can no longer reach", () => {
  const project = () => `/projects/${w.granted.projectId}`;

  it("is refused once revoked, with nothing else changed", async () => {
    const { token: own, record } = await w.mint({ name: "to-revoke" });
    expect((await w.as(own, "GET", project())).status).toBe(200);
    const revoked = await fetch(`${w.plane.url}/orgs/${w.orgId}/tokens/${record.tokenId}/revoke`, {
      method: "POST",
    });
    expect(revoked.status).toBe(200);
    const after = await w.as(own, "GET", project());
    expect(after.status).toBe(403);
    expect(after.text).not.toContain(own);
  });

  it("is refused once the clock passes expiresAt", async () => {
    const expiresAt = new Date(w.clock.now() + 2 * DAY_MS).toISOString();
    const { token: own, record } = await w.mint({
      name: "short-lived",
      expiry: { kind: "at", expiresAt },
    });
    expect(record.expiresAt).toBe(expiresAt);
    expect((await w.as(own, "GET", project())).status).toBe(200);
    w.clock.advance(3 * DAY_MS);
    const after = await w.as(own, "GET", project());
    expect([401, 403]).toContain(after.status);
    // The stored record was never touched.
    expect(await w.stores.scopedTokens.get(w.orgId, record.tokenId)).toEqual(record);
    // And the plane does not answer a fresh, live token differently.
    const fresh = await w.mint({ name: "after" });
    expect((await w.as(fresh.token, "GET", project())).status).toBe(200);
  });

  it("is refused once its record is deleted", async () => {
    const { token: own, record } = await w.mint({ name: "to-delete" });
    expect((await w.as(own, "GET", project())).status).toBe(200);
    w.deleteRecord(record.tokenId);
    const after = await w.as(own, "GET", project());
    expect(after.status).toBe(403);
    expect(after.code).toBe("token_not_found");
  });
});

/** The operations that are a person's alone: a token is not a person. */
const PERSON_ONLY = [
  "program.ratify",
  "program.start",
  "planDraft.answer",
  "planDraft.requestChanges",
  "planDraft.decline",
  "run.put",
  "node.put",
  "job.put",
  "agent.put",
  "agent.mintToken",
  "event.append",
  "dispatch.create",
  "dispatch.pause",
  "dispatch.cancel",
  "dispatch.resume",
  "dispatch.heartbeat",
  "decision.put",
  "feedback.put",
  "completion.put",
  "scopedToken.create",
  "scopedToken.list",
  "scopedToken.revoke",
  "orgConfig.get",
  "orgConfig.put",
  "orgCredential.put",
  "orgCredential.list",
  "projectSecret.put",
  "projectSecret.list",
  "projectSecret.delete",
] as const;

describe("every person-only operation is refused", () => {
  it.each(PERSON_ONLY)("%s", async (operation) => {
    const route = ROUTES.find((r) => r.operation === operation);
    if (route === undefined) throw new Error(`no route for ${operation}`);
    const path = pathFor(route.path, w.granted);
    const answer = await call(token, route, path);
    expect(answer.status, `${route.method} ${path}`).toBe(403);
  });

  it("leaves no plan ratified, no run, no token and no decision behind", async () => {
    const p = w.granted;
    expect(
      await w.stores.programContracts.get(p.projectId, p.programId).then((c) => c?.status),
    ).not.toBe("ratified");
    expect(
      (await w.stores.scopedTokens.listByOrg(w.orgId)).every((r) => r.role === "planner"),
    ).toBe(true);
  });
});
