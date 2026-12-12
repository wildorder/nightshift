import {
  createFixtures,
  makeDispatch,
  makePlanDraft,
  makePlanDraftVersion,
  rejectionOf,
} from "@nightshift/core";
import { describe, expect, it } from "vitest";
import { createHttpDispatchControls } from "./dispatch-controls.js";
import { ControlPlaneError } from "./errors.js";
import { createHttpPlanActs } from "./plan-acts.js";
import { routes } from "./routes.js";
import type { ControlPlaneRequest, ControlPlaneResponse, Transport } from "./transport.js";

const recording = (answer: ControlPlaneResponse) => {
  const calls: ControlPlaneRequest[] = [];
  const transport: Transport = async (request) => {
    calls.push(request);
    return answer;
  };
  return { transport, calls };
};

const refusing =
  (status: number, code: string, message: string): Transport =>
  async () => ({
    status,
    body: { error: { code, message } },
  });

const f = createFixtures();
const scope = f.scope;
const HEAD = "a".repeat(40);

describe("createHttpPlanActs", () => {
  it("answers a decision with a POST that expects 201", async () => {
    const version = makePlanDraftVersion(f, { version: 2 });
    const { transport, calls } = recording({
      status: 201,
      body: { version, check: { ready: true } },
    });
    const body = { decisionId: "d1", answer: "yes", rationale: "because", basedOn: 1 };
    expect(await createHttpPlanActs({ transport }).answer(scope, body)).toEqual({
      version,
      check: { ready: true },
    });
    expect(calls).toEqual([{ method: "POST", path: routes.planDraftAnswers(scope), body }]);
  });

  it("requests changes, declines and starts", async () => {
    const draft = makePlanDraft(f);
    const { transport, calls } = recording({ status: 200, body: draft });
    const acts = createHttpPlanActs({ transport });
    expect(await acts.requestChanges(scope, 1, "tighten it")).toEqual(draft);
    expect(await acts.decline(scope, 1)).toEqual(draft);
    await acts.decline(scope, 1, "no");
    expect(calls).toEqual([
      {
        method: "POST",
        path: routes.planDraftChangeRequests(scope),
        body: { version: 1, note: "tighten it" },
      },
      { method: "POST", path: routes.planDraftDecline(scope), body: { version: 1 } },
      { method: "POST", path: routes.planDraftDecline(scope), body: { version: 1, note: "no" } },
    ]);

    const started = recording({ status: 200, body: {} });
    await createHttpPlanActs({ transport: started.transport })
      .start(scope, { version: 2, expectedHead: HEAD })
      .catch(() => undefined);
    expect(started.calls).toEqual([
      { method: "POST", path: routes.starts(scope), body: { version: 2, expectedHead: HEAD } },
    ]);
  });

  it("throws the plane's code and message on a refusal", async () => {
    const acts = createHttpPlanActs({
      transport: refusing(409, "irreversible_unconfirmed", "decision d1 is irreversible"),
    });
    for (const act of [
      () => acts.answer(scope, { decisionId: "d1", answer: "x" }),
      () => acts.requestChanges(scope, 1, "n"),
      () => acts.decline(scope, 1),
      () => acts.start(scope),
    ]) {
      const error = await rejectionOf(act());
      expect(error).toBeInstanceOf(ControlPlaneError);
      expect(error).toMatchObject({
        status: 409,
        code: "irreversible_unconfirmed",
        message: "decision d1 is irreversible",
      });
    }
  });
});

describe("createHttpDispatchControls", () => {
  it("posts pause, cancel and resume to the dispatch routes", async () => {
    const dispatch = makeDispatch(f);
    const { transport, calls } = recording({ status: 200, body: dispatch });
    const controls = createHttpDispatchControls({ transport });
    expect(await controls.pause(f.scope)).toEqual(dispatch);
    await controls.cancel(f.scope);
    await controls.resume(f.scope);
    expect(calls).toEqual([
      { method: "POST", path: routes.dispatchPause(f.scope) },
      { method: "POST", path: routes.dispatchCancel(f.scope) },
      { method: "POST", path: routes.dispatchResume(f.scope) },
    ]);
  });

  it("throws the plane's code and message on a refusal", async () => {
    const controls = createHttpDispatchControls({
      transport: refusing(409, "cannot_resume", "no snapshot was retained for this run"),
    });
    const error = await rejectionOf(controls.resume(f.scope));
    expect(error).toBeInstanceOf(ControlPlaneError);
    expect(error).toMatchObject({
      code: "cannot_resume",
      message: "no snapshot was retained for this run",
    });
  });
});
