/**
 * Preparing and committing a ratification for a server-side start: every
 * refusal is made with nothing written, and commit writes the enriched version
 * and the ratification.
 */
import { createHash } from "node:crypto";
import type { NightshiftConfig, Principal, ProgramContract } from "@nightshift/contracts";
import {
  createFixedClock,
  createFixtures,
  type Fixtures,
  makeDecision,
  makeMembership,
  makeProgramContract,
  makeProject,
  nextUserId,
  type PlanDocumentStore,
  PlanDraftError,
  type ProgramScope,
  planDocumentObjectKey,
  planHash,
} from "@nightshift/core";
import { createInMemoryStores } from "@nightshift/persistence/memory";
import { describe, expect, it } from "vitest";
import { handleRequest } from "../handler.js";
import { type ApiDeps, HttpError } from "../http.js";
import { writePlanDraftVersion } from "./plan-drafts.js";
import { prepareStartRatification } from "./start-ratification.js";

const NOW = "2026-10-23T10:00:00.000Z";
const sha256 = (input: string | Uint8Array): string =>
  createHash("sha256").update(input).digest("hex");

const PLAN =
  "# Fixture\n\n## Strands\n\n### S-01 The API\n\nA route.\n\n### S-02 The CLI\n\nA command.\n";

interface World {
  readonly deps: ApiDeps;
  readonly f: Fixtures;
  readonly user: Principal;
  readonly objects: Map<string, Uint8Array>;
  readonly scope: ProgramScope;
}

const setup = async (): Promise<World> => {
  const f = createFixtures();
  const stores = createInMemoryStores();
  const subject = nextUserId(f);
  const orgId = f.ids.next("org");
  await stores.memberships.put(makeMembership(subject, orgId));
  const objects = new Map<string, Uint8Array>();
  const plans: PlanDocumentStore = {
    signUpload: async () => {
      throw new Error("not used");
    },
    get: async (scope, hash) => {
      const key = planDocumentObjectKey(scope, hash);
      const body = objects.get(key);
      return body === undefined ? undefined : { uri: `s3://bucket/${key}`, body };
    },
    put: async (scope, hash, body) => {
      const key = planDocumentObjectKey(scope, hash);
      objects.set(key, body);
      return { uri: `s3://bucket/${key}`, body };
    },
  };
  const deps: ApiDeps = { stores, clock: createFixedClock(Date.parse(NOW)), plans };
  const w: World = {
    deps,
    f,
    user: { kind: "user", userId: subject, orgId } as Principal,
    objects,
    scope: { projectId: f.scope.projectId, programId: f.scope.programId },
  };
  const { orgId: _orgId, ...projectBody } = makeProject(f);
  const made = await handleRequest(deps, {
    method: "PUT",
    path: `/projects/${f.scope.projectId}`,
    query: {},
    body: projectBody,
    principal: { kind: "user", userId: subject },
  });
  expect(made.status).toBe(201);
  return w;
};

const contractOf = (w: World, overrides: Partial<ProgramContract> = {}): ProgramContract =>
  makeProgramContract(w.f, {
    status: "planning",
    strands: [
      {
        id: "S-01",
        name: "Strand S-01",
        scope: { summary: "somewhere", includes: ["src/api/**"], excludes: [] },
        acceptance: ["green"],
        successCriteria: ["SC-01"],
        dependsOn: [],
        prerequisites: [],
      },
      {
        id: "S-02",
        name: "Strand S-02",
        scope: { summary: "somewhere", includes: ["src/cli/**"], excludes: [] },
        acceptance: ["green"],
        successCriteria: [],
        dependsOn: ["S-01"],
        prerequisites: [],
      },
    ],
    decisions: [
      { id: "D-01", question: "Which?", options: ["a", "b"], touches: "all", answer: "a" },
    ],
    ...overrides,
  });

const upload = (w: World, text: string): string => {
  const hash = sha256(text);
  w.objects.set(planDocumentObjectKey(w.scope, hash), new TextEncoder().encode(text));
  return hash;
};

const put = async (
  w: World,
  contract: ProgramContract,
  basedOn: number | null,
  as: Principal = w.user,
): Promise<number> => {
  const version = await writePlanDraftVersion(
    w.deps,
    w.scope,
    {
      contractSha256: upload(w, JSON.stringify(contract)),
      planSha256: upload(w, PLAN),
      basedOn,
    },
    as,
  );
  return version.version;
};

/** Only the fields the contract inherits matter to the merge; the rest of a config is not read. */
const configOf = (extra: Partial<NightshiftConfig> = {}): NightshiftConfig =>
  extra as NightshiftConfig;

const scoped: Principal = {
  kind: "scoped",
  tokenId: "tok_01J0000000000000000000000A",
  orgId: "org_01J0000000000000000000000A",
  name: "outside-planner",
  role: "planner",
} as Principal;

