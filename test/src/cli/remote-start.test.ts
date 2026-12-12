/**
 * `nightshift run {id} --remote` against the real handler: the local control
 * plane with a scripted GitHub, driven through the CLI entry, with a planned
 * program put on the plane by a person.
 *
 * The plane carries out the owner's yes; the CLI names the version, makes one
 * call, prints the run id first and watches. Every case runs from an empty
 * directory with `--project`, and the CLI's git runner throws if it is called.
 */
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scriptedGitHubStart } from "@nightshift/api/testing";
import { type CliEnvironment, runCli } from "@nightshift/cli";
import { defaultOrgConfig, type ProgramContract } from "@nightshift/contracts";
import {
  createFixtures,
  type Fixtures,
  type GitHubAppClient,
  makeDecision,
  makeDispatch,
  makeProgramContract,
  makeProject,
} from "@nightshift/core";
import type { FetchLike } from "@nightshift/persistence/http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Operator, signIn } from "./operator.js";

const NOW = "2026-09-15T12:00:00.000Z";
const REPOSITORY = "wildorder/fixture";
const BRANCH = "program/fixture";
const NAME = "p31-remote-start";
const BASE = "a".repeat(40);
const PLAN = "# Remote\n\n## Strands\n\n### S-01 The API\n\nA route.\n";
const sha256 = (input: string): string => createHash("sha256").update(input).digest("hex");

let op: Operator;
let f: Fixtures;
let gh: ReturnType<typeof scriptedGitHubStart>;
let provisions: string[];
let requests: { method: string; url: string; body?: string }[];
let gitCalls: string[][];
let empty: string;
/** What the stubbed watch ends on: a dispatch the machine agreed to, or a limited one. */
let watchEnds: "go" | "limited";

const contractOf = (overrides: Record<string, unknown> = {}): ProgramContract =>
  makeProgramContract(f, {
    status: "planning",
    repository: {
      url: `https://github.com/${REPOSITORY}`,
      baseBranch: "main",
      programBranch: BRANCH,
    },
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
    ],
    ...overrides,
  });

const programUrl = (): string =>
  `${op.plane.url}/projects/${f.scope.projectId}/programs/${f.scope.programId}`;

