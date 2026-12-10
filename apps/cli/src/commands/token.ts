/**
 * `nightshift token create|list|revoke` (S-02): a person's scoped tokens.
 *
 * `create` prints the secret alone on stdout, one line, so `$(nightshift token
 * create …)` captures it; everything else goes to stderr. The secret is shown
 * once and by nothing else. `list` shows the stored records, never a secret.
 */
import {
  type CreateScopedTokenRequest,
  type OrgId,
  OrgIdSchema,
  ProjectIdSchema,
  type ScopedToken,
  type ScopedTokenExpiry,
} from "@nightshift/contracts";
import { createHttpScopedTokens } from "@nightshift/persistence/http";
import type { CliEnvironment } from "../environment.js";
import { UsageError } from "../failures.js";
import { openSession } from "../session.js";
import { orgOf } from "./org-remote.js";

export interface TokenOptions {
  readonly org?: string;
}

export interface TokenCreateOptions extends TokenOptions {
  readonly name: string;
  readonly projects: string;
  readonly expires?: string;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** `never`, `<n>d` or `<n>h`; anything else is a usage error. Absent is the plane's default. */
export const parseExpires = (
  value: string | undefined,
  now: number,
): ScopedTokenExpiry | undefined => {
  if (value === undefined) return undefined;
  if (value === "never") return { kind: "never" };
  const match = /^([1-9][0-9]*)([dh])$/.exec(value);
  if (match === null) {
    throw new UsageError(`\`${value}\` is not an expiry: use <n>d, <n>h or never`);
  }
  const unit = match[2] === "d" ? DAY_MS : HOUR_MS;
  const at = now + Number(match[1]) * unit;
  if (!Number.isSafeInteger(at) || Number.isNaN(new Date(at).getTime())) {
    throw new UsageError(`\`${value}\` is too far away to be an expiry`);
  }
  return { kind: "at", expiresAt: new Date(at).toISOString() };
};

const orgIdOf = async (
  environment: CliEnvironment,
  options: TokenOptions,
): Promise<{ client: ReturnType<typeof createHttpScopedTokens>; orgId: OrgId }> => {
  const session = await openSession(environment);
  const orgId = OrgIdSchema.parse(await orgOf(session, options.org));
  return { client: createHttpScopedTokens({ transport: session.transport }), orgId };
};

const state = (token: ScopedToken, now: number): string => {
  if (token.revokedAt !== undefined) return `revoked ${token.revokedAt}`;
  if (token.expiresAt !== null && Date.parse(token.expiresAt) <= now) return "expired";
  return "live";
};

export const tokenCreate = async (
  environment: CliEnvironment,
  options: TokenCreateOptions,
): Promise<number> => {
  const projectIds = options.projects
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "")
    .map((id) => {
      const parsed = ProjectIdSchema.safeParse(id);
      if (!parsed.success) throw new UsageError(`\`${id}\` is not a project id`);
      return parsed.data;
    });
  if (projectIds.length === 0) throw new UsageError("--projects needs at least one project id");
  if (options.name.trim() === "") throw new UsageError("--name must not be empty");
  const expiry = parseExpires(options.expires, environment.clock.now());
  const { client, orgId } = await orgIdOf(environment, options);
  const body: CreateScopedTokenRequest = {
    name: options.name,
    projectIds,
    role: "planner",
    ...(expiry === undefined ? {} : { expiry }),
  };
  const { token, record } = await client.create(orgId, body);
  environment.out(token);
  environment.err(`Token ${record.name} (${record.tokenId}) for ${record.projectIds.join(", ")}.`);
  environment.err(`Expires: ${record.expiresAt ?? "never"}.`);
  environment.err("This secret will not be shown again: keep it now.");
  return 0;
};

export const tokenList = async (
  environment: CliEnvironment,
  options: TokenOptions,
): Promise<number> => {
  const { client, orgId } = await orgIdOf(environment, options);
  const tokens = await client.list(orgId);
  if (tokens.length === 0) {
    environment.out("No tokens.");
    return 0;
  }
  const now = environment.clock.now();
  for (const token of tokens) {
    environment.out(
      [
        token.name,
        token.tokenId,
        `projects=${token.projectIds.join(",")}`,
        `expires=${token.expiresAt ?? "never"}`,
        `created=${token.createdAt}`,
        state(token, now),
      ].join("  "),
    );
  }
  return 0;
};

export const tokenRevoke = async (
  environment: CliEnvironment,
  target: string,
  options: TokenOptions,
): Promise<number> => {
  const { client, orgId } = await orgIdOf(environment, options);
  const now = environment.clock.now();
  const live = (await client.list(orgId)).filter((t) => state(t, now) === "live");
  const byId = live.filter((t) => t.tokenId === target);
  const matches = byId.length > 0 ? byId : live.filter((t) => t.name === target);
  if (matches.length === 0) {
    const names = live.map((t) => `${t.name} (${t.tokenId})`).join(", ");
    throw new UsageError(
      `no live token is named or numbered \`${target}\`${names === "" ? "" : `; live tokens: ${names}`}`,
    );
  }
  if (matches.length > 1) {
    throw new UsageError(
      `\`${target}\` names more than one live token; revoke by id: ${matches
        .map((t) => t.tokenId)
        .join(", ")}`,
    );
  }
  const [match] = matches;
  if (match === undefined) throw new UsageError(`no live token \`${target}\``);
  const revoked = await client.revoke(orgId, match.tokenId);
  environment.out(`Revoked ${revoked.name} (${revoked.tokenId}).`);
  return 0;
};