/** Everything a write would change. */
const snapshot = async (w: World): Promise<string> => {
  const { stores } = w.deps;
  const versions = await stores.planDrafts.listVersions(w.scope.projectId, w.scope.programId, {});
  const decisions = await stores.decisions.listByRun(w.f.scope);
  return JSON.stringify([
    await stores.planDrafts.get(w.scope.projectId, w.scope.programId),
    versions.items,
    await stores.programContracts.get(w.scope.projectId, w.scope.programId),
    decisions,
    [...w.objects.keys()].sort(),
  ]);
};

const refused = async (w: World, run: () => Promise<unknown>): Promise<unknown> => {
  const before = await snapshot(w);
  const error = await run().then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeDefined();
  expect(await snapshot(w)).toBe(before);
  return error;
};

const prepare = (w: World, options: Partial<Parameters<typeof prepareStartRatification>[3]> = {}) =>
  prepareStartRatification(w.deps, w.user, w.scope, { config: undefined, ...options });

describe("prepareStartRatification", () => {
  it("writes nothing for a success and returns what would be ratified", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    const before = await snapshot(w);
    const prepared = await prepare(w);
    expect(await snapshot(w)).toBe(before);
    expect(prepared).toMatchObject({
      version: 1,
      enriched: false,
      alreadyRatified: false,
      confirmations: [],
    });
    expect(prepared.contract).toMatchObject({ status: "ratified", planHash: prepared.planHash });
    expect(prepared.planHash).toBe(planHash(contractOf(w), PLAN, sha256).hash);
  });

  it("refuses a declined draft, writing nothing", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    await w.deps.stores.planDrafts.update(w.scope.projectId, w.scope.programId, (draft) => ({
      ...draft,
      state: "declined",
    }));
    const error = await refused(w, () => prepare(w));
    expect(error).toBeInstanceOf(PlanDraftError);
    expect((error as PlanDraftError).reason).toBe("declined");
  });

  it("refuses a named older version whose hash differs from the latest, writing nothing", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    await put(w, contractOf(w, { outOfScope: ["a UI"] }), 1);
    const error = await refused(w, () => prepare(w, { version: 1 }));
    expect((error as PlanDraftError).reason).toBe("not_latest_version");
  });

  it("refuses an unnamed scoped-token latest naming token, version and time, and accepts it named", async () => {
    const w = await setup();
    await put(w, contractOf(w), null, scoped);
    const error = await refused(w, () => prepare(w));
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(409);
    expect((error as HttpError).code).toBe("scoped_version_unnamed");
    expect((error as HttpError).message).toContain("outside-planner");
    expect((error as HttpError).message).toContain("version 1");
    expect((error as HttpError).message).toContain(NOW);

    const before = await snapshot(w);
    const named = await prepare(w, { version: 1 });
    expect(await snapshot(w)).toBe(before);
    expect(named.version).toBe(1);
  });

  it("refuses a version that is not READY with its reasons", async () => {
    const w = await setup();
    await put(
      w,
      contractOf(w, { decisions: [{ id: "D-01", question: "?", options: ["a"], touches: "all" }] }),
      null,
    );
    const error = await refused(w, () => prepare(w));
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).code).toBe("plan_not_ready");
    expect((error as HttpError).message).toContain("D-01");
  });

  describe("an irreversible correction", () => {
    const corrected = async (w: World): Promise<ProgramContract> => {
      const node = w.f.ids.next("node") as never;
      const original = makeDecision(w.f, node, { reversibility: "irreversible" });
      const reversal = makeDecision(w.f, node, {
        authority: "human",
        supersedesDecisionId: original.decisionId,
      });
      await w.deps.stores.decisions.put(original);
      await w.deps.stores.decisions.put(reversal);
      return contractOf(w, {
        corrects: [
          {
            programId: w.f.scope.programId,
            runId: w.f.scope.runId,
            decisionId: original.decisionId,
            reversedBy: reversal.decisionId,
          },
        ],
      });
    };

    it("is refused naming its decision, and accepted when confirmed", async () => {
      const w = await setup();
      const contract = await corrected(w);
      await put(w, contract, null);
      const id = contract.corrects?.[0]?.decisionId as string;
      const error = await refused(w, () => prepare(w));
      expect((error as HttpError).code).toBe("irreversible_unconfirmed");
      expect((error as HttpError).message).toContain(id);

      const before = await snapshot(w);
      const prepared = await prepare(w, { confirmIrreversible: [id] });
      expect(await snapshot(w)).toBe(before);
      expect(prepared.confirmations.map((decision) => decision.decisionId)).toEqual([id]);
    });
  });
});

