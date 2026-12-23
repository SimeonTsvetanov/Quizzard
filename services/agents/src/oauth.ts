// The relay's sign-in (docs/agents/SPEC.md §4b): OAuth 2.1 by @cloudflare/workers-oauth-provider — discovery, client
// registration (dynamic, and client-id metadata documents), PKCE, tokens bound to /mcp, refresh — with ONE thing of our
// own, the /authorize page (authorize.ts), where the person types the code the app shows. There are no accounts: the
// "user" of a grant is a device, named by the SHA-256 of its key. The library's records live in the desk (kv.ts).
import { OAuthProvider, type OAuthProviderOptions, getOAuthApi } from "@cloudflare/workers-oauth-provider";
import { isDeviceHash } from "@simeonts/quizzard-quiz-agent-link";
import { authorize } from "./authorize.ts";
import { DESK_NAME } from "./desk.ts";
import { failure } from "./http.ts";
import { DeskKv } from "./kv.ts";
import { log } from "./log.ts";
import { serveMcp } from "./mcp.ts";

/** The MCP endpoint: with `PUBLIC_URL` before it, the address a person gives their assistant, and the tokens' audience. */
export const MCP_PATH = "/mcp";
/** The sign-in page. */
export const AUTHORIZE_PATH = "/authorize";
/** Where a client changes a code for tokens, and refreshes them. */
export const TOKEN_PATH = "/oauth/token";
/** Where a client registers itself (RFC 7591). */
export const REGISTER_PATH = "/oauth/register";
/** The one thing a sign-in allows: to work with the quizzes of the device whose code was typed. */
export const SCOPE = "quizzes";
/** Grants read in one page while a device is forgotten. */
const GRANTS_PAGE = 100;

/** What a token carries: the device it was signed in for. */
export interface Signed {
  /** The SHA-256 of the device key. */
  readonly device: string;
}

/** The Worker's bindings as the library sees them: with its storage, and its own helpers once it has run. */
export type AuthEnv = Env & { readonly OAUTH_KV: DeskKv };

/**
 * The sign-in library's storage for one request (its `wasRefused` tells a write the day's rows refused from a bug).
 * @param env - the Worker's bindings
 */
export function storageFor(env: Env): DeskKv {
  return new DeskKv(env.DESK.getByName(DESK_NAME));
}

/**
 * The origin the relay is reached at (`PUBLIC_URL`), without a trailing slash.
 * @param env - the Worker's bindings
 * @throws {@link RangeError} when the variable is not an http(s) origin — a broken deploy
 */
export function publicOrigin(env: Pick<Env, "PUBLIC_URL">): string {
  const url = new URL(env.PUBLIC_URL);
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.pathname !== "/" || url.search !== "" || url.hash !== "") throw new RangeError("PUBLIC_URL must be an origin, like https://agents.quizmage.com.");
  return url.origin;
}

/** The library's settings for an origin. */
function optionsFor(origin: string): OAuthProviderOptions<AuthEnv> {
  return {
    apiRoute: MCP_PATH,
    apiHandler: {
      // The library checked the bearer token and its audience before this runs; `ctx.props` is what the sign-in stored.
      fetch: (request, env, ctx) => {
        // Safe: `props` is written only by authorize.ts, as a `Signed`; its shape is checked again here.
        const device = (ctx.props as Partial<Signed> | undefined)?.device;
        if (typeof device !== "string" || !isDeviceHash(device)) return failure(401, "device");
        return serveMcp(request, env.DEVICES.getByName(device));
      },
    },
    defaultHandler: {
      fetch: (request, env) => (new URL(request.url).pathname === AUTHORIZE_PATH ? authorize(request, env) : failure(404, "not-found")),
    },
    authorizeEndpoint: AUTHORIZE_PATH,
    tokenEndpoint: TOKEN_PATH,
    clientRegistrationEndpoint: REGISTER_PATH,
    scopesSupported: [SCOPE],
    resourceMetadata: { resource: `${origin}${MCP_PATH}`, authorization_servers: [origin], resource_name: "Quizmage" },
    // Claude and ChatGPT name themselves by the address of a metadata document; the library fetches it (never from a
    // private address: compatibility flag `global_fetch_strictly_public`) and keeps no copy of one that failed.
    clientIdMetadataDocumentEnabled: true,
    clientIdMetadataDocumentFallback: false,
    // Because the library's own warning quotes the error's description, which can quote what a client sent.
    onError: ({ status }) => {
      log("oauth-error", { status });
    },
  };
}

const providers = new Map<string, OAuthProvider<AuthEnv>>();

/**
 * Answers everything the sign-in library owns: discovery, registration, tokens, /authorize (through authorize.ts) and
 * /mcp behind a bearer token.
 * @param request - the incoming request
 * @param env - the Worker's bindings with the library's storage
 * @param ctx - the request's execution context
 */
export function serveSignIn(request: Request, env: AuthEnv, ctx: ExecutionContext): Promise<Response> {
  const origin = publicOrigin(env);
  let provider = providers.get(origin);
  if (provider === undefined) {
    provider = new OAuthProvider(optionsFor(origin));
    providers.set(origin, provider);
  }
  return provider.fetch(request, env, ctx);
}

/**
 * Ends every sign-in of a device ("Disconnect", SPEC §4b): its grants and their tokens are deleted.
 * @param env - the Worker's bindings with the library's storage
 * @param device - the SHA-256 of the device key
 * @returns how many grants were ended
 */
export async function revokeDevice(env: AuthEnv, device: string): Promise<number> {
  const api = getOAuthApi(optionsFor(publicOrigin(env)), env);
  let revoked = 0;
  for (;;) {
    const page = await api.listUserGrants(device, { limit: GRANTS_PAGE });
    for (const grant of page.items) {
      await api.revokeGrant(grant.id, device);
      revoked += 1;
    }
    // Every grant of the page is gone, so the next page starts from the beginning again.
    if (page.items.length === 0 || page.cursor === undefined) return revoked;
  }
}
