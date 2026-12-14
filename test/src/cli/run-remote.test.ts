/**
 * `nightshift run {id} --remote` is a thin carrier of the owner's yes (A-16,
 * D-05): the real CLI against the real handler, with a scripted GitHub. The
 * plane ratifies, makes the branch and dispatches; the CLI names the version,
 * makes one call, prints the run id first, and watches.
 *
 * No clone and no `nightshift.config.json`: every case runs from an empty
 * directory with `--project`, and the CLI's git runner throws if it is called.
 */
import { createHash } from "node:crypto";
import { scriptedGitHubStart } from "@nightshift/api/testing";
import { type CliEnvironment, runCli } from "@nightshift/cli";
import { defaultOrgConfig, type ProgramContract } from "@nightshift/contracts";
import {
  createFixtures,
  type Fixtures,
  type GitHubAppClient,
  makeDispatch,
  makeProgramContract,
  makeProject,
  makeRootNode,
  makeRun,
} from "@nightshift/core";
import type { FetchLike } from "@nightshift/persistence/http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Operator, signIn } from "./operator.js";

const NOW = "2026-09-15T12:00:00.000Z";
const REPOSITORY = "wildorder/fixture";
const BRANCH = "program/fixture";
const NAME = "p30-remote";
const BASE = "a".repeat(40);
const PLAN = "# Remote\n\n## Strands\n\n### S-01 The API\n\nA route.\n";
const sha256 = (input: string): string => createHash("sha256").update(input).digest("hex");

let op: Operator;
let f: Fixtures;
let gh: ReturnType<typeof scriptedGitHubStart>;
let provisions: string[];
let requests: { method: string; url: string }[];
let gitCalls: string[][];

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

const post = async (url: string, body: object): Promise<void> => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(response.status, await response.clone().text()).toBeLessThan(300);
};

/** A drafted plan as a person puts it: documents uploaded, then a version. */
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
  await post(`${programUrl()}/plan-draft/versions`, {
    contractSha256: await store(JSON.stringify(contract)),
    planSha256: await store(PLAN),
    basedOn,
    ...(basedOn === null ? { name: NAME } : {}),
  });
};

const environment = (): CliEnvironment => {
  const real = op.environment.fetch;
  const fetch: FetchLike = async (url, init) => {
    requests.push({ method: init.method ?? "GET", url });
    // The attached display reads the dispatch until the machine agrees.
    // (An earlier run planted by a case is read as it is.)
    if (init.method === "GET" && url.endsWith("/dispatch") && !url.includes(f.scope.runId)) {
      const body = JSON.stringify(
        makeDispatch(f, {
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

beforeEach(async () => {
  f = createFixtures();
  provisions = [];
  requests = [];
  gitCalls = [];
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
  requests = [];
});

afterEach(async () => {
  await op.cleanup();
  await op.plane.close();
});

describe("nightshift run {id} --remote", () => {
  it("makes one start, no dispatch post, no git; prints the run id first and how to watch", async () => {
    expect(await runRemote(), [...op.out, ...op.err].join("\n")).toBe(0);
    expect(startsPosted()).toBe(1);
    expect(requests.some((r) => r.method === "POST" && r.url.endsWith("/dispatch"))).toBe(false);
    expect(gitCalls).toEqual([]);
    const [run] = (
      await op.stores.runs.listByProgram(
        { projectId: f.scope.projectId, programId: f.scope.programId },
        {},
      )
    ).items;
    expect(run?.location).toBe("remote");
    expect(op.out[0]).toBe(run?.runId);
    const said = op.out.join("\n");
    expect(said).toContain("started version 1 on new branch program/fixture");
    // Started with --project, so the checkout-only `remote status` is not offered as working here.
    expect(said).not.toContain(`\`nightshift remote status ${NAME}\` shows it`);
    expect(said).not.toContain("from anywhere");
    expect(said).toContain("from a checkout of the repository");
    expect(provisions).toEqual([run?.runId]);
    expect(gh.refCreates).toEqual([{ repository: REPOSITORY, branch: BRANCH, sha: BASE }]);
  });

  it("sends the version the person named, and prints the plane's refusal of one that is not the latest", async () => {
    await putVersion(contractOf({ objective: "Another." }), 1);
    expect(await runRemote("--version", "1"), op.err.join("\n")).toBe(1);
    // Version 1 is not the latest: the plane's own refusal is printed, nothing started.
    expect(op.err.join("\n")).toMatch(/not_latest_version|latest|newer/i);
    expect(startsPosted()).toBe(1);
    expect(provisions).toEqual([]);
  });

  it("prints the plane's refusal on stderr and exits non-zero, having done nothing else", async () => {
    await putVersion(contractOf({ secrets: ["API_KEY"] }), 1);
    // The CLI's own read of the plane's secrets refuses first, in today's words.
    expect(await runRemote()).toBe(2);
    expect(op.err.join("\n")).toContain("API_KEY");
    expect(provisions).toEqual([]);
    expect(op.out).toEqual([]);
  });

  it("names a blocking live run in the CLI's words", async () => {
    await op.stores.runs.put(makeRun(f, { status: "running", location: "remote" }));
    expect(await runRemote()).toBe(1);
    expect(op.err.join("\n")).toContain(`program ${NAME} already has a live run: ${f.scope.runId}`);
    expect(startsPosted()).toBe(1);
    expect(provisions).toEqual([]);
  });

  it("cancels a paused run of an earlier plan and starts again, once", async () => {
    // The earlier plan was ratified (a cancel follows the program's record).
    await op.stores.programContracts.put(
      contractOf({
        status: "ratified",
        planHash: "c".repeat(64),
        planDocument: { uri: "s3://plans/plan.md", sha256: "b".repeat(64), sizeBytes: 4 },
      }),
    );
    const earlier = makeRun(f, { status: "running", location: "remote" });
    await op.stores.runs.put({ ...earlier, status: "pending" });
    await op.stores.executionNodes.put(
      makeRootNode(f, {
        plan: {
          planHash: "c".repeat(64) as never,
          planDocument: { uri: "s3://plans/plan.md", sha256: "b".repeat(64), sizeBytes: 4 },
        },
      }),
    );
    await op.stores.dispatches.put(
      makeDispatch(f, {
        status: "stopped",
        failure: { code: "paused", message: "paused by the operator" },
      }),
    );
    await op.stores.runs.put(earlier);
    expect(await runRemote(), [...op.out, ...op.err].join("\n")).toBe(0);
    expect(op.out.join("\n")).toContain("was paused under an earlier plan; it is cancelled");
    expect(startsPosted()).toBe(2);
    expect(
      requests.some(
        (r) => r.method === "POST" && r.url.endsWith(`/runs/${earlier.runId}/dispatch/cancel`),
      ),
    ).toBe(true);
    expect(gitCalls).toEqual([]);
  });

  it("starts from an empty directory with --project and no config", async () => {
    expect(await runRemote()).toBe(0);
    expect(gitCalls).toEqual([]);
  });
});
