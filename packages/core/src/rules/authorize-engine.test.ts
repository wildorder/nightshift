/**
 * The engine's table and the generation fence (P10, D-P10-18, D-P10-20).
 */
import type { OrgId, Principal } from "@nightshift/contracts";
import { describe, expect, it } from "vitest";
import { createFixturePair } from "../testing/factories.js";
import {
  ALL_OPERATIONS,
  type AuthorizationTarget,
  authorize,
  ENGINE_ACCESS,
  type Operation,
  READ_OPERATIONS,
} from "./authorize.js";
import { EXECUTION_NODE_STATUSES } from "./transitions.js";

const [here, elsewhere] = createFixturePair();
const OWN_NODE = here.ids.next("node");
const OTHER_NODE = here.ids.next("node");
const OWN_AGENT = here.ids.next("agent");

/** `null` is a token that carries no generation at all. */
const engine = (generation: number | null = 2): Principal => ({
  kind: "execution",
  ...here.scope,
  nodeId: OWN_NODE,
  agentId: OWN_AGENT,
  role: "engine",
  ...(generation === null ? {} : { generation }),
});

const target = (overrides: Partial<AuthorizationTarget> = {}): AuthorizationTarget => ({
  orgId: "org_00000000000000000000000001" as OrgId,
  ...here.scope,
  nodeId: OTHER_NODE,
  agentId: here.ids.next("agent"),
  requestedNodeStatus: "verified",
  currentGeneration: 2,
  branch: "nightshift/develop",
  lineBranchOfProgram: "nightshift/develop",
  callerRunLive: true,
  ...overrides,
});

/** Exactly what the engine may never do, whatever the target. */
const FORBIDDEN: readonly Operation[] = [
  "project.list",
  "project.put",
  "program.put",
  "program.ratify",
  "program.start",
  "planDraft.answer",
  "planDraft.requestChanges",
  "planDraft.decline",
  "program.createPlanUploadUrl",
  "artifact.createDownloadUrl",
  "orgConfig.get",
  "orgConfig.put",
  "dispatch.create",
  "dispatch.pause",
  "dispatch.cancel",
  "dispatch.resume",
  "publication.retry",
  // P25: a person sends parked ranges back; the line's own engine never does.
  "line.requeue",
  // S-01: accepting or discarding what waits at the door is a person's decision too.
  "line.accept",
  "line.discard",
  // S-02: reverting a program off the line is a person's decision.
  "line.revert",
  "computeRecommendation.get",
  "warmCache.get",
  "orgCredential.put",
  "feedback.get",
  "feedback.put",
  "feedback.listByProgram",
  "completion.get",
  "completion.put",
  "completion.listByRun",
  "completion.listByProject",
  "orgCredential.list",
  "projectSecret.put",
  "projectSecret.list",
  "projectSecret.delete",
  "orgGithub.put",
  "orgGithub.get",
  "orgGithub.delete",
  "githubApp.get",
  "scopedToken.create",
  "scopedToken.list",
  "scopedToken.revoke",
  "scopedToken.getSelf",
];

