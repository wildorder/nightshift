/**
 * Scoped tokens: create, list, revoke, and a token reading itself (S-01).
 *
 * A person in an organisation issues a named token for chosen projects. What the
 * token reaches is its stored record, read by `enforce` on every request; the
 * token itself carries only who it is. `enforce` has already decided who may
 * call each route (a person for the first three, a token for the last, nobody
 * else), so nothing here checks a token's reach.
 *
 * **The secret is returned once**, by `createScopedToken`, and by no other
 * route. It is never stored and never logged: the record holds none of it.
 */
import {
  CreateScopedTokenRequestSchema,
  CreateScopedTokenResponseSchema,
  DEFAULT_SCOPED_TOKEN_LIFETIME_DAYS,
  ListScopedTokensResponseSchema,
  type OrgId,
  OrgIdSchema,
  RevokeScopedTokenResponseSchema,
  type ScopedToken,
  ScopedTokenSchema,
  ScopedTokenSelfResponseSchema,
} from "@nightshift/contracts";
import { createUlidIdGenerator, nowIso, toIsoTimestamp } from "@nightshift/core";
import { HttpError, parseBody } from "../http.js";
import { type PathParams, pathId } from "../params.js";
import type { Handler } from "../router.js";
import { mintScopedToken } from "../tokens/mint.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const orgIdFrom = (params: PathParams): OrgId => {
  const result = OrgIdSchema.safeParse(params.orgId);
  if (!result.success) {
    throw new HttpError(
      400,
      "invalid_path",
      "path parameter orgId is not a valid org_ identifier",
      result.error.issues,
    );
  }
  return result.data;
};

/**
 * One body for every project the org does not own, whether it exists in another
 * org or nowhere: it must reveal nothing about a project elsewhere, so it names
 * no project and no reason beyond "not this organisation's".
 */
const refuseProjects = (): never => {
  throw new HttpError(
    422,
    "unknown_project",
    "every project must be a project this organisation owns",
  );
};

export const createScopedToken: Handler = async ({ deps, request, params, principal }) => {
  const orgId = orgIdFrom(params);
  // The table already forbids every token and execution; this narrows the type.
  if (principal.kind !== "user") {
    throw new HttpError(403, "scoped_forbidden_operation", "only a person may issue a token");
  }
  const body = parseBody(CreateScopedTokenRequestSchema, request.body);

  const issuing = deps.tokens;
  if (issuing === undefined) {
    throw new HttpError(
      501,
      "tokens_unavailable",
      "this control plane has no token signer configured",
    );
  }

  const projectIds = [...new Set(body.projectIds)];
  for (const projectId of projectIds) {
    const project = await deps.stores.projects.get(projectId);
    if (project === undefined || project.orgId !== orgId) refuseProjects();
  }

  const now = deps.clock.now();
  let expiresAt: string | null;
  if (body.expiry === undefined) {
    expiresAt = toIsoTimestamp(now + DEFAULT_SCOPED_TOKEN_LIFETIME_DAYS * DAY_MS);
  } else if (body.expiry.kind === "never") {
    expiresAt = null;
  } else {
    if (Date.parse(body.expiry.expiresAt) <= now) {
      throw new HttpError(422, "invalid_expiry", "a token's expiry must be in the future");
    }
    expiresAt = body.expiry.expiresAt;
  }

  const ids = deps.ids ?? createUlidIdGenerator(deps.clock);
  const record = ScopedTokenSchema.parse({
    schemaVersion: 1,
    tokenId: ids.next("tok"),
    orgId,
    name: body.name,
    role: body.role,
    projectIds,
    createdBy: { userId: principal.userId },
    createdAt: nowIso(deps.clock),
    expiresAt,
  } satisfies ScopedToken);

  // Minted before the record is stored, so a signer that fails leaves nothing behind.
  const { token } = await mintScopedToken(issuing.signer, {
    record,
    issuer: issuing.issuer,
    now,
  });
  await deps.stores.scopedTokens.put(record);

  return { status: 201, body: CreateScopedTokenResponseSchema.parse({ token, record }) };
};

export const listScopedTokens: Handler = async ({ deps, params }) => {
  const tokens = await deps.stores.scopedTokens.listByOrg(orgIdFrom(params));
  return { status: 200, body: ListScopedTokensResponseSchema.parse({ tokens }) };
};

export const revokeScopedToken: Handler = async ({ deps, params }) => {
  const orgId = orgIdFrom(params);
  const tokenId = pathId("tok", params, "tokenId");
  const record = await deps.stores.scopedTokens.revoke(orgId, tokenId, nowIso(deps.clock));
  if (record === undefined) {
    throw new HttpError(404, "not_found", `token ${tokenId} does not exist in this organisation`);
  }
  return { status: 200, body: RevokeScopedTokenResponseSchema.parse(record) };
};

/** `GET /token`: the record of the token making the request, and never its secret. */
export const getScopedTokenSelf: Handler = async ({ deps, principal }) => {
  if (principal.kind !== "scoped") {
    throw new HttpError(403, "wrong_org", "only a scoped token has a record of its own to read");
  }
  const record = await deps.stores.scopedTokens.get(principal.orgId, principal.tokenId);
  if (record === undefined) {
    throw new HttpError(404, "not_found", "the token has no record");
  }
  return { status: 200, body: ScopedTokenSelfResponseSchema.parse(record) };
};