const putVersion = async (contract: ProgramContract, basedOn: number | null): Promise<void> => {
  const store = async (text: string): Promise<string> => {
    const hash = sha256(text);
    await op.plane.deps.plans?.put(
      f.scope as never,
      hash,
      new TextEncoder().encode(text),
      "text/plain",
    );
    return hash;
  };
  const response = await fetch(`${programUrl()}/plan-draft/versions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contractSha256: await store(JSON.stringify(contract)),
      planSha256: await store(PLAN),
      basedOn,
      ...(basedOn === null ? { name: NAME } : {}),
    }),
  });
  expect(response.status, await response.clone().text()).toBeLessThan(300);
};

/** The next version, as a scoped token wrote it: same documents, another author. */
const appendScopedVersion = async (): Promise<number> => {
  const scope = { projectId: f.scope.projectId, programId: f.scope.programId };
  const draft = await op.stores.planDrafts.get(scope.projectId, scope.programId);
  if (draft === undefined) throw new Error("no draft");
  const latest = await op.stores.planDrafts.getVersion(
    scope.projectId,
    scope.programId,
    draft.latestVersion,
  );
  if (latest === undefined) throw new Error("no version");
  const version = draft.latestVersion + 1;
  await op.stores.planDrafts.appendVersion(
    {
      ...latest,
      version,
      author: {
        kind: "scoped",
        tokenId: f.ids.next("tok") as never,
        orgId: op.orgId,
        name: "outside-planner",
        role: "planner",
      },
      createdAt: NOW as never,
    },
    () => ({ ...draft, latestVersion: version }),
  );
  return version;
};

const environment = (): CliEnvironment => {
  const real = op.environment.fetch;
  const fetch: FetchLike = async (url, init) => {
    requests.push({
      method: init.method ?? "GET",
      url,
      ...(typeof init.body === "string" ? { body: init.body } : {}),
    });
    // The watch's terminal outcome is stubbed: the dispatch it reads is already at its ending.
    if (init.method === "GET" && url.endsWith("/dispatch")) {
      const body = JSON.stringify(
        watchEnds === "limited"
          ? makeDispatch(f, {
              status: "failed",
              failure: { code: "routes_limited", message: "every route is at its limit" },
            })
          : makeDispatch(f, {
              status: "running",
              progress: {
                stage: "audit",
                verdict: "agrees",
                generation: 1,
                stageStartedAt: NOW,
                updatedAt: NOW,
              },
            }),
      );
      return { status: 200, text: async () => body };
    }
    return real(url, init);
  };
  return {
    ...op.environment,
    cwd: empty,
    fetch,
    git: async (args) => {
      gitCalls.push([...args]);
      throw new Error("no git command may run on the remote path");
    },
  };
};

const runRemote = async (...extra: string[]): Promise<number> => {
  op.out.length = 0;
  op.err.length = 0;
  return runCli(environment(), ["run", NAME, "--remote", "--project", f.scope.projectId, ...extra]);
};

const startsPosted = (): number =>
  requests.filter((r) => r.method === "POST" && r.url.endsWith("/starts")).length;

const runsOf = async () =>
  (
    await op.stores.runs.listByProgram(
      { projectId: f.scope.projectId, programId: f.scope.programId },
      {},
    )
  ).items;

const nothingMade = async (): Promise<void> => {
  expect(await runsOf()).toEqual([]);
  expect(gh.refCreates).toEqual([]);
  expect(provisions).toEqual([]);
  expect(gitCalls).toEqual([]);
};

beforeEach(async () => {
  f = createFixtures();
  provisions = [];
  requests = [];
  gitCalls = [];
  watchEnds = "go";
  empty = await mkdtemp(join(tmpdir(), "nightshift-remote-start-"));
  gh = scriptedGitHubStart();
  gh.heads.set(gh.headKey(REPOSITORY, "main"), BASE);
  const github = {
    ...gh,
    branchHead: async (_id: number, repository: string, branch: string) =>
      gh.heads.get(gh.headKey(repository, branch)),
    defaultBranch: async () => "main",
    readToken: async () => ({ token: "t", expiresAt: NOW }),
  } as unknown as GitHubAppClient;
  op = await signIn({
    github: github as never,
    dispatcher: {
      provision: async (scope: { runId: string }) => void provisions.push(scope.runId),
    } as never,
  });
  await op.stores.projects.put(makeProject(f, { orgId: op.orgId }));
  await op.stores.orgConfigs.put({
    ...defaultOrgConfig(op.orgId, NOW),
    version: 1,
    installations: [
      { installationId: 1, account: "wildorder", repositories: [REPOSITORY], recordedAt: NOW },
    ],
  });
  await putVersion(contractOf(), null);
});

afterEach(async () => {
  await op.cleanup();
  await op.plane.close();
  await rm(empty, { recursive: true, force: true });
});

describe("nightshift run {id} --remote, carried out by the plane", () => {
  it("(a) starts from an empty directory with no git: run id first, how to watch, exit is the watch's", async () => {
    watchEnds = "limited";
    expect(await runRemote(), [...op.out, ...op.err].join("\n")).toBe(3);
    expect(gitCalls).toEqual([]);
    const runs = await runsOf();
    expect(runs).toHaveLength(1);
    const [run] = runs;
    expect(run?.location).toBe("remote");
    expect(op.out[0]).toBe(run?.runId);
    expect(op.out.join("\n")).not.toContain(`\`nightshift remote status ${NAME}\` shows it`);
    expect(op.out.join("\n")).toContain("from a checkout of the repository");
    expect(gh.refCreates).toEqual([{ repository: REPOSITORY, branch: BRANCH, sha: BASE }]);
    const dispatch = await op.stores.dispatches.get({
      projectId: f.scope.projectId,
      programId: f.scope.programId,
      runId: run?.runId as never,
    });
    expect(dispatch).toBeDefined();
    expect(provisions).toEqual([run?.runId]);
  });

  it("(a) exits zero when the watch ends well", async () => {
    expect(await runRemote(), [...op.out, ...op.err].join("\n")).toBe(0);
    expect(gitCalls).toEqual([]);
  });

  it("(b) refuses a token-written latest version without --version, making nothing", async () => {
    const version = await appendScopedVersion();
    requests = [];
    expect(await runRemote()).toBe(1);
    const said = op.err.join("\n");
    expect(said).toContain("was written by the token `outside-planner`");
    expect(said).toContain("Nothing was written and nothing was ratified");
    expect(said).toContain(`nightshift run ${NAME} --version ${version}`);
    expect(op.out).toEqual([]);
    expect(startsPosted()).toBe(0);
    await nothingMade();
    const draft = await op.stores.planDrafts.get(f.scope.projectId, f.scope.programId);
    expect(draft?.state).not.toBe("ratified");
  });

  it("(c) starts the token-written version when it is named with --version", async () => {
    const version = await appendScopedVersion();
    expect(await runRemote("--version", String(version)), [...op.out, ...op.err].join("\n")).toBe(
      0,
    );
    expect(op.out.join("\n")).toContain(`started version ${version}`);
    expect(await runsOf()).toHaveLength(1);
    expect(gh.refCreates).toHaveLength(1);
    expect(gitCalls).toEqual([]);
  });

  it("(d) refuses a missing declared secret in words, with no run", async () => {
    await putVersion(contractOf({ secrets: ["API_KEY"] }), 1);
    expect(await runRemote()).not.toBe(0);
    expect(op.err.join("\n")).toContain("API_KEY");
    expect(op.out).toEqual([]);
    await nothingMade();
  });

  describe("(d)/(e) an irreversible correction", () => {
    const corrected = async (): Promise<string> => {
      const node = f.ids.next("node") as never;
      const original = makeDecision(f, node, { reversibility: "irreversible" });
      const reversal = makeDecision(f, node, {
        authority: "human",
        supersedesDecisionId: original.decisionId,
      });
      await op.stores.decisions.put(original);
      await op.stores.decisions.put(reversal);
      await putVersion(
        contractOf({
          corrects: [
            {
              programId: f.scope.programId,
              runId: f.scope.runId,
              decisionId: original.decisionId,
              reversedBy: reversal.decisionId,
            },
          ],
        }),
        1,
      );
      return original.decisionId;
    };

    it("(d) is refused unconfirmed, naming the decision, with no run", async () => {
      const id = await corrected();
      expect(await runRemote()).not.toBe(0);
      expect(op.err.join("\n")).toContain(id);
      expect(op.err.join("\n")).toContain("--confirm-irreversible");
      await nothingMade();
    });

    it("(e) reaches the plane when confirmed, and the run starts", async () => {
      const id = await corrected();
      requests = [];
      expect(await runRemote("--confirm-irreversible", id), [...op.out, ...op.err].join("\n")).toBe(
        0,
      );
      const start = requests.find((r) => r.method === "POST" && r.url.endsWith("/starts"));
      expect(JSON.parse(start?.body ?? "{}")).toMatchObject({ confirmIrreversible: [id] });
      expect(await runsOf()).toHaveLength(1);
    });
  });

  it("(d) prints the plane's own refusal of a version that is not the latest, with no run", async () => {
    await putVersion(contractOf({ objective: "Another." }), 1);
    expect(await runRemote("--version", "1")).not.toBe(0);
    expect(op.err.join("\n")).toMatch(/latest|newer/i);
    expect(startsPosted()).toBe(1);
    await nothingMade();
  });

  it("(e) --compute reaches the plane: the stored dispatch has that tier", async () => {
    expect(await runRemote("--compute", "better"), [...op.out, ...op.err].join("\n")).toBe(0);
    const start = requests.find((r) => r.method === "POST" && r.url.endsWith("/starts"));
    expect(JSON.parse(start?.body ?? "{}")).toMatchObject({ tier: "better" });
    const [run] = await runsOf();
    const dispatch = await op.stores.dispatches.get({
      projectId: f.scope.projectId,
      programId: f.scope.programId,
      runId: run?.runId as never,
    });
    expect(dispatch?.tier).toBe("better");
  });
});
