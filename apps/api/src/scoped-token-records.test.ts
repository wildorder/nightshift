/**
 * What a scoped token reads of a granted project's records (S-01, J5 (c)).
 *
 * Every read carries the minted token as its bearer. The records were seeded
 * under the operator, as setup; the token only reads them.
 */
import { ArtifactDownloadResponseSchema } from "@nightshift/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ARTIFACT_TEXT,
  type ScopedTokenWorld,
  startScopedTokenWorld,
} from "./testing/scoped-token-world.js";

let w: ScopedTokenWorld;
let token: string;

beforeAll(async () => {
  w = await startScopedTokenWorld();
  token = (await w.mint()).token;
});

afterAll(async () => {
  await w?.close();
});

const items = (json: unknown): readonly Record<string, unknown>[] =>
  (json as { items: Record<string, unknown>[] }).items;

describe("a token lists a granted run's records", () => {
  const run = () =>
    `/projects/${w.granted.projectId}/programs/${w.granted.programId}/runs/${w.granted.runId}`;

  it("lists the run's nodes", async () => {
    const answer = await w.as(token, "GET", `${run()}/nodes`);
    expect(answer.status).toBe(200);
    expect(items(answer.json).map((n) => n.executionNodeId)).toContain(w.granted.nodeId);
  });

  it("lists the run's decisions, and reads one", async () => {
    const list = await w.as(token, "GET", `${run()}/decisions`);
    expect(list.status).toBe(200);
    expect(items(list.json).map((d) => d.decisionId)).toEqual([w.granted.decisionId]);
    const one = await w.as(token, "GET", `${run()}/decisions/${w.granted.decisionId}`);
    expect(one.status).toBe(200);
  });

  it("lists a node's verifications, and reads one", async () => {
    const list = await w.as(token, "GET", `${run()}/nodes/${w.granted.nodeId}/verifications`);
    expect(list.status).toBe(200);
    expect(items(list.json).map((v) => v.verificationId)).toEqual([w.granted.verificationId]);
    const one = await w.as(token, "GET", `${run()}/verifications/${w.granted.verificationId}`);
    expect(one.status).toBe(200);
  });

  it("lists the run's events", async () => {
    const answer = await w.as(token, "GET", `${run()}/events`);
    expect(answer.status).toBe(200);
    expect(items(answer.json)).toHaveLength(1);
  });

  it("reads the run's feedback and completion records", async () => {
    const feedback = await w.as(token, "GET", `${run()}/feedback`);
    expect(feedback.status).toBe(200);
    expect(feedback.json).toMatchObject({ runId: w.granted.runId, verdict: "worked" });

    const byProgram = await w.as(
      token,
      "GET",
      `/projects/${w.granted.projectId}/programs/${w.granted.programId}/feedback`,
    );
    expect(byProgram.status).toBe(200);
    expect(items(byProgram.json)).toHaveLength(1);

    const byRun = await w.as(token, "GET", `${run()}/completion-histories`);
    expect(byRun.status).toBe(200);
    const byProject = await w.as(
      token,
      "GET",
      `/projects/${w.granted.projectId}/completion-histories`,
    );
    expect(byProject.status).toBe(200);
    for (const list of [byRun, byProject]) {
      expect(items(list.json).map((c) => c.completionHistoryId)).toEqual([
        w.granted.completionHistoryId,
      ]);
    }
    const one = await w.as(
      token,
      "GET",
      `${run()}/completion-histories/${w.granted.completionHistoryId}`,
    );
    expect(one.status).toBe(200);
  });

  it("opens an artifact's body through a signed download URL", async () => {
    const list = await w.as(token, "GET", `${run()}/artifacts`);
    expect(items(list.json).map((a) => a.artifactId)).toEqual([w.granted.artifactId]);

    const signed = await w.as(
      token,
      "POST",
      `${run()}/artifacts/${w.granted.artifactId}/download-url`,
    );
    expect(signed.status).toBe(200);
    const target = ArtifactDownloadResponseSchema.parse(signed.json);
    // The bytes come from the local object store, not through the control plane.
    const bytes = await fetch(target.url);
    expect(bytes.status).toBe(200);
    expect(await bytes.text()).toBe(ARTIFACT_TEXT);
  });
});

describe("a token reads nothing of a project it was not granted", () => {
  it.each([
    ["an ungranted project", () => w.ungranted],
    ["another org's project", () => w.foreign],
  ])("%s", async (_label, project) => {
    const p = project();
    const run = `/projects/${p.projectId}/programs/${p.programId}/runs/${p.runId}`;
    for (const path of [
      `${run}/nodes`,
      `${run}/decisions`,
      `${run}/events`,
      `${run}/feedback`,
      `${run}/completion-histories`,
      `${run}/artifacts`,
      `${run}/nodes/${p.nodeId}/verifications`,
    ]) {
      expect((await w.as(token, "GET", path)).status, path).toBe(403);
    }
    const signed = await w.as(token, "POST", `${run}/artifacts/${p.artifactId}/download-url`);
    expect(signed.status).toBe(403);
  });
});
