import { createFixtures, makeProgramContract, PlanDraftError } from "@nightshift/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliEnvironment } from "../environment.js";
import type { Session } from "../session.js";

const planning = {
  getVersion: vi.fn(),
  getDraft: vi.fn(),
  putVersion: vi.fn(),
  ratifyVersion: vi.fn(),
  markAwaitingOwner: vi.fn(),
};
let hostedStage: string | undefined;

vi.mock("@nightshift/persistence/http", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@nightshift/persistence/http")>()),
  createHttpPlanning: () => planning,
}));
vi.mock("../session.js", () => ({
  openSession: async () => ({
    endpoint: "https://x.invalid",
    ...(hostedStage === undefined ? {} : { hostedStage }),
    transport: async () => ({ status: 500, body: {} }),
    stores: {},
  }),
}));

const { planRatify, planReady, planShow, ratifyVersionOf } = await import("./plan.js");

const PROJECT = "proj_00000000000000000000000001";
const PROGRAM = "prog_00000000000000000000000001";
const scope = { projectId: PROJECT, programId: PROGRAM };

const version = (n: number, author: unknown, hash = `hash${n}`) => ({
  version: {
    version: n,
    author,
    act: { kind: "put" },
    createdAt: "2026-12-01T10:00:00.000Z",
    planHash: hash,
  },
  check: { ready: true, reasons: [] },
});
const person = { kind: "user", id: "user_1" };
const token = { kind: "scoped", id: "tok_1", name: "ci-agent" };

const environment = (): { env: CliEnvironment; out: string[]; err: string[] } => {
  const out: string[] = [];
  const err: string[] = [];
  const env = { out: (l: string) => out.push(l), err: (l: string) => err.push(l), cwd: "/tmp" };
  return { env: env as unknown as CliEnvironment, out, err };
};

const held = (latest: number, author: unknown, others: Record<number, unknown> = {}) => {
  planning.getVersion.mockImplementation(async (_s: unknown, n?: number) =>
    n === undefined || n === latest ? version(latest, author) : others[n],
  );
  planning.getDraft.mockResolvedValue({ latestVersion: latest, state: "open", acts: [] });
};

const options = { id: PROGRAM, project: PROJECT };
const ratified = {
  programId: PROGRAM,
  planHash: "h",
  planDocument: { uri: "u", sizeBytes: 1, sha256: "s" },
};

beforeEach(() => {
  vi.clearAllMocks();
  hostedStage = undefined;
  planning.ratifyVersion.mockResolvedValue(ratified);
});

describe("plan ratify", () => {
  it("refuses a token-written latest version without --version, writing nothing", async () => {
    held(3, token);
    const { env, err } = environment();
    expect(await planRatify(env, options)).toBe(1);
    expect(planning.ratifyVersion).not.toHaveBeenCalled();
    expect(planning.putVersion).not.toHaveBeenCalled();
    const said = err.join("\n");
    expect(said).toContain("version 3");
    expect(said).toContain("ci-agent");
    expect(said).toContain("2026-12-01T10:00:00.000Z");
    expect(said).toContain(`nightshift plan ratify ${PROGRAM} --version 3`);
  });

  it("ratifies a person-authored latest version with no flag", async () => {
    held(3, person);
    const { env } = environment();
    expect(await planRatify(env, options)).toBe(0);
    expect(planning.ratifyVersion).toHaveBeenCalledWith(scope, "hash3");
  });

  it("ratifies a token-written latest version when --version names it", async () => {
    held(3, token);
    const { env } = environment();
    expect(await planRatify(env, { ...options, version: 3 })).toBe(0);
    expect(planning.ratifyVersion).toHaveBeenCalledWith(scope, "hash3");
  });

  it("ratifies an older version's hash and prints the plane's not_latest_version legibly", async () => {
    held(3, token, { 2: version(2, person) });
    planning.ratifyVersion.mockRejectedValue(
      new PlanDraftError("not_latest_version", "plan hash hash2 is not the latest version's"),
    );
    const { env, err } = environment();
    expect(await planRatify(env, { ...options, version: 2 })).toBe(1);
    expect(planning.ratifyVersion).toHaveBeenCalledWith(scope, "hash2");
    expect(err.join("\n")).toContain("version 2");
    expect(err.join("\n")).toContain("the plane holds version 3");
  });

  it("calls an unknown version a usage error", async () => {
    held(3, person);
    await expect(planRatify(environment().env, { ...options, version: 9 })).rejects.toThrow(
      /no version 9/,
    );
  });
});

const source: Parameters<typeof ratifyVersionOf>[2] = {
  id: "p1",
  scope: scope as never,
  directory: "docs/programs/p1",
  contract: makeProgramContract(createFixtures()),
  planText: "plan",
};

