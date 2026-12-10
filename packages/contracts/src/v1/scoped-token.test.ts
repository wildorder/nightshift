import { describe, expect, it } from "vitest";
import { EXAMPLE_IDS } from "./examples.js";
import { IDENTITY_EXAMPLES } from "./identity-registry.js";
import {
  EXECUTION_TOKEN_AUDIENCE,
  ExecutionTokenClaimsSchema,
  PrincipalSchema,
  ScopedPrincipalSchema,
  ScopedTokenClaimsSchema,
} from "./principal.js";
import {
  CreateScopedTokenRequestSchema,
  CreateScopedTokenResponseSchema,
  ScopedTokenSchema,
} from "./scoped-token.js";

const scoped = {
  iss: "https://api.example.dev",
  sub: EXAMPLE_IDS.scopedTokenId,
  aud: EXECUTION_TOKEN_AUDIENCE,
  nightshift: { kind: "scoped", tokenId: EXAMPLE_IDS.scopedTokenId, orgId: EXAMPLE_IDS.orgId },
  iat: 1,
};
const execution = {
  iss: "https://api.example.dev",
  sub: EXAMPLE_IDS.workerAgentId,
  aud: EXECUTION_TOKEN_AUDIENCE,
  nightshift: {
    kind: "execution",
    projectId: EXAMPLE_IDS.projectId,
    programId: EXAMPLE_IDS.programId,
    runId: EXAMPLE_IDS.runId,
    nodeId: EXAMPLE_IDS.jobNodeId,
    agentId: EXAMPLE_IDS.workerAgentId,
    role: "worker",
  },
  iat: 1,
  exp: 2,
};

describe("scoped token claims", () => {
  it("accepts claims with or without exp", () => {
    expect(ScopedTokenClaimsSchema.safeParse(scoped).success).toBe(true);
    expect(ScopedTokenClaimsSchema.safeParse({ ...scoped, exp: 5 }).success).toBe(true);
  });
  it("rejects unknown keys, at either level", () => {
    expect(ScopedTokenClaimsSchema.safeParse({ ...scoped, extra: 1 }).success).toBe(false);
    const nested = { ...scoped, nightshift: { ...scoped.nightshift, projects: [] } };
    expect(ScopedTokenClaimsSchema.safeParse(nested).success).toBe(false);
  });
  it("and an execution token's claims fail it, and vice versa", () => {
    expect(ScopedTokenClaimsSchema.safeParse(execution).success).toBe(false);
    expect(ExecutionTokenClaimsSchema.safeParse(scoped).success).toBe(false);
    expect(ExecutionTokenClaimsSchema.safeParse(execution).success).toBe(true);
  });
});

describe("scoped token records", () => {
  it("accepts the example, and refuses empty projects", () => {
    const ex = IDENTITY_EXAMPLES.ScopedToken as Record<string, unknown>;
    expect(ScopedTokenSchema.safeParse(ex).success).toBe(true);
    expect(ScopedTokenSchema.safeParse({ ...ex, projectIds: [] }).success).toBe(false);
    expect(ScopedTokenSchema.safeParse({ ...ex, expiresAt: null }).success).toBe(true);
  });
  it("takes an absolute expiry, never, or nothing", () => {
    const base = { name: "n", projectIds: [EXAMPLE_IDS.projectId], role: "planner" };
    const ok = (expiry?: unknown) =>
      CreateScopedTokenRequestSchema.safeParse({ ...base, expiry }).success;
    expect(ok()).toBe(true);
    expect(ok({ kind: "never" })).toBe(true);
    expect(ok({ kind: "at", expiresAt: "2027-01-01T00:00:00.000Z" })).toBe(true);
    expect(ok({ kind: "at" })).toBe(false);
  });
  it("only the create response carries a secret, and the principal joins the Principal union", () => {
    const ex = IDENTITY_EXAMPLES.ScopedToken;
    expect(CreateScopedTokenResponseSchema.safeParse({ token: "s", record: ex }).success).toBe(
      true,
    );
    expect(ScopedTokenSchema.safeParse({ ...(ex as object), token: "s" }).success).toBe(false);
    const p = {
      kind: "scoped",
      tokenId: EXAMPLE_IDS.scopedTokenId,
      orgId: EXAMPLE_IDS.orgId,
      name: "a",
      role: "planner",
    };
    expect(ScopedPrincipalSchema.safeParse(p).success).toBe(true);
    expect(PrincipalSchema.safeParse(p).success).toBe(true);
  });
});
