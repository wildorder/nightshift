import { afterEach, describe, expect, it } from "vitest";
import type { TestEnvironment } from "../testing/harness.js";
import {
  createFakeControlPlane,
  createTestEnvironment,
  DEFAULT_TEST_ORG,
  fakeIdToken,
  signIn,
  TEST_API,
  TEST_AUTH_DOMAIN,
  TEST_EMAIL,
  TEST_REFRESH_TOKEN,
  TEST_SUBJECT,
} from "../testing/harness.js";
import { whoami } from "./whoami.js";

const live: TestEnvironment[] = [];

afterEach(async () => {
  await Promise.all(live.splice(0).map((created) => created.cleanup()));
});

const project = {
  schemaVersion: 1,
  projectId: "proj_00000000000000000000000001",
  orgId: DEFAULT_TEST_ORG,
  name: "slice-demo",
  createdAt: "2026-09-15T12:00:00.000Z",
};

const prepare = async (
  options: Partial<Parameters<typeof createFakeControlPlane>[0]> = {},
): Promise<{ created: TestEnvironment; plane: ReturnType<typeof createFakeControlPlane> }> => {
  const plane = createFakeControlPlane({
    apiEndpoint: TEST_API,
    authDomain: TEST_AUTH_DOMAIN,
    claims: { sub: TEST_SUBJECT, email: TEST_EMAIL },
    ...options,
  });
  const created = await createTestEnvironment({ fetch: plane.fetch });
  live.push(created);
  await signIn(created.environment);
  return { created, plane };
};

describe("nightshift whoami", () => {
  it("reports the subject and email from a freshly minted ID token", async () => {
    const { created, plane } = await prepare();

    const result = await whoami(created.environment);

    expect(result.subject).toBe(TEST_SUBJECT);
    expect(result.email).toBe(TEST_EMAIL);
    // Fresh: the refresh grant ran, rather than a cached token being read.
    const exchange = plane.find("/oauth2/token");
    expect(plane.form(exchange as never).grant_type).toBe("refresh_token");
    expect(created.out.join("\n")).toContain(TEST_SUBJECT);
    expect(created.out.join("\n")).toContain(TEST_EMAIL);
  });

  it("sends the ID token as a bearer credential and never the refresh token", async () => {
    const { created, plane } = await prepare();

    await whoami(created.environment);

    const listing = plane.requests.find((request) => request.url.endsWith("/projects"));
    expect(listing?.headers.authorization).toMatch(/^Bearer ey/);
    // The refresh token goes to the token endpoint and nowhere else: never to
    // the control plane, and never to the terminal.
    const toControlPlane = plane.requests.filter((request) => request.url.startsWith(TEST_API));
    expect(JSON.stringify(toControlPlane)).not.toContain(TEST_REFRESH_TOKEN);
    expect(created.out.join("\n")).not.toContain(TEST_REFRESH_TOKEN);
  });

  it("asks the control plane for the org, and reports the one it resolved", async () => {
    const { created, plane } = await prepare({
      projects: { status: 200, body: JSON.stringify({ items: [project] }) },
    });

    const result = await whoami(created.environment);

    expect(plane.call("GET", "/projects")).toBeDefined();
    expect(result.org).toEqual({ ok: true, orgId: DEFAULT_TEST_ORG, projectCount: 1 });
    expect(created.out.join("\n")).toContain(DEFAULT_TEST_ORG);
  });

  it("says the resolution succeeded when the org simply owns no projects yet", async () => {
    const { created } = await prepare();

    const result = await whoami(created.environment);

    expect(result.org).toEqual({ ok: true, projectCount: 0 });
    expect(created.out.join("\n")).toContain("no projects yet");
  });

  it.each([
    ["no_membership", "the caller belongs to no organisation"],
    [
      "org_selection_required",
      "the caller belongs to several organisations; select one with custom:active_org",
    ],
  ])("prints the typed refusal %s verbatim", async (code, message) => {
    const { created } = await prepare({
      projects: { status: 403, body: JSON.stringify({ error: { code, message } }) },
    });

    const result = await whoami(created.environment);

    expect(result.org).toEqual({ ok: false, code, message });
    const printed = created.out.join("\n");
    expect(printed).toContain(code);
    // Verbatim: the control plane's own sentence, not a paraphrase of it.
    expect(printed).toContain(message);
  });

  it("reports the active-org claim when the token carries one", async () => {
    const { created } = await prepare({
      claims: {
        sub: TEST_SUBJECT,
        email: TEST_EMAIL,
        "custom:active_org": DEFAULT_TEST_ORG,
      },
    });

    const result = await whoami(created.environment);

    expect(result.activeOrgClaim).toBe(DEFAULT_TEST_ORG);
    expect(created.out.join("\n")).toContain(`custom:active_org ${DEFAULT_TEST_ORG}`);
  });

  it("refuses to guess when there is no session", async () => {
    const created = await createTestEnvironment();
    live.push(created);

    await expect(whoami(created.environment)).rejects.toThrow(/not signed in/);
  });
});

describe("nightshift whoami under a scoped token", () => {
  const record = {
    schemaVersion: 1,
    tokenId: "tok_00000000000000000000000001",
    orgId: DEFAULT_TEST_ORG,
    name: "planner-bot",
    role: "planner",
    projectIds: ["proj_00000000000000000000000001", "proj_00000000000000000000000002"],
    createdBy: { userId: "user-0001" },
    createdAt: "2026-09-15T12:00:00.000Z",
    expiresAt: null,
  };

  const scoped = async (token: Record<string, unknown>) => {
    const plane = createFakeControlPlane({
      apiEndpoint: TEST_API,
      authDomain: TEST_AUTH_DOMAIN,
      claims: {},
      overrides: [{ path: "/token", response: { status: 200, body: JSON.stringify(token) } }],
    });
    const created = await createTestEnvironment({ fetch: plane.fetch });
    live.push(created);
    const bearer = fakeIdToken({
      nightshift: { kind: "scoped", tokenId: "tok_claim", orgId: "org_claim" },
    });
    const environment = {
      ...created.environment,
      paths: {
        ...created.environment.paths,
        env: {
          ...created.environment.paths.env,
          NIGHTSHIFT_API_ENDPOINT: TEST_API,
          NIGHTSHIFT_API_TOKEN: bearer,
        },
      },
    };
    return { created, plane, environment };
  };

  it("prints the token's own record, not its claims, and no profile lines", async () => {
    const { created, plane, environment } = await scoped(record);

    const result = await whoami(environment);

    const text = created.out.join("\n");
    expect(text).toContain("kind scoped");
    expect(text).toContain("planner-bot");
    expect(text).toContain(record.tokenId);
    expect(text).toContain(DEFAULT_TEST_ORG);
    expect(text).toContain(record.projectIds[1]);
    expect(text).toContain("expires never");
    expect(text).not.toContain("tok_claim");
    expect(text).not.toMatch(/^(profile|session|email|subject) /m);
    expect(plane.calls.map((call) => call.path)).toEqual(["/token"]);
    expect(result.scopedToken?.name).toBe("planner-bot");
  });

  it("prints the expiry when there is one", async () => {
    const { created, environment } = await scoped({
      ...record,
      expiresAt: "2026-12-01T00:00:00.000Z",
    });
    await whoami(environment);
    expect(created.out.join("\n")).toContain("expires 2026-12-01T00:00:00.000Z");
  });
});
