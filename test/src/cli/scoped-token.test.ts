/**
 * The CLI suite under a real scoped token, against the real handler (S-02).
 *
 * The person signs in and mints the token with `nightshift token create`,
 * capturing stdout. Then an environment is built with NO profile and only
 * `NIGHTSHIFT_API_ENDPOINT` and `NIGHTSHIFT_API_TOKEN`, as an outside agent's
 * would be, and the commands are driven through `runCli`: `enforce` and
 * `authorize` run on every request.
 */
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProject, runCli } from "@nightshift/cli";
import type { ProgramContract } from "@nightshift/contracts";
import { createFixtures, makeDispatch, makeRootNode, makeRun } from "@nightshift/core";
import {
  createFetchTransport,
  createHttpPlanning,
  createHttpStores,
  staticTokenProvider,
} from "@nightshift/persistence/http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  authoredProgram,
  type MaterialisedRepo,
  materialiseFixtureRepo,
} from "../slice/fixture-repo.js";
import { recordHealthyGates } from "./gate-health.js";
import { type Operator, signIn } from "./operator.js";
import { programDirectory } from "./plan-scratch.js";

const PROGRAM = "p1-demo";
const PLAN = "# Demo\n\n## Strands\n\n### S-01 The module\n\nA module exists, with its test.\n";
const TOKEN_NAME = "outside-planner";

let op: Operator;
let fixture: MaterialisedRepo;
let contract: ProgramContract;
let other: string;
let origin: string;
let scratch: string;
let outside: string;
let token: string;

const git = (...args: string[]): string =>
  execFileSync("git", args, { cwd: fixture.repo, encoding: "utf8" });

/** The person's CLI: the signed-in operator. */
const person = async (...argv: string[]): Promise<number> => {
  op.out.length = 0;
  op.err.length = 0;
  return runCli(op.environment, argv);
};

/** Everything the outside agent's CLI printed, both streams. */
let said: string[] = [];

/**
 * The outside agent's CLI: no profile, a config directory that holds nothing,
 * and the endpoint and the token as the whole environment.
 */
const agent = async (tokenValue: string, ...argv: string[]): Promise<number> => {
  said = [];
  const noProfile = join(outside, "no-profile");
  return runCli(
    {
      ...op.environment,
      cwd: outside,
      out: (line) => {
        said.push(line);
      },
      err: (line) => {
        said.push(line);
      },
      paths: {
        env: {
          NIGHTSHIFT_API_ENDPOINT: op.plane.url,
          NIGHTSHIFT_API_TOKEN: tokenValue,
          NIGHTSHIFT_CONFIG_DIR: noProfile,
          NIGHTSHIFT_STATE_DIR: join(outside, "state"),
        },
        platform: process.platform,
        home: outside,
      },
    },
    argv,
  );
};

const asToken = (...argv: string[]): Promise<number> => agent(token, ...argv);
const output = (): string => said.join("\n");

const stores = () =>
  createHttpStores({
    transport: createFetchTransport({
      endpoint: op.plane.url,
      tokens: staticTokenProvider("ignored-by-the-local-plane"),
    }),
    actingOrg: op.orgId,
  });

const planning = () =>
  createHttpPlanning({
    transport: createFetchTransport({
      endpoint: op.plane.url,
      tokens: staticTokenProvider("ignored-by-the-local-plane"),
    }),
  });

const scope = () => ({ projectId: contract.projectId, programId: contract.programId });

const writeScratch = async (): Promise<void> => {
  await writeFile(join(scratch, "contract.json"), `${JSON.stringify(contract, null, 2)}\n`);
  await writeFile(join(scratch, "plan.md"), PLAN);
};

const project = (): string => contract.projectId;
const dir = (): string[] => ["--dir", scratch, "--project", project()];

