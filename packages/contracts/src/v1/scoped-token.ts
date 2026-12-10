/**
 * The scoped token (program strand S-01, "the scoped token in the control plane").
 *
 * A person in an organisation issues a named token for chosen projects; an agent
 * outside Nightshift holding it plans and reads, and does nothing else (D-01: the
 * `planner` role reads everything its projects record, writes plan versions and
 * marks a draft ready). What a token reaches is this stored record, read on every
 * request: never the token's claims, never the request.
 *
 * The secret is returned once, by `CreateScopedTokenResponseSchema`, and by no
 * other schema in this module or elsewhere. It is never stored.
 */
import { z } from "zod";
import { OrgIdSchema, ProjectIdSchema, ScopedTokenIdSchema } from "../ids.js";
import { IsoTimestampSchema, SchemaVersionSchema } from "./common.js";
import { ScopedTokenRoleSchema } from "./principal.js";
import { UserIdSchema } from "./user.js";

/** D-02: the creator chooses a duration or never; absent, the plane sets this. */
export const DEFAULT_SCOPED_TOKEN_LIFETIME_DAYS = 90;

export const ScopedTokenSchema = z.strictObject({
  schemaVersion: SchemaVersionSchema,
  tokenId: ScopedTokenIdSchema,
  orgId: OrgIdSchema,
  name: z.string().min(1),
  role: ScopedTokenRoleSchema,
  projectIds: z.array(ProjectIdSchema).min(1),
  createdBy: z.strictObject({ userId: UserIdSchema }),
  createdAt: IsoTimestampSchema,
  /** `null` means the token never expires (D-02). */
  expiresAt: IsoTimestampSchema.nullable(),
  revokedAt: IsoTimestampSchema.optional(),
});
export type ScopedToken = z.infer<typeof ScopedTokenSchema>;

/**
 * How long the token lives: an absolute instant, or never. Discriminated on
 * `kind` so "never" is said in words rather than by a null. Absent on the
 * request means the plane sets `DEFAULT_SCOPED_TOKEN_LIFETIME_DAYS`.
 */
export const ScopedTokenExpirySchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("at"), expiresAt: IsoTimestampSchema }),
  z.strictObject({ kind: z.literal("never") }),
]);
export type ScopedTokenExpiry = z.infer<typeof ScopedTokenExpirySchema>;

export const CreateScopedTokenRequestSchema = z.strictObject({
  name: z.string().min(1),
  projectIds: z.array(ProjectIdSchema).min(1),
  role: ScopedTokenRoleSchema,
  expiry: ScopedTokenExpirySchema.optional(),
});
export type CreateScopedTokenRequest = z.infer<typeof CreateScopedTokenRequestSchema>;

/** The only schema that carries the secret `token`; returned once, never stored. */
export const CreateScopedTokenResponseSchema = z.strictObject({
  token: z.string().min(1),
  record: ScopedTokenSchema,
});
export type CreateScopedTokenResponse = z.infer<typeof CreateScopedTokenResponseSchema>;

export const ListScopedTokensResponseSchema = z.strictObject({
  tokens: z.array(ScopedTokenSchema),
});
export type ListScopedTokensResponse = z.infer<typeof ListScopedTokensResponseSchema>;

/** Revoking returns the record, now with `revokedAt`. */
export const RevokeScopedTokenResponseSchema = ScopedTokenSchema;
export type RevokeScopedTokenResponse = ScopedToken;

/** A token reading itself returns its record: no secret. */
export const ScopedTokenSelfResponseSchema = ScopedTokenSchema;
export type ScopedTokenSelfResponse = ScopedToken;
