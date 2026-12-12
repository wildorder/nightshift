/**
 * Starting a program's run on the control plane alone (`program.start`).
 *
 * Browser-safe: no `node:` import, so the Studio bundles it through
 * `./browser` and the Node planning client delegates to it.
 */
import {
  type StartProgramRequest,
  type StartProgramResponse,
  StartProgramResponseSchema,
} from "@nightshift/contracts";
import type { ProgramScope } from "@nightshift/core";
import { routes } from "./routes.js";
import { send, type Transport } from "./transport.js";

/** Asks the plane to ratify, make the branch and dispatch; answers what it did. */
export const startProgram = async (
  transport: Transport,
  scope: ProgramScope,
  request: StartProgramRequest = {},
): Promise<StartProgramResponse> =>
  StartProgramResponseSchema.parse(
    await send(transport, { method: "POST", path: routes.starts(scope), body: request }),
  );
