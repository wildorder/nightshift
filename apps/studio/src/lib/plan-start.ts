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

/**
 * What the Studio knows of the organisation's config: a read that found a record,
 * a read that succeeded and found none (the plane then uses the defaults), or no
 * read at all (failed, or the acting org is unknown) so the ceilings are not known.
 */
export type OrgConfigRead =
  | { readonly read: "found"; readonly orgConfig: Pick<OrgConfig, "compute"> }
  | { readonly read: "absent" }
  | { readonly read: "unread" };

/**
 * The CLI's `dispatchCost`: the org's ceilings (or the defaults when the read found
 * no record) bound the hours, the tier prices them. Undefined when the ceilings
 * were not read: a default-priced figure could sit below what the plane admits.
 */
export const startCost = (
  contract: Pick<ProgramContract, "costPolicy">,
  org: OrgConfigRead,
  tier: ComputeTier,
): StartCost | undefined => {
  if (org.read === "unread") return undefined;
  const ceilings =
    (org.read === "found" ? org.orgConfig.compute : undefined) ?? DEFAULT_COMPUTE_CEILINGS;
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
  /** `loading` while the read is in flight; otherwise how it ended. */
  readonly orgConfig: OrgConfigRead["read"] | "loading";
}): string | undefined => {
  if (!input.portAvailable) return "this Studio has no way to start a run";
  if (input.state === "declined") return "this draft was declined";
  if (input.check === undefined) return "the plane's check of this version is still loading";
  if (input.check === null) return "the plane's check of this version is unavailable";
  if (!input.check.ready) return "the plane's check does not find this version ready";
  if (input.orgConfig === "loading") return "reading the organisation's ceilings";
  if (input.orgConfig === "unread")
    return "the organisation's ceilings could not be read; the cost cannot be said";
  return undefined;
};
