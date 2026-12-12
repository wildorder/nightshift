/**
 * A person's acts on a plan draft, over the control plane: answering a decision,
 * requesting changes, declining, and starting the run (D-01, D-04).
 *
 * Browser-safe: no `node:` import, so the Studio bundles it through `./browser`
 * and the Node planning client delegates to it, so the request shapes live once.
 * A refusal surfaces as the transport's `ControlPlaneError`, the plane's code and
 * message intact.
 */
import {
  type PlanDraft,
  type PlanDraftAnswerBody,
  PlanDraftSchema,
  type PlanDraftVersionResponse,
  PlanDraftVersionResponseSchema,
  type StartProgramRequest,
  type StartProgramResponse,
} from "@nightshift/contracts";
import type { ProgramScope } from "@nightshift/core";
import { routes } from "./routes.js";
import { startProgram } from "./start.js";
import { send, type Transport } from "./transport.js";

export interface PlanActsClient {
  /** Answers one decision on the latest version; the plane makes the new version. */
  answer(scope: ProgramScope, body: PlanDraftAnswerBody): Promise<PlanDraftVersionResponse>;
  requestChanges(scope: ProgramScope, version: number, note: string): Promise<PlanDraft>;
  decline(scope: ProgramScope, version: number, note?: string): Promise<PlanDraft>;
  /** Ratifies, branches and dispatches on the plane alone (`program.start`). */
  start(scope: ProgramScope, request?: StartProgramRequest): Promise<StartProgramResponse>;
}

export interface HttpPlanActsOptions {
  readonly transport: Transport;
}

export const createHttpPlanActs = ({ transport }: HttpPlanActsOptions): PlanActsClient => ({
  answer: async (scope, body) =>
    PlanDraftVersionResponseSchema.parse(
      await send(transport, { method: "POST", path: routes.planDraftAnswers(scope), body }, [201]),
    ),

  requestChanges: async (scope, version, note) =>
    PlanDraftSchema.parse(
      await send(transport, {
        method: "POST",
        path: routes.planDraftChangeRequests(scope),
        body: { version, note },
      }),
    ),

  decline: async (scope, version, note) =>
    PlanDraftSchema.parse(
      await send(transport, {
        method: "POST",
        path: routes.planDraftDecline(scope),
        body: { version, ...(note === undefined ? {} : { note }) },
      }),
    ),

  start: (scope, request) => startProgram(transport, scope, request),
});