describe("the engine's table (D-P10-20)", () => {
  it("forbids exactly the human's operations: planning, the org, and keys", () => {
    const forbidden = ALL_OPERATIONS.filter(
      (operation) => ENGINE_ACCESS[operation] === "forbidden",
    );
    expect(forbidden.sort()).toEqual([...FORBIDDEN].sort());
  });

  it("reaches the project and the program only for what the run needs to read or record", () => {
    for (const operation of [
      "project.get",
      "program.list",
      "gateHealth.get",
      "gateHealth.put",
    ] as const) {
      expect(ENGINE_ACCESS[operation], operation).toBe("own_project");
    }
    for (const operation of [
      "program.get",
      "program.getPlanDocument",
      "prerequisite.list",
      "prerequisite.put",
    ] as const) {
      expect(ENGINE_ACCESS[operation], operation).toBe("own_program");
    }
  });

  it("reaches every record of its own run, and never narrows to a node or an agent", () => {
    for (const operation of ALL_OPERATIONS) {
      const access = ENGINE_ACCESS[operation];
      expect(
        ["forbidden", "own_project", "own_project_line", "own_program", "own_run"],
        operation,
      ).toContain(access);
    }
  });

  it.each(ALL_OPERATIONS)("decides %s within its own run as the table says", (operation) => {
    const result = authorize(engine(), operation, target());
    if (ENGINE_ACCESS[operation] === "forbidden") {
      expect(result).toMatchObject({
        allowed: false,
        reason: "execution_forbidden_operation",
      });
    } else {
      expect(result).toEqual({ allowed: true });
    }
  });

  it.each(ALL_OPERATIONS)("refuses %s in another program", (operation) => {
    const result = authorize(
      engine(),
      operation,
      target({ ...elsewhere.scope, nodeId: OTHER_NODE }),
    );
    expect(result.allowed).toBe(false);
  });

  // D-P10-29: an earlier run of the same program is the program's memory (its
  // rulings, the strands it finished). The engine reads it; it never writes it.
  const siblingRun = { ...here.scope, runId: here.ids.next("run") };
  // The run-scoped writes. Its program's prerequisites and its project's gate
  // health are the program's and the project's records, not a run's.
  const writes = ALL_OPERATIONS.filter(
    (operation) => !READ_OPERATIONS.has(operation) && ENGINE_ACCESS[operation] === "own_run",
  );

  it.each(
    ALL_OPERATIONS.filter(
      (operation) => READ_OPERATIONS.has(operation) && ENGINE_ACCESS[operation] !== "forbidden",
    ),
  )("reads %s in another run of its own program (D-P10-29)", (operation) => {
    expect(authorize(engine(), operation, target({ ...siblingRun }))).toEqual({
      allowed: true,
    });
  });

  it.each(writes)("refuses %s in another run of its own program (D-P10-29)", (operation) => {
    expect(authorize(engine(), operation, target({ ...siblingRun })).allowed).toBe(false);
  });

  it("reads no record narrower than its program, and writes none wider than its run", () => {
    for (const operation of ALL_OPERATIONS) {
      if (READ_OPERATIONS.has(operation)) {
        expect(ENGINE_ACCESS[operation], operation).not.toBe("own_run");
      }
    }
    expect(writes).toContain("node.put");
    expect(writes).toContain("decision.put");
  });

  it("may ask a node to take any status: it is what asserts verified", () => {
    for (const status of EXECUTION_NODE_STATUSES) {
      expect(authorize(engine(), "node.put", target({ requestedNodeStatus: status }))).toEqual({
        allowed: true,
      });
    }
    const { requestedNodeStatus: _status, ...noStatus } = target();
    expect(authorize(engine(), "node.put", noStatus)).toMatchObject({
      allowed: false,
    });
  });

  it("lists its own project's programs, for the report it publishes at finish, and no other's (2026-10-26)", () => {
    expect(
      authorize(engine(), "program.list", {
        projectId: here.scope.projectId,
        currentGeneration: 2,
      }),
    ).toEqual({ allowed: true });
    expect(
      authorize(engine(), "program.list", {
        projectId: elsewhere.scope.projectId,
        currentGeneration: 2,
      }),
    ).toMatchObject({ allowed: false, reason: "execution_out_of_scope" });
  });

  it("reads and writes its own project's gate health, from any run of it (D-P15-07)", () => {
    for (const operation of ["gateHealth.get", "gateHealth.put"] as const) {
      expect(
        authorize(engine(), operation, {
          projectId: here.scope.projectId,
          currentGeneration: 2,
        }),
      ).toEqual({
        allowed: true,
      });
      expect(
        authorize(engine(), operation, {
          projectId: elsewhere.scope.projectId,
          currentGeneration: 2,
        }),
      ).toMatchObject({ allowed: false, reason: "execution_out_of_scope" });
    }
  });

  it("mints its workers' tokens within its run, which no other execution may", () => {
    expect(authorize(engine(), "agent.mintToken", target())).toEqual({
      allowed: true,
    });
  });
});

