/**
 * Pausing, cancelling and resuming a run's dispatch, over the control plane.
 *
 * Browser-safe: no `node:` import. A refusal (`cannot_resume`, say) surfaces as
 * the transport's `ControlPlaneError`, the plane's code and message intact.
 */
import { type Dispatch, DispatchSchema } from "@nightshift/contracts";
import type { RunScope } from "@nightshift/core";
import { routes } from "./routes.js";
import { send, type Transport } from "./transport.js";

export interface DispatchControlsClient {
  /** Stops the machine and keeps the run: `stopping` until the runner reports it gone. */
  pause(scope: RunScope): Promise<Dispatch>;
  /** Ends the run; it is `cancelled` once the machine has stopped. */
  cancel(scope: RunScope): Promise<Dispatch>;
  /** Takes a settled dispatch up again from its retained snapshot. */
  resume(scope: RunScope): Promise<Dispatch>;
}

export interface HttpDispatchControlsOptions {
  readonly transport: Transport;
}

export const createHttpDispatchControls = ({
  transport,
}: HttpDispatchControlsOptions): DispatchControlsClient => {
  const post = async (path: string): Promise<Dispatch> =>
    DispatchSchema.parse(await send(transport, { method: "POST", path }));
  return {
    pause: (scope) => post(routes.dispatchPause(scope)),
    cancel: (scope) => post(routes.dispatchCancel(scope)),
    resume: (scope) => post(routes.dispatchResume(scope)),
  };
};