beforeEach(async () => {
  op = await signIn();
  const created = await createProject(op.environment, { name: "scoped-demo" });
  other = (await createProject(op.environment, { name: "scoped-other" })).projectId;
  fixture = await materialiseFixtureRepo({ projectId: created.projectId as never });
  const base = await authoredProgram();
  contract = {
    ...base,
    projectId: created.projectId as never,
    status: "planning",
    strands: [
      {
        id: "S-01",
        name: "The module",
        scope: { summary: "the source tree", includes: base.scope.includes, excludes: [] },
        acceptance: ["its tests pass"],
        successCriteria: base.successCriteria.map((criterion) => criterion.id),
        dependsOn: [],
        prerequisites: [],
      },
    ],
    prerequisites: [],
  };
  await writeFile(
    join(fixture.repo, "nightshift.config.json"),
    `${JSON.stringify({
      schemaVersion: 1,
      projectId: created.projectId,
      contextDocs: [],
      verification: base.verification,
      modelPolicy: base.modelPolicy,
      delegationLimits: base.delegationLimits,
      costPolicy: base.costPolicy,
    })}\n`,
  );
  const authored = programDirectory(fixture.repo, PROGRAM);
  await mkdir(authored, { recursive: true });
  await writeFile(join(authored, "contract.json"), `${JSON.stringify(contract, null, 2)}\n`);
  await writeFile(join(authored, "plan.md"), PLAN);
  git("add", "-A");
  git("-c", "user.name=t", "-c", "user.email=t@example.test", "commit", "-qm", "plan the demo");
  origin = await mkdtemp(join(tmpdir(), "nightshift-origin-"));
  execFileSync("git", ["init", "-q", "--bare", origin]);
  git("remote", "add", "origin", origin);
  await recordHealthyGates(op, fixture.repo, PROGRAM);

  scratch = await mkdtemp(join(tmpdir(), "nightshift-scratch-"));
  outside = await mkdtemp(join(tmpdir(), "nightshift-outside-"));
  await writeScratch();

  // The person mints the token; stdout is the secret alone.
  expect(
    await person(
      "token",
      "create",
      "--name",
      TOKEN_NAME,
      "--projects",
      project(),
      "--expires",
      "7d",
    ),
  ).toBe(0);
  token = (op.out[0] ?? "").trim();
  expect(token).not.toBe("");
});

