/**
 * Scoped tokens through the handler (S-01): create, list, revoke, self.
 *
 * The secret is returned once and by no other route; an org's projects are told
 * apart from another's by nothing a caller can see.
 */
import { generateKeyPairSync, sign as signWith } from "node:crypto";
import {
  CreateScopedTokenResponseSchema,
  DEFAULT_SCOPED_TOKEN_LIFETIME_DAYS,
  type ScopedToken,
} from "@nightshift/contracts";
import {
  createFixedClock,
  createFixtures,
  makeMembership,
  makeProject,
  nextUserId,
} from "@nightshift/core";
import { createInMemoryStores } from "@nightshift/persistence/memory";
import { describe, expect, it } from "vitest";
import type { RequestPrincipal } from "../auth/principal.js";
import { handleRequest } from "../handler.js";
import type { ApiDeps, ApiResponse } from "../http.js";
import { splitToken } from "../tokens/jwt.js";
import { verifyScopedToken } from "../tokens/verify.js";

const NOW = Date.parse("2026-09-17T10:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const ISSUER = "https://api.dev.nightshift.wildorder.dev";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

const setup = async () => {
  const stores = createInMemoryStores();
  const f = createFixtures();
  const orgId = f.ids.next("org");
  const otherOrgId = f.ids.next("org");
  const userId = nextUserId(f);
  await stores.memberships.put(makeMembership(userId, orgId));
  const other = nextUserId(f);
  await stores.memberships.put(makeMembership(other, otherOrgId));
  const own = makeProject(f, { orgId });
  const own2 = makeProject(f, { orgId, projectId: f.ids.next("proj") });
  const foreign = makeProject(f, { orgId: otherOrgId, projectId: f.ids.next("proj") });
  for (const project of [own, own2, foreign]) await stores.projects.put(project);

  const deps: ApiDeps = {
    stores,
    clock: createFixedClock(NOW),
    tokens: {
      issuer: ISSUER,
      signer: { sign: async (input) => signWith("sha256", input, privateKey) },
    },
  };
  const person: RequestPrincipal = { kind: "user", userId };
  const call = (
    principal: RequestPrincipal,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<ApiResponse> => handleRequest(deps, { method, path, query: {}, body, principal });
  const create = (body: unknown, as: RequestPrincipal = person) =>
    call(as, "POST", `/orgs/${orgId}/tokens`, body);
  return { stores, deps, orgId, otherOrgId, person, own, own2, foreign, call, create, f, other };
};

const code = (response: ApiResponse): string =>
  (response.body as { error: { code: string } }).error.code;

const mintOne = async (w: Awaited<ReturnType<typeof setup>>, extra: object = {}) => {
  const response = await w.create({
    name: "planner",
    projectIds: [w.own.projectId],
    role: "planner",
    ...extra,
  });
  expect(response.status).toBe(201);
  return CreateScopedTokenResponseSchema.parse(response.body);
};

const asToken = (record: ScopedToken): RequestPrincipal => ({
  kind: "scoped",
  tokenId: record.tokenId,
  orgId: record.orgId,
});

describe("POST /orgs/{orgId}/tokens", () => {
  it("answers { token, record } with expiry 90 days out by default", async () => {
    const w = await setup();
    const { token, record } = await mintOne(w);
    expect(record.expiresAt).toBe(
      new Date(NOW + DEFAULT_SCOPED_TOKEN_LIFETIME_DAYS * DAY).toISOString(),
    );
    expect(record).toMatchObject({ orgId: w.orgId, name: "planner", role: "planner" });
    expect(record.createdBy).toEqual({ userId: (w.person as { userId: string }).userId });
    expect(await w.stores.scopedTokens.get(w.orgId, record.tokenId)).toEqual(record);

    const verified = verifyScopedToken(token, { publicKey, issuer: ISSUER, now: NOW });
    expect(verified).toMatchObject({
      ok: true,
      principal: { kind: "scoped", tokenId: record.tokenId, orgId: w.orgId },
    });
    // The JWT's exp mirrors the record's expiresAt.
    const exp = ((splitToken(token) as { payload: unknown }).payload as { exp?: number }).exp;
    expect(exp).toBe(Math.floor(Date.parse(record.expiresAt as string) / 1000));
  });

  it("gives a null expiry, and no exp claim, for never", async () => {
    const w = await setup();
    const { token, record } = await mintOne(w, { expiry: { kind: "never" } });
    expect(record.expiresAt).toBeNull();
    expect((splitToken(token) as { payload: unknown }).payload).not.toHaveProperty("exp");
  });

  it("takes an explicit future expiry and refuses one in the past", async () => {
    const w = await setup();
    const at = new Date(NOW + 5 * DAY).toISOString();
    expect((await mintOne(w, { expiry: { kind: "at", expiresAt: at } })).record.expiresAt).toBe(at);
    const past = await w.create({
      name: "x",
      projectIds: [w.own.projectId],
      role: "planner",
      expiry: { kind: "at", expiresAt: new Date(NOW - DAY).toISOString() },
    });
    expect(past.status).toBe(422);
  });

  it("answers the same 422 body for an unknown project and another org's project", async () => {
    const w = await setup();
    const unknown = await w.create({
      name: "x",
      projectIds: [w.f.ids.next("proj")],
      role: "planner",
    });
    const elsewhere = await w.create({
      name: "x",
      projectIds: [w.foreign.projectId],
      role: "planner",
    });
    expect(unknown.status).toBe(422);
    expect(elsewhere.status).toBe(422);
    expect(JSON.stringify(elsewhere.body)).toBe(JSON.stringify(unknown.body));
    expect(JSON.stringify(elsewhere.body)).not.toContain(w.foreign.projectId);
    expect(await w.stores.scopedTokens.listByOrg(w.orgId)).toEqual([]);
  });

  it("refuses a body that is not a CreateScopedTokenRequest", async () => {
    const w = await setup();
    expect((await w.create({ name: "x", projectIds: [], role: "planner" })).status).toBe(400);
    expect(
      (await w.create({ name: "x", projectIds: [w.own.projectId], role: "root" })).status,
    ).toBe(400);
  });

  it("is a person's alone, and only within their own org", async () => {
    const w = await setup();
    const { record } = await mintOne(w);
    const body = { name: "x", projectIds: [w.own.projectId], role: "planner" };
    // A token never mints a token.
    const byToken = await w.create(body, asToken(record));
    expect(byToken.status).toBe(403);
    expect(code(byToken)).toBe("scoped_forbidden_operation");
    // Another org's person is refused for this org.
    expect((await w.create(body, { kind: "user", userId: w.other as never })).status).toBe(403);
  });
});

describe("the secret", () => {
  it("is returned by create and by no other route", async () => {
    const w = await setup();
    const { token, record } = await mintOne(w);
    const list = await w.call(w.person, "GET", `/orgs/${w.orgId}/tokens`);
    const revoke = await w.call(
      w.person,
      "POST",
      `/orgs/${w.orgId}/tokens/${record.tokenId}/revoke`,
    );
    const self = await w.call(asToken(record), "GET", "/token");
    const live = await mintOne(w);
    const liveSelf = await w.call(asToken(live.record), "GET", "/token");
    for (const response of [list, revoke, self, liveSelf]) {
      expect(JSON.stringify(response.body)).not.toContain(token);
      expect(JSON.stringify(response.body)).not.toContain(live.token);
      expect(JSON.stringify(response.body)).not.toContain('"token"');
    }
    // Nor is it stored.
    expect(JSON.stringify(await w.stores.scopedTokens.listByOrg(w.orgId))).not.toContain(token);
  });
});

describe("list, revoke, self", () => {
  it("lists the org's records, revoked ones included, to a person only", async () => {
    const w = await setup();
    const a = await mintOne(w);
    const b = await mintOne(w);
    await w.call(w.person, "POST", `/orgs/${w.orgId}/tokens/${a.record.tokenId}/revoke`);
    const list = await w.call(w.person, "GET", `/orgs/${w.orgId}/tokens`);
    expect(list.status).toBe(200);
    const tokens = (list.body as { tokens: ScopedToken[] }).tokens;
    expect(tokens.map((t) => t.tokenId).sort()).toEqual(
      [a.record.tokenId, b.record.tokenId].sort(),
    );
    expect(tokens.find((t) => t.tokenId === a.record.tokenId)?.revokedAt).toBe(
      new Date(NOW).toISOString(),
    );
    expect((await w.call(asToken(b.record), "GET", `/orgs/${w.orgId}/tokens`)).status).toBe(403);
  });

  it("revokes, idempotently, and answers 404 for a token that is not the org's", async () => {
    const w = await setup();
    const { record } = await mintOne(w);
    const path = `/orgs/${w.orgId}/tokens/${record.tokenId}/revoke`;
    const first = await w.call(w.person, "POST", path);
    expect(first.status).toBe(200);
    expect((await w.call(w.person, "POST", path)).body).toEqual(first.body);
    const missing = await w.call(
      w.person,
      "POST",
      `/orgs/${w.orgId}/tokens/${w.f.ids.next("tok")}/revoke`,
    );
    expect(missing.status).toBe(404);
    expect((await w.call(asToken(record), "POST", path)).status).toBe(403);
  });

  it("lets a token read its own record, until it is revoked", async () => {
    const w = await setup();
    const { record } = await mintOne(w);
    const self = await w.call(asToken(record), "GET", "/token");
    expect(self.status).toBe(200);
    expect(self.body).toEqual(record);
    await w.call(w.person, "POST", `/orgs/${w.orgId}/tokens/${record.tokenId}/revoke`);
    const after = await w.call(asToken(record), "GET", "/token");
    expect(after.status).toBe(403);
    expect(code(after)).toBe("token_revoked");
  });

  it("refuses a person at GET /token", async () => {
    const w = await setup();
    expect((await w.call(w.person, "GET", "/token")).status).toBe(403);
  });
});

describe("project.list under a token", () => {
  it("returns only the granted projects that still belong to the token's org", async () => {
    const w = await setup();
    const { record } = await mintOne(w, {});
    const listed = await w.call(asToken(record), "GET", "/projects");
    expect(listed.status).toBe(200);
    expect(
      (listed.body as { items: { projectId: string }[] }).items.map((p) => p.projectId),
    ).toEqual([w.own.projectId]);
    // The other project in the same org is not granted, so not listed or readable.
    expect((await w.call(asToken(record), "GET", `/projects/${w.own2.projectId}`)).status).toBe(
      403,
    );
    expect((await w.call(asToken(record), "GET", `/projects/${w.own.projectId}`)).status).toBe(200);
    expect((await w.call(asToken(record), "GET", `/projects/${w.foreign.projectId}`)).status).toBe(
      403,
    );
  });

  it("drops a granted project that has left the org", async () => {
    const w = await setup();
    const { record } = await mintOne(w, {});
    const moved: ScopedToken = { ...record, projectIds: [w.own.projectId, w.foreign.projectId] };
    await w.stores.scopedTokens.put({ ...moved, tokenId: w.f.ids.next("tok") });
    const sneaky = (await w.stores.scopedTokens.listByOrg(w.orgId)).find(
      (t) => t.projectIds.length === 2,
    ) as ScopedToken;
    const listed = await w.call(asToken(sneaky), "GET", "/projects");
    expect(
      (listed.body as { items: { projectId: string }[] }).items.map((p) => p.projectId),
    ).toEqual([w.own.projectId]);
  });
});
