/**
 * What every page is given (D-P11-07): the store ports, and who is signed in.
 *
 * Pages take `ProjectStores` from this context and nothing else, which is what
 * lets a test mount them over `@nightshift/persistence/memory` with no browser
 * session and no network: the same pages, the same records.
 */
import type {
  ArtifactId,
  CreateScopedTokenRequest,
  CreateScopedTokenResponse,
  OrgId,
  PlanDraftVersionResponse,
  ScopedToken,
  ScopedTokenId,
} from "@nightshift/contracts";
import type { IdGenerator, ProgramScope, ProjectStores, RunScope } from "@nightshift/core";
import type { DispatchControlsClient, PlanActsClient } from "@nightshift/persistence/http/browser";
import { createContext, useContext } from "react";
import type { Identity } from "./auth/session.js";

export interface Studio {
  readonly stores: ProjectStores;
  readonly identity: Identity;
  /**
   * The organisation the session acts for, once known. The API has no identity
   * route: `GET /projects` lists the acting org and only it, so the org of any
   * project it answered *is* the acting org (as `nightshift whoami` reasons);
   * with no projects yet, the claim is the next best word.
   */
  readonly orgId: OrgId | undefined;
  readonly signOut: () => Promise<void>;
  /** Mints the ids the Studio writes under (a reversal's), and the time it writes. */
  readonly ids: IdGenerator;
  readonly now: () => string;
  /**
   * How an artifact's bytes are reached (D-P11-06): a short-lived URL the
   * control plane signs. `undefined` when this composition cannot sign one.
   */
  readonly artifacts?: { downloadUrl(scope: RunScope, artifactId: ArtifactId): Promise<string> };
  /**
   * A program's stored documents (P14): the ratified plan and the kept
   * conversation, by SHA-256. `undefined` text when the control plane holds none.
   */
  readonly documents?: {
    planDocument(scope: ProgramScope, sha256: string): Promise<string | undefined>;
  };
  /**
   * A plan draft's version with the check the plane computed (P21), read-only.
   * `getVersion` does not carry the check. `undefined` when the plane has no such version.
   */
  readonly drafts?: {
    version(scope: ProgramScope, version: number): Promise<PlanDraftVersionResponse | undefined>;
  };
  /**
   * The organisation's scoped tokens (S-01): `ScopedTokensClient` without `self`.
   * `undefined` when this composition has no such port.
   */
  readonly tokens?: {
    list(orgId: OrgId): Promise<readonly ScopedToken[]>;
    create(orgId: OrgId, body: CreateScopedTokenRequest): Promise<CreateScopedTokenResponse>;
    revoke(orgId: OrgId, tokenId: ScopedTokenId): Promise<ScopedToken>;
  };
  /**
   * A person's acts on a plan draft (D-01, D-04): the Studio answers a decision,
   * requests changes, declines, and starts a remote run (the plane ratifies the
   * version named, makes the branch and dispatches). This amends the read-only
   * rule for drafts; a refusal is the control plane's `ControlPlaneError`, its
   * code and message intact. `undefined` when this composition has no such port.
   */
  readonly planActs?: PlanActsClient;
  /**
   * A run's dispatch controls (D-04): pause, cancel and resume, as the plane
   * decides them (a pause answers `stopping`, a resume may be refused with
   * `cannot_resume`). `undefined` when this composition has no such port.
   */
  readonly dispatches?: DispatchControlsClient;
  /** How often a live run's page asks for new events (D-P11-05). */
  readonly pollMs?: number;
}

export const DEFAULT_POLL_MS = 3_000;

const StudioContext = createContext<Studio | undefined>(undefined);

export const StudioProvider = StudioContext.Provider;

export const useStudio = (): Studio => {
  const studio = useContext(StudioContext);
  if (studio === undefined) throw new Error("useStudio outside a StudioProvider");
  return studio;
};
