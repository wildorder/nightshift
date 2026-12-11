/**
 * Scoped tokens through the control-plane API (S-01).
 *
 * `create`, `list` and `revoke` are a person's calls; `self` is the token's own,
 * made with a transport that carries the token. The secret comes back from
 * `create` once and from nothing else. Free of Node, so the browser entry can
 * bundle it.
 */
import {
  type CreateScopedTokenRequest,
  type CreateScopedTokenResponse,
  CreateScopedTokenResponseSchema,
  ListScopedTokensResponseSchema,
  type OrgId,
  RevokeScopedTokenResponseSchema,
  type ScopedToken,
  type ScopedTokenId,
  ScopedTokenSelfResponseSchema,
} from "@nightshift/contracts";
import { routes } from "./routes.js";
import { send, type Transport } from "./transport.js";

export interface ScopedTokensClient {
  /** Issues a token; the response carries its secret, which is never shown again. */
  create(orgId: OrgId, body: CreateScopedTokenRequest): Promise<CreateScopedTokenResponse>;
  list(orgId: OrgId): Promise<readonly ScopedToken[]>;
  revoke(orgId: OrgId, tokenId: ScopedTokenId): Promise<ScopedToken>;
  /** The record of the token the transport carries. */
  self(): Promise<ScopedToken>;
}

export interface HttpScopedTokensOptions {
  readonly transport: Transport;
}

export const createHttpScopedTokens = (options: HttpScopedTokensOptions): ScopedTokensClient => {
  const { transport } = options;
  return {
    create: async (orgId, body) =>
      CreateScopedTokenResponseSchema.parse(
        await send(transport, { method: "POST", path: routes.orgTokens(orgId), body }),
      ),
    list: async (orgId) =>
      ListScopedTokensResponseSchema.parse(
        await send(transport, { method: "GET", path: routes.orgTokens(orgId) }, [200]),
      ).tokens,
    revoke: async (orgId, tokenId) =>
      RevokeScopedTokenResponseSchema.parse(
        await send(
          transport,
          { method: "POST", path: routes.orgTokenRevoke(orgId, tokenId) },
          [200],
        ),
      ),
    self: async () =>
      ScopedTokenSelfResponseSchema.parse(
        await send(transport, { method: "GET", path: routes.token() }, [200]),
      ),
  };
};
