/**
 * Starting a program's run on the control plane alone (`program.start`).
 *
 * The route, the contract and the authorization exist; the behaviour does not
 * yet. The request is parsed so a malformed one is a 400, and a well-formed one
 * is a 501 until the start is built.
 */
import { StartProgramRequestSchema } from "@nightshift/contracts";
import { HttpError, parseBody } from "../http.js";
import type { Handler } from "../router.js";

export const startProgram: Handler = async ({ request }) => {
  parseBody(StartProgramRequestSchema, request.body ?? {});
  throw new HttpError(501, "not_implemented", "starting a program's run is not implemented yet");
};
