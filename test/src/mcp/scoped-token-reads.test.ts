/**
 * The orchestrator-role MCP server's read tools under a scoped token (S-02).
 *
 * The server is composed fresh from the environment pair alone, as an outside
 * agent's would be: no profile, no injected runtime. Behind it is the real local
 * control plane, so the verifier, `enforce` and `authorize` all run on every
 * read. The person only mints the token and seeds the records.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { encodeTestPrincipal, startLocalControlPlane } from "@nightshift/api/testing";
import { CreateScopedTokenResponseSchema } from "@nightshift/contracts";
import {
  createFixtures,
  makeEvent,
  makeMembership,
  makeNode,
  makeProgramContract,
  makeProject,
  makeRootNode,
  makeRun,
  nextUserId,
} from "@nightshift/core";
import { createNightshiftServer } from "@nightshift/mcp";
import { createInMemoryStores } from "@nightshift/persistence/memory";
import { afterEach, describe, expect, it } from "vitest";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const seed = async (stores: ReturnType<typeof createInMemoryStores>, orgId: string) => {
  const f = createFixtures();
  const root = makeRootNode(f);
  const node = makeNode(f, root.executionNodeId);
  await stores.projects.put(makeProject(f, { orgId: orgId as never }));
  await stores.programContracts.put(makeProgramContract(f));
  await stores.runs.put(makeRun(f));
  await stores.executionNodes.put(root);
  await stores.executionNodes.put(node);
  await stores.events.append(makeEvent(f, { executionNodeId: node.executionNodeId }));
  return { ...f.scope };
};

const world = async () => {
  const stores = createInMemoryStores();
  const f = createFixtures();
  const orgId = f.ids.next("org");
  const operatorId = nextUserId(f);
  await stores.memberships.put(makeMembership(operatorId, orgId));
  const principal = { kind: "user", userId: operatorId, activeOrg: orgId } as const;
  const plane = await startLocalControlPlane({ stores, principal });
  cleanups.push(() => plane.close());
  const granted = await seed(stores, orgId);
  const ungranted = await seed(stores, orgId);

  // The person mints the token.
  const response = await fetch(`${plane.url}/orgs/${orgId}/tokens`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${encodeTestPrincipal(principal)}`,
    },
    body: JSON.stringify({
      name: "outside-planner",
      projectIds: [granted.projectId],
      role: "planner",
    }),
  });
  expect(response.status).toBe(201);
  const { token } = CreateScopedTokenResponseSchema.parse(await response.json());

  const stateDir = await mkdtemp(join(tmpdir(), "scoped-reads-"));
  cleanups.push(() => rm(stateDir, { recursive: true, force: true }));
  // A fresh orchestrator-role server: the env pair and nothing else.
  const server = await createNightshiftServer({
    env: {
      NIGHTSHIFT_API_ENDPOINT: plane.url,
      NIGHTSHIFT_API_TOKEN: token,
      NIGHTSHIFT_STATE_DIR: stateDir,
      NIGHTSHIFT_CONFIG_DIR: join(stateDir, "no-profile"),
    },
    cwd: stateDir,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "outside-agent", version: "1.0.0" });
  await client.connect(clientSide);
  cleanups.push(async () => {
    await client.close();
    await server.stop("the test finished");
  });
  const call = async (name: string, args: Record<string, unknown> = {}) =>
    (await client.callTool({ name, arguments: args })) as CallToolResult & {
      structuredContent?: Record<string, unknown>;
    };
  return { stores, granted, ungranted, call, token, server };
};

const counts = async (
  stores: ReturnType<typeof createInMemoryStores>,
  scope: Awaited<ReturnType<typeof seed>>,
) => ({
  runs: (await stores.runs.listByProgram(scope)).items.length,
  nodes: (await stores.executionNodes.listByRun(scope)).items.length,
  events: (await stores.events.listByRun(scope)).items.length,
  agents: (
    await Promise.all(
      (
        await stores.executionNodes.listByRun(scope)
      ).items.map((node) => stores.agents.listByNode(scope, node.executionNodeId)),
    )
  ).flat().length,
});

describe("orchestrator read tools under a scoped token", () => {
  it("answers program.get, program.status and run.activity for a granted run, writing nothing", async () => {
    const w = await world();
    const before = await counts(w.stores, w.granted);

    const program = await w.call("program.get", {
      projectId: w.granted.projectId,
      programId: w.granted.programId,
    });
    expect(program.isError).not.toBe(true);
    expect(program.structuredContent?.ok).toBe(true);
    expect(program.structuredContent?.program).toBeDefined();

    const status = await w.call("program.status", w.granted);
    expect(status.isError).not.toBe(true);
    expect(status.structuredContent?.ok).toBe(true);
    expect((status.structuredContent as { run: { runId: string } }).run.runId).toBe(
      w.granted.runId,
    );
    expect(status.structuredContent?.nodes).toHaveLength(before.nodes);

    const activity = await w.call("run.activity", w.granted);
    expect(activity.isError).not.toBe(true);
    expect(activity.structuredContent?.ok).toBe(true);

    expect(await counts(w.stores, w.granted)).toEqual(before);
  });

  it("refuses an ungranted project's run on every read tool", async () => {
    const w = await world();
    const before = await counts(w.stores, w.ungranted);
    for (const [name, args] of [
      ["program.get", { projectId: w.ungranted.projectId, programId: w.ungranted.programId }],
      ["program.status", w.ungranted],
      ["run.activity", w.ungranted],
    ] as const) {
      const result = await w.call(name, { ...args });
      expect(result.isError, name).toBe(true);
      expect(result.structuredContent?.ok, name).toBe(false);
      expect(result.structuredContent?.status, name).toBe(403);
    }
    expect(await counts(w.stores, w.ungranted)).toEqual(before);
  });

  it("still refuses unattached reads that name no run", async () => {
    const w = await world();
    const result = await w.call("program.status");
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.code).toBe("not_attached");
  });
});
