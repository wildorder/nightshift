/**
 * The http scoped-token client against the production handler (S-01): a person
 * issues, lists and revokes; the token reads itself until it is revoked.
 */
import type { OrgId } from "@nightshift/contracts";
import {
  createFixedClock,
  createFixtures,
  type Fixtures,
  makeMembership,
  makeProject,
  nextUserId,
  rejectionOf,
} from "@nightshift/core";
import {
  ControlPlaneError,
  createFetchTransport,
  createHttpScopedTokens,
  type ScopedTokensClient,
  staticTokenProvider,
} from "@nightshift/persistence/http";
import { createInMemoryStores } from "@nightshift/persistence/memory";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  encodeTestPrincipal,
  type LocalControlPlane,
  startLocalControlPlane,
} from "./testing/local-control-plane.js";

const NOW = "2026-09-21T12:00:00.000Z";

let plane: LocalControlPlane;
let person: ScopedTokensClient;
let f: Fixtures;
let orgId: OrgId;
let projectId: ReturnType<typeof makeProject>["projectId"];

beforeEach(async () => {
  const backing = createInMemoryStores();
  f = createFixtures();
  const subject = nextUserId(f);
  orgId = f.ids.next("org");
  await backing.memberships.put(makeMembership(subject, orgId));
  plane = await startLocalControlPlane({
    stores: backing,
    principal: { kind: "user", userId: subject, activeOrg: orgId },
    clock: createFixedClock(Date.parse(NOW)),
  });
  const project = makeProject(f, { orgId });
  projectId = project.projectId;
  await backing.projects.put(project);
  person = createHttpScopedTokens({
    transport: createFetchTransport({
      endpoint: plane.url,
      tokens: staticTokenProvider("ignored-by-the-local-plane"),
    }),
  });
});

afterEach(async () => {
  await plane.close();
});

describe("the http scoped-token client", () => {
  it("creates, lists, reads itself, revokes, and is refused once revoked", async () => {
    const { token, record } = await person.create(orgId, {
      name: "outside planner",
      projectIds: [projectId],
      role: "planner",
    });
    expect(token.length).toBeGreaterThan(0);
    expect(record.projectIds).toEqual([projectId]);

    const listed = await person.list(orgId);
    expect(listed).toEqual([record]);
    expect(JSON.stringify(listed)).not.toContain(token);

    const asToken = createHttpScopedTokens({
      transport: createFetchTransport({
        endpoint: plane.url,
        tokens: staticTokenProvider(
          encodeTestPrincipal({ kind: "scoped", tokenId: record.tokenId, orgId }),
        ),
      }),
    });
    expect(await asToken.self()).toEqual(record);

    const revoked = await person.revoke(orgId, record.tokenId);
    expect(revoked.revokedAt).toBeDefined();
    expect((await person.list(orgId))[0]?.revokedAt).toBe(revoked.revokedAt);

    const refused = await rejectionOf(asToken.self());
    expect(refused).toBeInstanceOf(ControlPlaneError);
    expect([401, 403]).toContain((refused as ControlPlaneError).status);
  });

  it("refuses a token that tries to issue another", async () => {
    const { record } = await person.create(orgId, {
      name: "n",
      projectIds: [projectId],
      role: "planner",
    });
    const asToken = createHttpScopedTokens({
      transport: createFetchTransport({
        endpoint: plane.url,
        tokens: staticTokenProvider(
          encodeTestPrincipal({ kind: "scoped", tokenId: record.tokenId, orgId }),
        ),
      }),
    });
    const refused = await rejectionOf(asToken.list(orgId));
    expect(refused).toBeInstanceOf(ControlPlaneError);
  });
});