describe("run's ratification", () => {
  // The running plan's hash is the hash of `source`; make the latest equal it by
  // pointing planHash at whatever planHash() computes: here, differ on purpose.
  it("refuses a token-written latest version without --version: nothing written", async () => {
    held(3, token);
    const { env, err } = environment();
    expect(await ratifyVersionOf(env, {} as Session, source)).toBeUndefined();
    expect(planning.putVersion).not.toHaveBeenCalled();
    expect(planning.ratifyVersion).not.toHaveBeenCalled();
    expect(err.join("\n")).toContain(`nightshift run p1 --version 3`);
    expect(err.join("\n")).toContain("ci-agent");
  });

  it("with --version equal to the latest, writes the config version and ratifies the written one", async () => {
    let latestAuthor: unknown = token;
    let latestN = 3;
    planning.getVersion.mockImplementation(async (_s: unknown, n?: number) =>
      n === undefined || n === latestN ? version(latestN, latestAuthor) : undefined,
    );
    planning.putVersion.mockImplementation(async () => {
      latestN = 4;
      latestAuthor = person;
      return { version: { version: 4 } };
    });
    const { env } = environment();
    expect(await ratifyVersionOf(env, {} as Session, source, { version: 3 })).toBe(ratified);
    expect(planning.putVersion).toHaveBeenCalledOnce();
    expect(planning.ratifyVersion).toHaveBeenCalledWith(scope, "hash4");
  });

  it("ratifies the version it wrote, never a token version that landed after the put", async () => {
    let written = false;
    planning.getVersion.mockImplementation(async (_s: unknown, n?: number) => {
      if (n === undefined) return written ? version(5, token) : version(3, token);
      if (n === 3) return version(3, token);
      if (n === 4 && written) return version(4, person);
      return undefined;
    });
    planning.putVersion.mockImplementation(async () => {
      written = true;
      return { version: { version: 4 } };
    });
    const { env } = environment();
    await ratifyVersionOf(env, {} as Session, source, { version: 3 });
    expect(planning.ratifyVersion).toHaveBeenCalledWith(scope, "hash4");
    expect(planning.ratifyVersion).not.toHaveBeenCalledWith(scope, "hash5");
  });

  it("with an older --version writes nothing and prints not_latest_version", async () => {
    held(3, token, { 2: version(2, person) });
    planning.ratifyVersion.mockRejectedValue(new PlanDraftError("not_latest_version", "stale"));
    const { env, err } = environment();
    expect(await ratifyVersionOf(env, {} as Session, source, { version: 2 })).toBeUndefined();
    expect(planning.putVersion).not.toHaveBeenCalled();
    expect(planning.ratifyVersion).toHaveBeenCalledWith(scope, "hash2");
    expect(err.join("\n")).toContain("the plane holds version 3");
  });

  it("treats an unknown version as a usage error", async () => {
    held(3, token);
    await expect(
      ratifyVersionOf(environment().env, {} as Session, source, { version: 9 }),
    ).rejects.toThrow(/no version 9/);
  });
});

describe("plan ready", () => {
  it("marks the latest version awaiting_owner and prints the state", async () => {
    held(3, token);
    planning.markAwaitingOwner.mockResolvedValue({ latestVersion: 3, state: "awaiting_owner" });
    const { env, out } = environment();
    expect(await planReady(env, { ...options, note: "done" })).toBe(0);
    expect(planning.markAwaitingOwner).toHaveBeenCalledWith(scope, 3, "done");
    expect(out.join("\n")).toContain("version 3");
    expect(out.join("\n")).toContain("awaiting_owner");
  });
});

describe("the Studio address", () => {
  const studio = `https://studio.dev.nightshift.wildorder.dev/projects/${PROJECT}/programs/${PROGRAM}/plan`;

  it("is printed by plan show when the stage is known", async () => {
    held(3, person);
    hostedStage = "dev";
    const { env, out } = environment();
    await planShow(env, options);
    expect(out.join("\n")).toContain(studio);
  });

  it("is not printed for a local profile or localhost endpoint", async () => {
    held(3, person);
    hostedStage = undefined;
    const { env, out } = environment();
    await planShow(env, options);
    expect(out.join("\n")).not.toMatch(/studio/i);
  });

  it("is printed by plan ready when known", async () => {
    held(3, person);
    hostedStage = "dev";
    planning.markAwaitingOwner.mockResolvedValue({ latestVersion: 3, state: "awaiting_owner" });
    const { env, out } = environment();
    await planReady(env, options);
    expect(out.join("\n")).toContain(studio);
  });
});
