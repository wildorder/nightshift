/**
 * What `nightshift remote status` shows of a dispatch (P10, P16), over the fake control plane.
 * `run --remote`'s start is `test/src/cli/run-remote.test.ts`'s.
 */
import { createFixtures, type Fixtures, makeDispatch, makeEvent } from "@nightshift/core";
import { createInMemoryStores } from "@nightshift/persistence/memory";
import { describe, expect, it } from "vitest";
import { describeDispatch, environmentFaultOfRun } from "./remote.js";

describe("remote status (P16 SC-07)", () => {
  it("shows a failed dispatch's code and message", () => {
    const f = createFixtures();
    const lines = describeDispatch(
      makeDispatch(f, {
        status: "failed",
        failure: {
          code: "setup_failed",
          message: "the workspace could not be prepared: setup install exited 1",
        },
      }),
    );
    expect(lines[0]).toContain(": failed,");
    expect(lines).toContain(
      "  failure setup_failed: the workspace could not be prepared: setup install exited 1",
    );
  });

  it("says a dispatch is waiting for EC2 capacity, until when, and what EC2 said", () => {
    const lines = describeDispatch(
      makeDispatch(createFixtures(), {
        status: "requested",
        capacityWait: {
          since: "2026-11-17T18:23:00.000Z",
          attempts: 3,
          nextAttemptAt: "2026-11-17T18:30:00.000Z",
          lastRefusal: "c8id.2xlarge in us-west-2a: no capacity",
        },
      }),
    ).join("\n");
    expect(lines).toContain("waiting for EC2 capacity since 2026-11-17T18:23:00.000Z (3 attempts)");
    expect(lines).toContain(
      "next try at 2026-11-17T18:30:00.000Z, giving up 120 minutes after the first",
    );
    expect(lines).toContain("last refusal: c8id.2xlarge in us-west-2a: no capacity");
  });

  it("says nothing of a failure when there is none", () => {
    const lines = describeDispatch(makeDispatch(createFixtures(), { status: "running" }));
    expect(lines.some((line) => line.includes("failure"))).toBe(false);
  });

  const fault = {
    baseCommit: "c".repeat(40),
    referenceNode: "24.4.1",
    machineNode: "18.20.4",
    gates: [
      {
        id: "unit",
        command: "npm test",
        kind: "check" as const,
        reference: "passed" as const,
        machine: "failed" as const,
        referenceTail: "Tests  12 passed (12)",
        machineTail: "TypeError: fetch is not a function",
      },
    ],
  };
  const faulted = (f: Fixtures) =>
    makeDispatch(f, {
      status: "failed",
      failure: {
        code: "environment_fault",
        message:
          "environment fault: unit (`npm test`) passed in the reference audit of cccccccc and failed " +
          "on this machine (Node 24.4.1 on the reference, 18.20.4 on the machine).",
      },
    });

  it("says an environment fault's cause, and shows it side by side from the run's events", () => {
    const lines = describeDispatch(faulted(createFixtures()), fault as never);
    expect(lines).toContain(
      "  failure environment_fault: environment fault: unit (`npm test`) passed in the reference audit " +
        "of cccccccc and failed on this machine (Node 24.4.1 on the reference, 18.20.4 on the machine).",
    );
    expect(lines.some((line) => line.startsWith("  cause: the machine, not the project."))).toBe(
      true,
    );
    const text = lines.join("\n");
    expect(text).toContain(
      "    | Gate | Command | Reference (Node 24.4.1) | Machine (Node 18.20.4) |",
    );
    expect(text).toContain("    | `unit` | `npm test` | passed | failed |");
    expect(text).toContain("    Tests  12 passed (12)");
    expect(text).toContain("    TypeError: fetch is not a function");
  });

  it("still says the cause when the run's events cannot be read", () => {
    const lines = describeDispatch(faulted(createFixtures()));
    expect(lines.some((line) => line.startsWith("  failure environment_fault: "))).toBe(true);
    expect(lines.some((line) => line.startsWith("  cause: the machine, not the project."))).toBe(
      true,
    );
    expect(lines.some((line) => line.includes("| Gate |"))).toBe(false);
  });

  it("reads the fault from every part of the run's environment.fault events", async () => {
    const f = createFixtures();
    const stores = createInMemoryStores();
    const second = { ...fault.gates[0], id: "lint", command: "npm run lint" };
    await stores.events.append(
      makeEvent(f, {
        type: "environment.fault",
        source: "control-plane",
        payload: { ...fault, part: 1, parts: 2 },
      }),
    );
    await stores.events.append(
      makeEvent(f, {
        type: "environment.fault",
        source: "control-plane",
        payload: { ...fault, gates: [second], part: 2, parts: 2 },
      }),
    );
    const read = await environmentFaultOfRun({ stores }, f.scope);
    expect(read?.gates.map((gate) => gate.id)).toEqual(["unit", "lint"]);
    expect(read).not.toHaveProperty("part");

    const failing = {
      ...stores,
      events: {
        ...stores.events,
        listByRun: async () => {
          throw new Error("the control plane is unreachable");
        },
      },
    };
    expect(await environmentFaultOfRun({ stores: failing }, f.scope)).toBeUndefined();
  });
});

describe("remote status says how far through its wall clock a run is (2026-10-21)", () => {
  const spend = (ceilingSeconds?: number) => ({
    estimatedUsd: 10.91,
    meteredUsd: 10.03,
    meteredSeconds: 1324 * 60,
    ...(ceilingSeconds === undefined ? {} : { ceilingSeconds }),
  });

  it("shows the hours spent, the wall clock and the hours left from the recorded ceiling", () => {
    const lines = describeDispatch(
      makeDispatch(createFixtures(), { status: "running", spend: spend(24 * 3600) }),
    );
    expect(lines[2]).toBe(
      "  metered 1324 min, $10.03 of an estimated $10.91 (22.1 h of the 24.0 h wall clock; 1.9 h left)",
    );
  });

  it("says minutes under an hour, and none left once the clock is spent", () => {
    const f = createFixtures();
    const early = describeDispatch(
      makeDispatch(f, { status: "running", spend: { ...spend(8 * 3600), meteredSeconds: 1500 } }),
    );
    expect(early[2]).toContain("(25 min of the 8.0 h wall clock; 7.6 h left)");
    const spent = describeDispatch(
      makeDispatch(f, {
        status: "stopping",
        spend: { ...spend(8 * 3600), meteredSeconds: 8 * 3600 + 30 },
      }),
    );
    expect(spent[2]).toContain("(8.0 h of the 8.0 h wall clock; none left)");
  });

  it("takes the ceiling worked out for a dispatch from before it was recorded, and says nothing without one", () => {
    const f = createFixtures();
    const dispatch = makeDispatch(f, { status: "running", spend: spend() });
    expect(describeDispatch(dispatch)[2]).toBe("  metered 1324 min, $10.03 of an estimated $10.91");
    expect(describeDispatch(dispatch, undefined, 24 * 3600)[2]).toContain("1.9 h left");
  });
});