describe("commit", () => {
  it("ratifies the latest version as is when the config adds nothing", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    const prepared = await prepare(w, { config: configOf() });
    expect(prepared.enriched).toBe(false);
    const ratified = await prepared.commit();
    expect(ratified).toMatchObject({ status: "ratified", planHash: prepared.planHash });
    const draft = await w.deps.stores.planDrafts.get(w.scope.projectId, w.scope.programId);
    expect(draft).toMatchObject({ state: "ratified", latestVersion: 1 });
    const stored = await w.deps.stores.programContracts.get(w.scope.projectId, w.scope.programId);
    expect(stored?.planHash).toBe(prepared.planHash);
  });

  it("writes the enriched version as the caller, then ratifies it by its hash", async () => {
    const w = await setup();
    await put(w, contractOf(w), null, scoped);
    const prepared = await prepare(w, {
      version: 1,
      config: configOf({ secrets: ["NPM_TOKEN"] }),
    });
    expect(prepared.enriched).toBe(true);
    expect(prepared.version).toBe(2);
    expect(prepared.contract.secrets).toEqual(["NPM_TOKEN"]);
    const ratified = await prepared.commit();
    expect(ratified).toMatchObject({ status: "ratified", planHash: prepared.planHash });
    expect(ratified.secrets).toEqual(["NPM_TOKEN"]);
    const second = await w.deps.stores.planDrafts.getVersion(
      w.scope.projectId,
      w.scope.programId,
      2,
    );
    expect(second?.author).toEqual(w.user);
    expect(second?.planHash).toBe(prepared.planHash);
    const draft = await w.deps.stores.planDrafts.get(w.scope.projectId, w.scope.programId);
    expect(draft).toMatchObject({ state: "ratified", latestVersion: 2 });
  });

  it("is a no-op success when this hash is already ratified", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    const first = await (await prepare(w)).commit();
    const again = await prepare(w);
    expect(again.alreadyRatified).toBe(true);
    const before = await snapshot(w);
    expect(await again.commit()).toEqual(first);
    expect(await snapshot(w)).toBe(before);
  });

  it("appends and ratifies the enriched version even when its hash is already ratified", async () => {
    const w = await setup();
    await put(w, contractOf(w, { secrets: ["NPM_TOKEN"] }), null);
    const first = await (await prepare(w)).commit();
    await put(w, contractOf(w), 1);
    const prepared = await prepare(w, { config: configOf({ secrets: ["NPM_TOKEN"] }) });
    expect(prepared.enriched).toBe(true);
    expect(prepared.alreadyRatified).toBe(false);
    expect(prepared.planHash).toBe(first.planHash);
    expect(prepared.version).toBe(3);
    const ratified = await prepared.commit();
    expect(ratified).toEqual(first);
    const { projectId, programId } = w.scope;
    const third = await w.deps.stores.planDrafts.getVersion(projectId, programId, 3);
    expect(third?.author).toEqual(w.user);
    expect(third?.planHash).toBe(prepared.planHash);
    const draft = await w.deps.stores.planDrafts.get(projectId, programId);
    expect(draft).toMatchObject({ state: "ratified", latestVersion: 3 });
    expect(draft?.acts.at(-1)).toMatchObject({ kind: "ratified", version: 3 });
  });

  it("ratifies a newer identical version the program record already holds", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    await (await prepare(w)).commit();
    await put(w, contractOf(w), 1);
    const prepared = await prepare(w, { version: 2 });
    expect(prepared.enriched).toBe(false);
    expect(prepared.version).toBe(2);
    expect(prepared.alreadyRatified).toBe(false);
    await prepared.commit();
    const draft = await w.deps.stores.planDrafts.get(w.scope.projectId, w.scope.programId);
    expect(draft).toMatchObject({ state: "ratified", latestVersion: 2 });
    expect(draft?.acts.at(-1)).toMatchObject({ kind: "ratified", version: 2, by: w.user });
  });

  it("records no new act when the version's ratified act is already the last", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    await put(w, contractOf(w), 1);
    await (await prepare(w, { version: 2 })).commit();
    const again = await prepare(w, { version: 2 });
    expect(again.alreadyRatified).toBe(true);
    expect(again.version).toBe(2);
    const before = await snapshot(w);
    await again.commit();
    expect(await snapshot(w)).toBe(before);
  });

  it("leaves a non-enriched already-ratified latest version as a no-op reporting it", async () => {
    const w = await setup();
    await put(w, contractOf(w), null);
    await (await prepare(w)).commit();
    const again = await prepare(w, { config: configOf() });
    expect(again.enriched).toBe(false);
    expect(again.version).toBe(1);
    const before = await snapshot(w);
    await again.commit();
    expect(await snapshot(w)).toBe(before);
  });

  it.each([
    ["not enriched", false],
    ["enriched", true],
  ])(
    "meets not_latest_version when a newer version lands after prepare (%s)",
    async (_name, enrich) => {
      const w = await setup();
      await put(w, contractOf(w), null);
      const prepared = await prepare(w, {
        config: enrich ? configOf({ secrets: ["NPM_TOKEN"] }) : undefined,
      });
      await put(w, contractOf(w, { outOfScope: ["a UI"] }), 1);
      const before = await snapshot(w);
      const error = await prepared.commit().then(
        () => undefined,
        (thrown: unknown) => thrown,
      );
      expect(error).toBeInstanceOf(PlanDraftError);
      expect((error as PlanDraftError).reason).toBe("not_latest_version");
      expect(await snapshot(w)).toBe(before);
      expect(
        await w.deps.stores.programContracts.get(w.scope.projectId, w.scope.programId),
      ).toBeUndefined();
    },
  );
});
