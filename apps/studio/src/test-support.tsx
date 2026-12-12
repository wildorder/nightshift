/**
 * Mounting the Studio over the memory stores (D-P11-07): what every page test
 * starts from. Nothing here opens a socket or reads a browser session.
 */
import { createHash } from "node:crypto";
import {
  DEFAULT_SCOPED_TOKEN_LIFETIME_DAYS,
  type Dispatch,
  type OrgId,
  type PlanDraftCheck,
  type PlanDraftVersion,
  type Principal,
  ProgramContractSchema,
  type ScopedToken,
  type ScopedTokenExpiry,
  type StartProgramRequest,
  type StartProgramResponse,
} from "@nightshift/contracts";
import {
  applyPlanDraftAct,
  beginReplacement,
  createCountingIdGenerator,
  createFixtures,
  type Fixtures,
  type IdGenerator,
  isDispatchTerminal,
  isRunTerminal,
  makeDispatch,
  makeRun,
  mayResume,
  type ProgramScope,
  type ProjectStores,
  planHash,
  type RunScope,
  reconcilePlanDraftWrite,
  transitionDispatch,
  transitionRun,
} from "@nightshift/core";
import { ControlPlaneError } from "@nightshift/persistence/http/browser";
import { createInMemoryStores, type InMemoryStores } from "@nightshift/persistence/memory";
import { QueryClient } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "./app.js";
import type { Studio } from "./studio.js";

/** What a scripted start refusal answers: the plane's code and message. */
export interface StartRefusal {
  readonly code: string;
  readonly message: string;
  readonly status?: number;
}

/** One call to the dispatch controls, as the fake recorded it. */
export interface DispatchCall {
  readonly kind: "pause" | "cancel" | "resume";
  readonly scope: RunScope;
}

export interface Mounted {
  readonly stores: InMemoryStores;
  /** The composition the page was mounted with: a test calls its ports directly. */
  readonly studio: Studio;
  readonly f: Fixtures;
  readonly orgId: OrgId;
  readonly signedOut: boolean[];
  readonly client: QueryClient;
  /** The router's current path and query, updated as the page navigates. */
  readonly location: { current: string };
  /** Every start request the memory `planActs` received, in order. */
  readonly starts: StartProgramRequest[];
  /** Set to make the next starts refuse with this code and message; `undefined` lets them succeed. */
  readonly startRefusal: { current: StartRefusal | undefined };
  /** Every dispatch-control call the memory `dispatches` received, in order. */
  readonly dispatchCalls: DispatchCall[];
}

export interface MountOptions {
  /** Where to start; a function is evaluated after the seed, with its fixtures. */
  readonly at?: string | ((f: Fixtures) => string);
  readonly pollMs?: number;
  readonly artifacts?: Studio["artifacts"];
  /** The program's stored documents, by SHA-256 (P14). */
  readonly documents?: Readonly<Record<string, string>>;
  /** The plane's check of each draft version, keyed by version number (P21); absent: no port. */
  readonly checks?: Readonly<Record<number, PlanDraftCheck>>;
  /** The scoped-tokens port, over the memory store; on unless `false` (S-01). */
  readonly tokens?: boolean;
  /** The plan acts port (answer, request changes, decline, start), over the memory stores; on unless `false`. */
  readonly planActs?: boolean;
  /** The dispatch controls port (pause, cancel, resume), over the memory stores; on unless `false`. */
  readonly dispatches?: boolean;
  /** Start refusing from the first call, as `Mounted.startRefusal` does later. */
  readonly startRefusal?: StartRefusal;
  readonly ids?: IdGenerator;
  readonly now?: () => string;
  /** Serve the page from these instead of the seeded stores (reads that fail or hang). */
  readonly serve?: (seeded: InMemoryStores) => ProjectStores;
}

const DAY_MS = 86_400_000;

const expiresAtOf = (now: string, expiry: ScopedTokenExpiry | undefined): string | null => {
  if (expiry?.kind === "never") return null;
  if (expiry?.kind === "at") return expiry.expiresAt;
  return new Date(Date.parse(now) + DEFAULT_SCOPED_TOKEN_LIFETIME_DAYS * DAY_MS).toISOString();
};

const sha256Hex = (text: string): string => createHash("sha256").update(text).digest("hex");

const refusal = (status: number, code: string, message: string): ControlPlaneError =>
  new ControlPlaneError(status, code, message);

