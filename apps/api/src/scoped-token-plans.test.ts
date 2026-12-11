/**
 * A plan written under a real scoped token (S-01, J5 (b)).
 *
 * The documents are uploaded by the token itself through the signed
 * `program.createPlanUploadUrl`, exactly as the http planning client does; the
 * version is written over them and marked for the owner; and what is read back
 * names the scoped principal, with the token's name, as author and as the act's
 * `by`. Nothing here is seeded under the operator.
 */
import { createHash } from "node:crypto";
import { makeProgramContract, planDocumentObjectKey, rejectionOf } from "@nightshift/core";
import { ControlPlaneError } from "@nightshift/persistence/http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ScopedTokenWorld, startScopedTokenWorld } from "./testing/scoped-token-world.js";

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

const PLAN = "# Written outside\n\n### S-01 The only strand\n\nA module exists.\n";
const CONVERSATION = "The planner and its agent agreed on one strand.\n";

let w: ScopedTokenWorld;
let token: string;
let tokenId: string;

beforeAll(async () => {
  w = await startScopedTokenWorld();
  const minted = await w.mint({ name: "outside-planner" });
  token = minted.token;
  tokenId = minted.record.tokenId;
});

afterAll(async () => {
  await w?.close();
});

const contract = () =>
  makeProgramContract(w.granted.f, {
    status: "planning",
    strands: [
      {
        id: "S-01",
        name: "The only strand",
        scope: { summary: "source", includes: ["src/**"], excludes: [] },
        acceptance: ["green"],
        successCriteria: ["SC-01"],
        dependsOn: [],
        prerequisites: [],
      },
    ],
  });

describe("a plan written under a scoped token", () => {
  it("uploads, writes a version, marks it for the owner, and reads it back as the token", async () => {
    const planning = w.planningFor(token);
    const { scope } = w.granted;
    const documents = {
      contract: contract(),
      planText: PLAN,
      conversationText: CONVERSATION,
    };

    const written = await planning.putVersion(scope, documents, null, "outside-plan");
    expect(written.version.version).toBe(1);

    const principal = {
      kind: "scoped",
      tokenId,
      orgId: w.orgId,
      name: "outside-planner",
      role: "planner",
    };
    expect(written.version.author).toEqual(principal);
    expect(written.version.act).toEqual({ kind: "write" });

    // The bytes are the plane's, put there by the token's own signed uploads.
    expect(w.plane.bodies.text(planDocumentObjectKey(scope, written.version.plan.sha256))).toBe(
      PLAN,
    );
    expect(written.version.plan.sha256).toBe(sha256(PLAN));
    expect(written.version.conversation?.sha256).toBe(sha256(CONVERSATION));
    expect(
      w.plane.bodies.text(planDocumentObjectKey(scope, written.version.contract.sha256)),
    ).toContain(scope.programId);

    const marked = await planning.markAwaitingOwner(scope, 1, "ready for the owner");
    expect(marked.state).toBe("awaiting_owner");
    expect(marked.acts).toHaveLength(1);
    expect(marked.acts[0]).toMatchObject({
      kind: "awaiting_owner",
      version: 1,
      by: principal,
      note: "ready for the owner",
    });

    // Read back, under the same token.
    const draft = await planning.getDraft(scope);
    expect(draft?.state).toBe("awaiting_owner");
    expect(draft?.acts.at(-1)?.by).toEqual(principal);
    const read = await planning.getVersion(scope, 1);
    expect(read?.version.author).toEqual(principal);
    expect((await planning.listVersions(scope)).map((v) => v.author)).toEqual([principal]);
    const document = await planning.planDocument(scope, written.version.plan.sha256);
    expect(document?.text).toBe(PLAN);

    // The secret is in no stored record.
    const stored = JSON.stringify(
      await w.stores.planDrafts.getVersion(scope.projectId, scope.programId, 1),
    );
    expect(stored).not.toContain(token);
  });

  it("leaves the plan unratified, and refuses the token every act that is the owner's", async () => {
    const planning = w.planningFor(token);
    const { scope } = w.granted;
    const hash = (await planning.getVersion(scope))?.version.planHash;
    expect(hash).toBeDefined();

    for (const attempt of [
      planning.ratifyVersion(scope, hash ?? ""),
      planning.answerDecision(scope, { decisionId: "d", answer: "a" }),
      planning.requestChanges(scope, 1, "no"),
      planning.decline(scope, 1),
    ]) {
      const refused = (await rejectionOf(attempt)) as ControlPlaneError;
      expect(refused).toBeInstanceOf(ControlPlaneError);
      expect(refused.status).toBe(403);
    }
    expect((await planning.getDraft(scope))?.state).toBe("awaiting_owner");
  });

  it("refuses an upload and a version for a project that is not granted", async () => {
    const planning = w.planningFor(token);
    for (const project of [w.ungranted, w.foreign]) {
      const refused = (await rejectionOf(
        planning.putVersion(project.scope, { contract: contract(), planText: PLAN }, null),
      )) as ControlPlaneError;
      expect(refused).toBeInstanceOf(ControlPlaneError);
      expect(refused.status).toBe(403);
      expect(refused.code).toBe("scoped_out_of_scope");
    }
  });
});
