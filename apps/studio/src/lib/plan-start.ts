/**
 * What the plan page's run control says before it asks (D-01): the tier a start
 * defaults to, what it would cost at most, which corrections wait on the owner,
 * and why the control is disabled. Pure; the plane decides the start itself.
 */
import {
  type ComputeCeilings,
  type ComputeTier,
  DEFAULT_COMPUTE_CEILINGS,
  type Decision,
  type OrgConfig,
  type PlanDraftCheck,
  type PlanDraftState,
  type ProgramContract,
} from "@nightshift/contracts";
import { estimateUsd, runHoursOf, unconfirmedCorrections } from "@nightshift/core";

/** The contract's compute tier, else the plane's own fallback (`plan-start.ts` in the API). */
export const defaultStartTier = (contract: ProgramContract | undefined): ComputeTier =>
  contract?.compute?.tier ?? "good";

export interface StartCost {
  readonly ceilings: ComputeCeilings;
  readonly hours: number;
  readonly estimated: number;
}

/** The CLI's `dispatchCost`: the org's ceilings (or the defaults) bound the hours, the tier prices them. */
export const startCost = (
  contract: Pick<ProgramContract, "costPolicy">,
  orgConfig: Pick<OrgConfig, "compute"> | undefined,
  tier: ComputeTier,
): StartCost => {
  const ceilings = orgConfig?.compute ?? DEFAULT_COMPUTE_CEILINGS;
  const hours = runHoursOf(contract.costPolicy.maxWallClockSeconds, ceilings);
  return { ceilings, hours, estimated: estimateUsd(tier, hours) };
};

/** The corrected decisions the owner must confirm by name, as the plane's start asks. */
export const pendingConfirmations = (corrected: readonly Decision[]): readonly Decision[] =>
  unconfirmedCorrections(corrected, []);

/** Why the run control is disabled, or `undefined` when it may be used. */
export const runDisabledReason = (input: {
  readonly portAvailable: boolean;
  readonly state: PlanDraftState;
  readonly check: PlanDraftCheck | null | undefined;
}): string | undefined => {
  if (!input.portAvailable) return "this Studio has no way to start a run";
  if (input.state === "declined") return "this draft was declined";
  if (input.check === undefined) return "the plane's check of this version is still loading";
  if (input.check === null) return "the plane's check of this version is unavailable";
  if (!input.check.ready) return "the plane's check does not find this version ready";
  return undefined;
};
