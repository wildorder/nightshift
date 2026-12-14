/**
 * Starting a program's run on the control plane alone (`program.start`): a
 * person's act, decided by `enforce` before this runs. The work is
 * `planStart`'s.
 */
import { StartProgramRequestSchema } from "@nightshift/contracts";
import { parseBody } from "../http.js";
import { programScopeFrom } from "../params.js";
import type { Handler } from "../router.js";
import { planStart } from "../runner/plan-start.js";

export const startProgram: Handler = async ({ deps, request, params, principal }) =>
  planStart(
    deps,
    principal,
    programScopeFrom(params),
    parseBody(StartProgramRequestSchema, request.body ?? {}),
  );
