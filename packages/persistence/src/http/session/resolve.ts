/**
 * The one rule for opening a control-plane session from the environment.
 *
 * `NIGHTSHIFT_API_ENDPOINT` together with a token (`NIGHTSHIFT_API_TOKEN_FILE`,
 * read on every request, or `NIGHTSHIFT_API_TOKEN`, static) is a complete
 * session on its own: it yields the endpoint and a token provider and no
 * profile, and it wins over a profile when both exist. Anything else falls back
 * to the profile `nightshift login` or `nightshift local` wrote. The CLI and the
 * MCP server both open a session through this and nowhere else decides.
 */
import { readFile } from "node:fs/promises";
import type { TokenProvider } from "../transport.js";
import type { PathEnvironment } from "./paths.js";
import { type Profile, requireProfile } from "./store.js";
import {
  createTokenProvider,
  staticTokenProvider,
  type TokenFetch,
  type TokenProviderOptions,
} from "./tokens.js";

/** An API endpoint and a token, for a session that has not run `nightshift login`. */
export const API_ENDPOINT_ENV = "NIGHTSHIFT_API_ENDPOINT";
export const API_TOKEN_ENV = "NIGHTSHIFT_API_TOKEN";
/**
 * P10 (D-P10-20): a file holding the current token, read on every request,
 * rewritten by whoever renews it. On a machine the runner keeps the engine's
 * token here, on tmpfs, readable by `engine` alone, and the orchestrator-role
 * server it launches follows every renewal without a restart.
 */
export const API_TOKEN_FILE_ENV = "NIGHTSHIFT_API_TOKEN_FILE";

export interface ResolvedSession {
  readonly endpoint: string;
  readonly tokens: TokenProvider;
  /** Absent when the session came from the environment. */
  readonly profile?: Profile;
  /** The stage, only for an endpoint of the hosted form; see {@link hostedStageOf}. */
  readonly hostedStage?: string;
}

export interface ResolveSessionOptions {
  readonly paths?: PathEnvironment;
  readonly fetch?: TokenFetch;
  readonly clock?: TokenProviderOptions["clock"];
}

const HOSTED = /^https:\/\/api\.([a-z0-9-]+)\.nightshift\.wildorder\.dev\/?$/;

/**
 * The stage of a hosted endpoint, `https://api.<stage>.nightshift.wildorder.dev`,
 * and `undefined` for anything else: loopback, a local instance, any other host.
 * Never taken from a profile's `stage` field.
 */
export const hostedStageOf = (endpoint: string): string | undefined => HOSTED.exec(endpoint)?.[1];

const set = (value: string | undefined): value is string => value !== undefined && value !== "";

export const resolveSession = async (
  options: ResolveSessionOptions = {},
): Promise<ResolvedSession> => {
  const paths = options.paths ?? {};
  const env = paths.env ?? process.env;
  const endpoint = env[API_ENDPOINT_ENV];
  const tokenFile = env[API_TOKEN_FILE_ENV];
  const token = env[API_TOKEN_ENV];
  if (set(endpoint) && (set(tokenFile) || set(token))) {
    const tokens: TokenProvider = set(tokenFile)
      ? { idToken: async () => (await readFile(tokenFile, "utf8")).trim() }
      : staticTokenProvider(token as string);
    const hostedStage = hostedStageOf(endpoint);
    return { endpoint, tokens, ...(hostedStage === undefined ? {} : { hostedStage }) };
  }
  const profile = await requireProfile(paths);
  const hostedStage = hostedStageOf(profile.apiEndpoint);
  return {
    endpoint: profile.apiEndpoint,
    profile,
    tokens: createTokenProvider({
      profile,
      paths,
      ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
      ...(options.clock === undefined ? {} : { clock: options.clock }),
    }),
    ...(hostedStage === undefined ? {} : { hostedStage }),
  };
};