afterEach(async () => {
  await rm(origin, { recursive: true, force: true });
  await rm(scratch, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
  await op.cleanup();
  await fixture.remove();
  await op.plane.close();
});

/** Every refusal prints its own advice and never sends a token to a login it has none of. */
const expectNoLoginAdvice = (): void => {
  expect(output()).not.toMatch(/nightshift login/);
  expect(output()).not.toContain(token);
};

describe("the CLI under a scoped token, with no profile", () => {
  it("whoami reports kind scoped, the name, the projects and the expiry", async () => {
    expect(await asToken("whoami"), output()).toBe(0);
    expect(output()).toContain("kind scoped");
    expect(output()).toContain(`name ${TOKEN_NAME}`);
    expect(output()).toContain(`projects ${project()}`);
    expect(output()).toMatch(/expires 20\d\d-\d\d-\d\dT/);
    expectNoLoginAdvice();
  });

  it("puts, shows, checks and marks ready a granted project's plan, as the scoped principal", async () => {
    expect(await asToken("plan", "put", PROGRAM, ...dir()), output()).toBe(0);
    const draft = await planning().getDraft(scope());
    expect(draft?.latestVersion).toBe(1);
    const written = await planning().getVersion(scope(), 1);
    expect(written?.version.author).toMatchObject({ kind: "scoped", name: TOKEN_NAME });

    const shown = await mkdtemp(join(tmpdir(), "nightshift-shown-"));
    try {
      expect(
        await asToken("plan", "show", PROGRAM, "--dir", shown, "--project", project()),
        output(),
      ).toBe(0);
    } finally {
      await rm(shown, { recursive: true, force: true });
    }

    expect(await asToken("plan", "check", PROGRAM, ...dir()), output()).toBe(0);
    expect(output()).toContain("READY");

    expect(await asToken("plan", "ready", PROGRAM, "--project", project()), output()).toBe(0);
    expect(output()).toContain("is ready for the owner");
    expect((await planning().getDraft(scope()))?.state).toBe("awaiting_owner");
    expectNoLoginAdvice();
  });

  it("refuses ratify and run under the token, naming the person's command, with no login advice", async () => {
    expect(await asToken("plan", "put", PROGRAM, ...dir()), output()).toBe(0);
    expect(await asToken("plan", "ready", PROGRAM, "--project", project()), output()).toBe(0);

    for (const argv of [
      ["plan", "ratify", PROGRAM, "--project", project(), "--version", "1"],
      ["run", PROGRAM, "--version", "1", "--repo", fixture.repo],
    ]) {
      expect(await asToken(...argv), output()).toBe(1);
      expect(output()).toContain("this token may not do that");
      expect(output()).toContain("nightshift run <program> --version <n>");
      expectNoLoginAdvice();
    }
    expect(
      (await stores().programContracts.get(contract.projectId, contract.programId))?.status,
    ).not.toBe("ratified");
  });

  it("refuses an ungranted project as out of scope", async () => {
    const foreign = { ...contract, projectId: other as never };
    await writeFile(join(scratch, "contract.json"), `${JSON.stringify(foreign, null, 2)}\n`);
    for (const argv of [
      ["plan", "put", PROGRAM, "--dir", scratch, "--project", other],
      ["plan", "ready", PROGRAM, "--project", other],
    ]) {
      expect(await asToken(...argv), output()).toBe(1);
      expect(output()).toContain("this token may not reach that");
      expectNoLoginAdvice();
    }
    expect(await asToken("plan", "show", PROGRAM, "--dir", scratch, "--project", other)).toBe(1);
    expectNoLoginAdvice();
  });

  it("refuses a revoked token with the revoked message", async () => {
    expect(await asToken("plan", "put", PROGRAM, ...dir()), output()).toBe(0);
    expect(await person("token", "revoke", TOKEN_NAME)).toBe(0);
    for (const argv of [
      ["whoami"],
      ["plan", "show", PROGRAM, "--dir", scratch, "--project", project()],
    ]) {
      await asToken(...argv);
      expect(output()).toContain("revoked");
      expectNoLoginAdvice();
    }
    expect(await asToken("plan", "put", PROGRAM, ...dir(), "--based-on", "1")).toBe(1);
    expect(output()).toContain("this token has been revoked");
    expectNoLoginAdvice();
  });

  it("holds the person's ratify to --version for the token's version, and ratifies with it", async () => {
    expect(await asToken("plan", "put", PROGRAM, ...dir()), output()).toBe(0);
    expect(await asToken("plan", "ready", PROGRAM, "--project", project()), output()).toBe(0);

    expect(await person("plan", "ratify", PROGRAM, "--project", project()), op.err.join("\n")).toBe(
      1,
    );
    const refused = op.err.join("\n");
    expect(refused).toContain("version 1");
    expect(refused).toContain(TOKEN_NAME);
    expect(refused).toMatch(/at 20\d\d-\d\d-\d\dT/);
    expect(refused).toContain(`nightshift plan ratify ${PROGRAM} --version 1`);
    expect(
      (await stores().programContracts.get(contract.projectId, contract.programId))?.status,
    ).not.toBe("ratified");

    expect(
      await person("plan", "ratify", PROGRAM, "--project", project(), "--version", "1"),
      op.err.join("\n"),
    ).toBe(0);
    expect(op.out.join("\n")).toContain(`ratified ${PROGRAM} version 1`);
    expect(
      (await stores().programContracts.get(contract.projectId, contract.programId))?.status,
    ).toBe("ratified");
  });

  it("answers the read commands on a granted project with a run", async () => {
    expect(await asToken("plan", "put", PROGRAM, ...dir()), output()).toBe(0);
    expect(await asToken("plan", "ready", PROGRAM, "--project", project()), output()).toBe(0);
    expect(
      await person("plan", "ratify", PROGRAM, "--project", project(), "--version", "1"),
      op.err.join("\n"),
    ).toBe(0);

    const ratified = await stores().programContracts.get(contract.projectId, contract.programId);
    const f = createFixtures();
    const runScope = { ...scope(), runId: f.scope.runId };
    await stores().runs.put(
      makeRun(f, { ...runScope, location: "remote", status: "pending" } as never),
    );
    await op.stores.executionNodes.put(makeRootNode(f, runScope as never));
    await op.stores.dispatches.put(makeDispatch(f, runScope as never));
    expect(ratified?.status).toBe("ratified");

    const reads: string[][] = [
      ["report", PROGRAM, "--repo", fixture.repo],
      ["gates", PROGRAM, "--recorded", "--repo", fixture.repo],
      ["remote", "status", PROGRAM, "--repo", fixture.repo],
    ];
    for (const argv of reads) {
      expect(await asToken(...argv), `${argv.join(" ")}\n${output()}`).toBe(0);
      expectNoLoginAdvice();
    }
  });
});