describe("the generation fence (D-P10-18)", () => {
  const writes = ALL_OPERATIONS.filter(
    (operation) =>
      !READ_OPERATIONS.has(operation) &&
      (ENGINE_ACCESS[operation] === "own_run" || ENGINE_ACCESS[operation] === "own_project"),
  );

  it("names a write for every operation that is not a read", () => {
    expect(writes).toContain("node.put");
    expect(writes).toContain("gateHealth.put");
    expect(writes).not.toContain("gateHealth.get");
    expect(writes).toContain("dispatch.heartbeat");
    expect(writes).toContain("publication.request");
    expect(writes).not.toContain("dispatch.get");
  });

  it.each(writes)("refuses %s under a stale generation", (operation) => {
    expect(authorize(engine(1), operation, target({ currentGeneration: 2 }))).toMatchObject({
      allowed: false,
      reason: "stale_generation",
    });
    // A token from the future is as wrong as one from the past.
    expect(authorize(engine(3), operation, target({ currentGeneration: 2 }))).toMatchObject({
      allowed: false,
      reason: "stale_generation",
    });
  });

  it.each(writes)("fails closed on %s when the generation is unresolved", (operation) => {
    const { currentGeneration: _generation, ...unresolved } = target();
    expect(authorize(engine(), operation, unresolved)).toMatchObject({
      allowed: false,
      reason: "stale_generation",
    });
    expect(authorize(engine(null), operation, target())).toMatchObject({
      allowed: false,
      reason: "stale_generation",
    });
  });

  it("lets a superseded engine read, so it can learn it is superseded", () => {
    for (const operation of ["dispatch.get", "run.get", "node.list", "gateHealth.get"] as const) {
      expect(authorize(engine(1), operation, target({ currentGeneration: 2 }))).toEqual({
        allowed: true,
      });
    }
  });

  it("does not apply to any other role", () => {
    const worker: Principal = {
      kind: "execution",
      ...here.scope,
      nodeId: OTHER_NODE,
      agentId: OWN_AGENT,
      role: "worker",
      generation: 1,
    };
    expect(
      authorize(worker, "event.append", target({ currentGeneration: 2, nodeId: OTHER_NODE })),
    ).toEqual({ allowed: true });
  });

  it("never carries a credential in a refusal detail", () => {
    const refusal = authorize(engine(1), "node.put", target());
    expect(refusal.allowed).toBe(false);
    if (!refusal.allowed) expect(refusal.detail).not.toMatch(/token:|bearer|eyJ/i);
  });
});

describe("the engine and measurement summaries (P20)", () => {
  it("writes within its run and reads across its program", () => {
    expect(ENGINE_ACCESS["measurement.put"]).toBe("own_run");
    expect(ENGINE_ACCESS["measurement.get"]).toBe("own_program");
    expect(ENGINE_ACCESS["measurement.listByNode"]).toBe("own_program");
    expect(ENGINE_ACCESS["measurement.listByRun"]).toBe(ENGINE_ACCESS["artifact.list"]);
    expect(authorize(engine(), "measurement.put", target())).toEqual({
      allowed: true,
    });
  });
});

/** A target with the named stored facts left unresolved. */
const without = (...omitted: (keyof AuthorizationTarget)[]): AuthorizationTarget => {
  const bare: Record<string, unknown> = { ...target() };
  for (const key of omitted) delete bare[key];
  return bare as AuthorizationTarget;
};

const LINE_OPERATIONS: readonly Operation[] = [
  "line.get",
  "line.takeBatch",
  "line.settle",
  "line.attempt",
  "line.revert_attempt",
  "line.push",
  "line.createBundleUploadUrl",
];

describe("the line run's engine (own_project_line)", () => {
  it.each(LINE_OPERATIONS)("%s is own_project_line for the engine only", (operation) => {
    expect(ENGINE_ACCESS[operation]).toBe("own_project_line");
  });

  it.each(LINE_OPERATIONS)("allows %s on its own project and line branch", (operation) => {
    expect(authorize(engine(), operation, target())).toEqual({
      allowed: true,
    });
  });

  it.each(LINE_OPERATIONS)(
    "refuses %s on another branch, project, or without the facts",
    (operation) => {
      const refused = (overrides: Partial<AuthorizationTarget>) =>
        authorize(engine(), operation, target(overrides)).allowed;
      const refusedWithout = (key: keyof AuthorizationTarget) =>
        authorize(engine(), operation, without(key)).allowed;
      expect(refused({ branch: "other" })).toBe(false);
      expect(refused({ projectId: elsewhere.scope.projectId })).toBe(false);
      expect(refusedWithout("lineBranchOfProgram")).toBe(false);
      expect(refusedWithout("branch")).toBe(false);
      expect(refused({ lineBranchOfProgram: "other" })).toBe(false);
    },
  );

  it.each(LINE_OPERATIONS.filter((operation) => !READ_OPERATIONS.has(operation)))(
    "refuses the write %s for a stale generation, an ended run, or an unknown fact",
    (operation) => {
      expect(authorize(engine(1), operation, target())).toMatchObject({
        allowed: false,
        reason: "stale_generation",
      });
      expect(authorize(engine(), operation, without("currentGeneration")).allowed).toBe(false);
      expect(authorize(engine(), operation, target({ callerRunLive: false })).allowed).toBe(false);
      expect(authorize(engine(), operation, without("callerRunLive")).allowed).toBe(false);
    },
  );

  it("lets line.get read regardless of generation or run liveness", () => {
    expect(
      authorize(engine(1), "line.get", target({ callerRunLive: false, currentGeneration: 5 })),
    ).toEqual({ allowed: true });
  });
});