const PAUSED = "paused";
const CANCELLED = "cancelled";

const LocationProbe = ({ into }: { readonly into: { current: string } }) => {
  const location = useLocation();
  into.current = `${location.pathname}${location.search}`;
  return null;
};

export const mountStudio = async (
  seed: (stores: InMemoryStores, f: Fixtures, orgId: OrgId) => Promise<void>,
  options: string | MountOptions = "/",
): Promise<Mounted> => {
  const opts: MountOptions = typeof options === "string" ? { at: options } : options;
  const stores = createInMemoryStores();
  const f = createFixtures();
  const orgId = f.ids.next("org");
  await seed(stores, f, orgId);
  const signedOut: boolean[] = [];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ids = opts.ids ?? createCountingIdGenerator(9000);
  const nowOf = opts.now ?? (() => "2026-09-28T12:00:00.000Z");
  // The documents the page re-reads: an answer writes its rewritten contract here.
  const docs: Record<string, string> = { ...opts.documents };
  const starts: StartProgramRequest[] = [];
  const startRefusal: Mounted["startRefusal"] = { current: opts.startRefusal };
  const dispatchCalls: DispatchCall[] = [];
  const signedIn: Principal = { kind: "user", userId: "u1" as never, orgId };

  const planActs = (): NonNullable<Studio["planActs"]> => {
    const actOn = async (
      scope: ProgramScope,
      kind: "changes_requested" | "declined",
      version: number,
      note: string | undefined,
    ) => {
      const updated = await stores.planDrafts.update(scope.projectId, scope.programId, (current) =>
        applyPlanDraftAct(current, {
          kind,
          version,
          by: signedIn,
          ...(note === undefined ? {} : { note }),
          at: nowOf(),
        }),
      );
      if (updated === undefined) {
        throw refusal(404, "not_found", `program ${scope.programId} has no plan draft`);
      }
      return updated;
    };
    return {
      answer: async (scope, body) => {
        const draft = await stores.planDrafts.get(scope.projectId, scope.programId);
        if (draft === undefined) {
          throw refusal(404, "not_found", `program ${scope.programId} has no plan draft`);
        }
        if (body.basedOn !== undefined && body.basedOn !== draft.latestVersion) {
          throw refusal(
            409,
            "stale_base",
            `the answer is based on version ${body.basedOn}, but the latest is ${draft.latestVersion}`,
          );
        }
        const latest = await stores.planDrafts.getVersion(
          scope.projectId,
          scope.programId,
          draft.latestVersion,
        );
        const text = latest === undefined ? undefined : docs[latest.contract.sha256];
        if (latest === undefined || text === undefined) {
          throw refusal(
            404,
            "not_found",
            `the latest contract of ${scope.programId} is not stored`,
          );
        }
        const current = ProgramContractSchema.parse(JSON.parse(text));
        const decisions = current.decisions ?? [];
        if (!decisions.some((decision) => decision.id === body.decisionId)) {
          throw refusal(
            404,
            "not_found",
            `version ${latest.version} of the contract has no decision ${body.decisionId}`,
          );
        }
        const answered = ProgramContractSchema.parse({
          ...current,
          decisions: decisions.map((decision) => {
            if (decision.id !== body.decisionId) return decision;
            const { rationale: _old, ...rest } = decision;
            return {
              ...rest,
              answer: body.answer,
              ...(body.rationale === undefined ? {} : { rationale: body.rationale }),
            };
          }),
        });
        const at = nowOf();
        const next = reconcilePlanDraftWrite({
          stored: draft,
          scope,
          basedOn: draft.latestVersion,
          at,
        });
        const contractText = `${JSON.stringify(answered, null, 2)}\n`;
        const sha256 = sha256Hex(contractText);
        docs[sha256] = contractText;
        const planText = docs[latest.plan.sha256];
        const version: PlanDraftVersion = {
          schemaVersion: 1,
          projectId: scope.projectId,
          programId: scope.programId,
          version: next.version,
          contract: {
            uri: `memory://plan-documents/${sha256}`,
            sha256,
            sizeBytes: Buffer.byteLength(contractText),
          },
          plan: latest.plan,
          ...(latest.conversation === undefined ? {} : { conversation: latest.conversation }),
          ...(planText === undefined
            ? {}
            : { planHash: planHash(answered, planText, sha256Hex).hash }),
          author: signedIn,
          act: {
            kind: "answer",
            decisionId: body.decisionId,
            answer: body.answer,
            ...(body.rationale === undefined ? {} : { rationale: body.rationale }),
          },
          createdAt: at,
        };
        await stores.planDrafts.appendVersion(
          version,
          (stored) =>
            reconcilePlanDraftWrite({
              ...(stored === undefined ? {} : { stored }),
              scope,
              basedOn: draft.latestVersion,
              at,
            }).draft,
        );
        return { version, check: opts.checks?.[version.version] ?? { ready: true } };
      },
      requestChanges: (scope, version, note) => actOn(scope, "changes_requested", version, note),
      decline: (scope, version, note) => actOn(scope, "declined", version, note),
      start: async (scope, request = {}): Promise<StartProgramResponse> => {
        starts.push(request);
        const refused = startRefusal.current;
        if (refused !== undefined) {
          throw refusal(refused.status ?? 409, refused.code, refused.message);
        }
        const draft = await stores.planDrafts.get(scope.projectId, scope.programId);
        if (draft === undefined) {
          throw refusal(404, "not_found", `program ${scope.programId} has no plan draft`);
        }
        const version = request.version ?? draft.latestVersion;
        const stored = await stores.planDrafts.getVersion(
          scope.projectId,
          scope.programId,
          version,
        );
        if (stored?.planHash === undefined) {
          throw refusal(409, "plan_invalid", `version ${version} has no plan hash to ratify`);
        }
        const hash = stored.planHash;
        const ratified = draft.state !== "ratified";
        if (ratified) {
          await stores.planDrafts.update(scope.projectId, scope.programId, (current) =>
            applyPlanDraftAct(current, {
              kind: "ratified",
              version,
              by: signedIn,
              planHash: hash,
              at: nowOf(),
            }),
          );
        }
        const runId = ids.next("run");
        const runScope = { ...scope, runId };
        const at = nowOf();
        const base = createFixtures();
        await stores.runs.put(
          makeRun(
            { ...base, scope: runScope },
            { status: "pending", location: "remote", startedAt: at },
          ),
        );
        const dispatch = makeDispatch(
          { ...base, scope: runScope },
          {
            status: "requested",
            tier: request.tier ?? "good",
            idempotencyKey: request.idempotencyKey ?? `${runId}:start`,
            input: {
              repositoryUrl: "https://github.com/example/fixture",
              branch: "program/fixture",
              baseSha: request.expectedHead ?? "a".repeat(40),
              planHash: hash,
            },
            requestedAt: at,
            updatedAt: at,
          },
        );
        await stores.dispatches.put(dispatch);
        return {
          runId,
          version,
          planHash: hash,
          ratified,
          branch: {
            name: "program/fixture",
            head: request.expectedHead ?? "a".repeat(40),
            created: true,
          },
          baseSha: request.expectedHead ?? "a".repeat(40),
          carriedStrands: [],
          tier: dispatch.tier,
          dispatch,
        } as StartProgramResponse;
      },
    };
  };

  const dispatchControls = (): NonNullable<Studio["dispatches"]> => {
    const required = async (scope: RunScope): Promise<Dispatch> => {
      const dispatch = await stores.dispatches.get(scope);
      if (dispatch === undefined) {
        throw refusal(404, "not_found", `run ${scope.runId} has no dispatch`);
      }
      return dispatch;
    };
    /** `stopping`, or `stopped` outright when no machine was ever asked for. */
    const stop = (dispatch: Dispatch, code: string, message: string): Dispatch => {
      const at = nowOf();
      const stopping = transitionDispatch<Dispatch>(
        { ...dispatch, failure: { code, message } as never },
        "stop",
        at,
      );
      return dispatch.status === "requested"
        ? transitionDispatch(stopping, "stopped", at)
        : stopping;
    };
    const cancelRun = async (dispatch: Dispatch, reason: string): Promise<void> => {
      const run = await stores.runs.get(dispatch, dispatch.runId);
      if (run === undefined || isRunTerminal(run.status)) return;
      await stores.runs.put(
        transitionRun(run, "cancel", { endedAt: nowOf(), outcomeReason: reason }),
      );
    };
    return {
      pause: async (scope) => {
        dispatchCalls.push({ kind: "pause", scope });
        const dispatch = await required(scope);
        if (isDispatchTerminal(dispatch.status) || dispatch.status === "stopping") return dispatch;
        const next = stop(dispatch, PAUSED, "paused by the operator");
        await stores.dispatches.put(next);
        return next;
      },
      cancel: async (scope) => {
        dispatchCalls.push({ kind: "cancel", scope });
        const dispatch = await required(scope);
        const reason = "Cancelled by the operator.";
        const next: Dispatch = isDispatchTerminal(dispatch.status)
          ? dispatch
          : dispatch.status === "stopping"
            ? {
                ...dispatch,
                failure: { code: CANCELLED, message: reason } as never,
                updatedAt: nowOf(),
              }
            : stop(dispatch, CANCELLED, reason);
        if (next !== dispatch) await stores.dispatches.put(next);
        // Ends at once when the machine had already stopped; otherwise the
        // runner's report (a test writes the store) is what ends it.
        if (isDispatchTerminal(next.status)) await cancelRun(next, reason);
        return next;
      },
      resume: async (scope) => {
        dispatchCalls.push({ kind: "resume", scope });
        const dispatch = await required(scope);
        const allowed = mayResume(dispatch, Date.parse(nowOf()));
        if (!allowed.ok) throw refusal(409, "cannot_resume", allowed.reason);
        const run = await stores.runs.get(scope, scope.runId);
        if (run !== undefined && isRunTerminal(run.status)) {
          throw refusal(
            409,
            "cannot_resume",
            `run ${run.runId} ended ${run.status}; start the program again`,
          );
        }
        const next = beginReplacement(dispatch, "resume", nowOf());
        await stores.dispatches.put(next);
        return next;
      },
    };
  };
  const studio: Studio = {
    stores: opts.serve?.(stores) ?? stores,
    identity: { subject: "u1", email: "tim@example.test", activeOrgClaim: undefined },
    orgId,
    signOut: async () => void signedOut.push(true),
    ids,
    now: opts.now ?? (() => "2026-09-28T12:00:00.000Z"),
    ...(opts.artifacts === undefined ? {} : { artifacts: opts.artifacts }),
    ...(opts.documents === undefined
      ? {}
      : {
          documents: {
            planDocument: async (_scope, sha256) => docs[sha256],
          },
        }),
    ...(opts.checks === undefined
      ? {}
      : {
          drafts: {
            version: async (scope, version) => {
              const stored = await stores.planDrafts.getVersion(
                scope.projectId,
                scope.programId,
                version,
              );
              const check = opts.checks?.[version];
              return stored === undefined || check === undefined
                ? undefined
                : { version: stored, check };
            },
          },
        }),
    ...(opts.tokens === false
      ? {}
      : {
          tokens: {
            list: (org) => stores.scopedTokens.listByOrg(org),
            create: async (org, body) => {
              const now = (opts.now ?? (() => "2026-09-28T12:00:00.000Z"))();
              const record: ScopedToken = {
                schemaVersion: 1,
                tokenId: ids.next("tok"),
                orgId: org,
                name: body.name,
                role: body.role,
                projectIds: body.projectIds,
                createdBy: { userId: "u1" as ScopedToken["createdBy"]["userId"] },
                createdAt: now,
                expiresAt: expiresAtOf(now, body.expiry),
              };
              await stores.scopedTokens.put(record);
              return { token: "nst_fake-secret-value", record };
            },
            revoke: async (org, tokenId) => {
              const revoked = await stores.scopedTokens.revoke(
                org,
                tokenId,
                (opts.now ?? (() => "2026-09-28T12:00:00.000Z"))(),
              );
              if (revoked === undefined) throw new Error("no such token");
              return revoked;
            },
          },
        }),
    ...(opts.planActs === false ? {} : { planActs: planActs() }),
    ...(opts.dispatches === false ? {} : { dispatches: dispatchControls() }),
    ...(opts.pollMs === undefined ? {} : { pollMs: opts.pollMs }),
  };
  const at = typeof opts.at === "function" ? opts.at(f) : (opts.at ?? "/");
  const location = { current: at };
  render(
    <MemoryRouter initialEntries={[at]}>
      <LocationProbe into={location} />
      <App studio={studio} client={client} />
    </MemoryRouter>,
  );
  return {
    stores,
    studio,
    f,
    orgId,
    signedOut,
    client,
    location,
    starts,
    startRefusal,
    dispatchCalls,
  };
};

/** The run page's path for a fixture world's own run. */
export const runPathOf = (f: Fixtures): string =>
  `/projects/${f.scope.projectId}/programs/${f.scope.programId}/runs/${f.scope.runId}`;
