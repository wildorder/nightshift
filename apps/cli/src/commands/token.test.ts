import type { ScopedToken } from "@nightshift/contracts";
import type { ControlPlaneRequest } from "@nightshift/persistence/http";
import { describe, expect, it, vi } from "vitest";
import type { CliEnvironment } from "../environment.js";
import { UsageError } from "../failures.js";
import { parseExpires, tokenCreate, tokenList, tokenRevoke } from "./token.js";

const ORG = "org_00000000000000000000000001";
const PROJECT = "proj_00000000000000000000000001";
const NOW = Date.parse("2026-12-10T00:00:00.000Z");

const record = (
  over: Partial<Omit<ScopedToken, "tokenId">> & { tokenId: string; name: string },
): ScopedToken =>
  ({
    schemaVersion: 1,
    orgId: ORG,
    role: "planner",
    projectIds: [PROJECT],
    createdBy: { userId: "sub-0001" },
    createdAt: "2026-12-01T00:00:00.000Z",
    expiresAt: null,
    ...over,
  }) as ScopedToken;

const state = vi.hoisted(() => ({
  requests: [] as ControlPlaneRequest[],
  respond: (_r: ControlPlaneRequest): { status: number; body: unknown } => ({
    status: 500,
    body: {},
  }),
}));

vi.mock("../session.js", () => ({
  openSession: async () => ({
    transport: async (r: ControlPlaneRequest) => {
      state.requests.push(r);
      return state.respond(r);
    },
  }),
}));

const environment = () => {
  const out: string[] = [];
  const err: string[] = [];
  const env = {
    out: (l: string) => out.push(l),
    err: (l: string) => err.push(l),
    clock: { now: () => NOW },
  };
  return { env: env as unknown as CliEnvironment, out, err };
};

const first = (): ControlPlaneRequest => {
  const r = state.requests[0];
  if (r === undefined) throw new Error("no request");
  return r;
};

describe("parseExpires", () => {
  it("maps never, days and hours, and leaves absent to the plane", () => {
    expect(parseExpires(undefined, NOW)).toBeUndefined();
    expect(parseExpires("never", NOW)).toEqual({ kind: "never" });
    expect(parseExpires("30d", NOW)).toEqual({ kind: "at", expiresAt: "2027-01-09T00:00:00.000Z" });
    expect(parseExpires("12h", NOW)).toEqual({ kind: "at", expiresAt: "2026-12-10T12:00:00.000Z" });
  });

  it.each(["", "0d", "-1d", "3w", "d", "1.5d", "forever"])("refuses %j", (value) => {
    expect(() => parseExpires(value, NOW)).toThrow(UsageError);
  });
});

describe("nightshift token create", () => {
  const created = () => {
    state.requests = [];
    state.respond = (r) => ({
      status: 201,
      body: {
        token: "nst_secret",
        record: record({
          tokenId: "tok_00000000000000000000000001",
          name: "ci",
          projectIds: (r.body as { projectIds: never[] }).projectIds,
        }),
      },
    });
  };

  it("writes the secret alone to stdout and the rest to stderr", async () => {
    created();
    const { env, out, err } = environment();
    expect(await tokenCreate(env, { name: "ci", projects: PROJECT, org: ORG })).toBe(0);
    expect(out).toEqual(["nst_secret"]);
    const said = err.join("\n");
    expect(said).toContain("ci");
    expect(said).toContain("tok_00000000000000000000000001");
    expect(said).toContain(PROJECT);
    expect(said).toContain("will not be shown again");
    expect(said).not.toContain("nst_secret");
    expect(first().method).toBe("POST");
    expect(first().body).toEqual({ name: "ci", projectIds: [PROJECT], role: "planner" });
  });

  it("sends never and an absolute expiry", async () => {
    created();
    await tokenCreate(environment().env, {
      name: "ci",
      projects: PROJECT,
      org: ORG,
      expires: "never",
    });
    expect((first().body as { expiry: unknown }).expiry).toEqual({ kind: "never" });
    created();
    await tokenCreate(environment().env, {
      name: "ci",
      projects: PROJECT,
      org: ORG,
      expires: "30d",
    });
    expect((first().body as { expiry: unknown }).expiry).toEqual({
      kind: "at",
      expiresAt: "2027-01-09T00:00:00.000Z",
    });
  });

  it("refuses a malformed expiry or project before any request", async () => {
    created();
    const { env } = environment();
    await expect(
      tokenCreate(env, { name: "ci", projects: PROJECT, org: ORG, expires: "soon" }),
    ).rejects.toThrow(UsageError);
    await expect(tokenCreate(env, { name: "ci", projects: "nope", org: ORG })).rejects.toThrow(
      UsageError,
    );
    expect(state.requests).toEqual([]);
  });
});

describe("nightshift token list and revoke", () => {
  const A = "tok_00000000000000000000000001";
  const B = "tok_00000000000000000000000002";
  const C = "tok_00000000000000000000000003";
  const seed = (tokens: ScopedToken[]) => {
    state.requests = [];
    state.respond = (r) =>
      r.method === "GET"
        ? { status: 200, body: { tokens } }
        : {
            status: 200,
            body: { ...record({ tokenId: A, name: "x" }), revokedAt: "2026-12-10T00:00:00.000Z" },
          };
  };

  it("lists name, id, projects, expiry, created and state", async () => {
    seed([
      record({ tokenId: A, name: "ci" }),
      record({ tokenId: B, name: "old", revokedAt: "2026-12-02T00:00:00.000Z" }),
      record({ tokenId: C, name: "lapsed", expiresAt: "2026-12-05T00:00:00.000Z" }),
    ]);
    const { env, out } = environment();
    expect(await tokenList(env, { org: ORG })).toBe(0);
    expect(out[0]).toContain("ci");
    expect(out[0]).toContain("expires=never");
    expect(out[0]).toContain("live");
    expect(out[1]).toContain("revoked");
    expect(out[2]).toContain("expired");
  });

  it("revokes by name and by id", async () => {
    seed([record({ tokenId: A, name: "ci" })]);
    await tokenRevoke(environment().env, "ci", { org: ORG });
    expect(state.requests[1]?.path).toContain(A);
    seed([record({ tokenId: A, name: "ci" })]);
    await tokenRevoke(environment().env, A, { org: ORG });
    expect(state.requests[1]?.path).toContain(A);
  });

  it("names the candidates when nothing or more than one matches", async () => {
    seed([record({ tokenId: A, name: "ci" }), record({ tokenId: B, name: "ci" })]);
    await expect(tokenRevoke(environment().env, "ci", { org: ORG })).rejects.toThrow(A);
    await expect(tokenRevoke(environment().env, "zzz", { org: ORG })).rejects.toThrow(
      /live tokens/,
    );
    seed([record({ tokenId: A, name: "ci", revokedAt: "2026-12-02T00:00:00.000Z" })]);
    await expect(tokenRevoke(environment().env, "ci", { org: ORG })).rejects.toThrow(UsageError);
    expect(state.requests.every((r) => r.method === "GET")).toBe(true);
  });
});
