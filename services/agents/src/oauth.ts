// The relay's sign-in (docs/agents/SPEC.md §4b): OAuth 2.1 by @cloudflare/workers-oauth-provider — discovery, client
// registration (dynamic, and client-id metadata documents), PKCE, tokens bound to /mcp, refresh — with ONE thing of our
// own, the /authorize page (authorize.ts), where the person types the code the app shows. There are no accounts: the
// "user" of a grant is a device, named by the SHA-256 of its key. The library's records live in the desk (kv.ts).
import { GrantType, OAuthError, OAuthProvider, type OAuthProviderOptions, getOAuthApi } from "@cloudflare/workers-oauth-provider";
import { isDeviceHash, isLinkId } from "@simeonts/quizzard-quiz-agent-link";
import { authorize } from "./authorize.ts";
import { DESK_NAME } from "./desk.ts";
import { failure, json } from "./http.ts";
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
/**
 * The largest body of a registration: a name, a few redirect addresses, the grant and response types. (The sign-in
 * library would read up to 1 MiB and keep it for the registration's whole life.)
 */
export const REGISTER_BODY_MAX_BYTES = 8_192;
/** The largest body of a token request: a code or refresh token, a verifier and, for some clients, a signed assertion (the library reads 16 KB of one). */
export const TOKEN_BODY_MAX_BYTES = 24_576;
/** The one thing a sign-in allows: to work with the quizzes of the device whose code was typed. */
export const SCOPE = "quizzes";
/** Grants read in one page while a device is forgotten. */
const GRANTS_PAGE = 100;
/**
 * How long a client that registered itself is kept, in seconds: 180 days, the life of a sign-in without a refresh
 * ({@link REFRESH_IDLE_SECONDS}; the library's own is 90, shorter than the sign-in it would have to outlive). The library renews a registration that is still used past half of this, so a working assistant
 * never loses its own.
 */
export const CLIENT_TTL_SECONDS = 15_552_000;
/** The longest name a client may register with, in UTF-16 units (the page shows 60 of them). */
export const CLIENT_NAME_MAX = 200;
/**
 * How long a sign-in lives without a refresh, in seconds: 180 days from the code's exchange and 180 days from every
 * refresh after it — so a grant ends 180 days after the assistant last renewed its access, not 180 days after the
 * sign-in however much it is used (Moni, 2026-12-23: 30 days made people connect again too often). The device counts with the same number
 * (idle.ts `DEVICE_IDLE_DAYS`).
 */
export const REFRESH_IDLE_SECONDS = 15_552_000;
/**
 * The longest a sign-in lives however often it is refreshed, in seconds: 365 days from the moment the code was typed.
 * The library's `refreshTokenIdleTTL` alone would let a sign-in that is used go on for ever; the callback below
 * hands each refresh the smaller of the 180 idle days and what is left of the year, and refuses a refresh past it.
 */
export const SIGN_IN_MAX_SECONDS = 31_536_000;
/** The shortest life the library takes for a refresh, in seconds (Cloudflare KV's minimum). */
const REFRESH_MIN_SECONDS = 60;

/** What a token carries: the device it was signed in for, and which sign-in it was. */
export interface Signed {
  /** The SHA-256 of the device key. */
  readonly device: string;
  /** The sign-in's id: the device must have it in its list (allowed by the person in the app) for the token to reach anything. */
  readonly link: string;
}

/** What a grant keeps beside its props, readable without a token: which sign-in it is, so that one can be ended by its id. */
export interface GrantNote {
  readonly link: string;
}

/** Reads what a token carries; `null` when it is not a device and a sign-in's id. */
function signedOf(props: unknown): Signed | null {
  if (typeof props !== "object" || props === null) return null;
  const device: unknown = Reflect.get(props, "device");
  const link: unknown = Reflect.get(props, "link");
  return typeof device === "string" && isDeviceHash(device) && typeof link === "string" && isLinkId(link) ? { device, link } : null;
}

/** The 401 of a token whose sign-in the device does not know: as the library answers a token it does not know. */
function deadToken(origin: string): Response {
  const response = json(401, { error: "invalid_token", error_description: "Invalid access token" });
  response.headers.set("WWW-Authenticate", `Bearer realm="OAuth", resource_metadata="${origin}/.well-known/oauth-protected-resource${MCP_PATH}", error="invalid_token", error_description="Invalid access token"`);
  return response;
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
      fetch: async (request, env, ctx) => {
        // `props` is written only by authorize.ts, as a `Signed`; its shape is checked again here.
        const signed = signedOf(ctx.props);
        if (signed === null) return deadToken(origin);
        const served = await serveMcp(request, env.DEVICES.getByName(signed.device), signed.link);
        if (!served.isUnknown) return served.response;
        // The device does not know this sign-in (refused, dropped, forgotten, never allowed in time): whatever the
        // library still keeps of it — a refresh in flight can write a grant back — ends here, at first sight.
        await revokeLink(env, signed.device, signed.link);
        log("link-unknown");
        return deadToken(origin);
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
    clientRegistrationTTL: CLIENT_TTL_SECONDS,
    refreshTokenTTL: REFRESH_IDLE_SECONDS,
    refreshTokenIdleTTL: REFRESH_IDLE_SECONDS,
    // A name is shown to a person: one line is enough, and a longer one is a mistake or an attempt.
    clientRegistrationCallback: ({ clientMetadata }) => {
      const name = clientMetadata["client_name"];
      if (name !== undefined && (typeof name !== "string" || name.length > CLIENT_NAME_MAX)) return { code: "invalid_client_metadata", description: `client_name must be a text of at most ${String(CLIENT_NAME_MAX)} characters`, status: 400 };
      return undefined;
    },
    // Before a refresh token is changed for new tokens: the device must still know the sign-in, and the sign-in must
    // be younger than its longest life. `invalid_grant` makes the library revoke the grant, so a dropped assistant
    // cannot keep refreshing.
    tokenExchangeCallback: async ({ grantType, props, env }) => {
      if (grantType !== GrantType.REFRESH_TOKEN) return undefined;
      const signed = signedOf(props);
      const now = Date.now();
      const since = signed === null ? null : await env.DEVICES.getByName(signed.device).since(signed.link, now);
      if (since === null) {
        log("link-unknown");
        throw new OAuthError("invalid_grant", { description: "This sign-in was ended in Quizmage" });
      }
      const left = Math.floor((since - now) / 1_000) + SIGN_IN_MAX_SECONDS;
      if (left < REFRESH_MIN_SECONDS) {
        log("link-ended");
        throw new OAuthError("invalid_grant", { description: "This sign-in is a year old: connect again in Quizmage" });
      }
      return { refreshTokenIdleTTL: Math.min(REFRESH_IDLE_SECONDS, left) };
    },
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
 * Ends one sign-in of a device: the grants that carry its id, and their tokens.
 * @param env - the Worker's bindings with the library's storage
 * @param device - the SHA-256 of the device key
 * @param link - the sign-in's id
 * @returns how many grants were ended
 */
export async function revokeLink(env: AuthEnv, device: string, link: string): Promise<number> {
  const api = getOAuthApi(optionsFor(publicOrigin(env)), env);
  let revoked = 0;
  let cursor: string | undefined;
  do {
    const page = await api.listUserGrants(device, { limit: GRANTS_PAGE, ...(cursor === undefined ? {} : { cursor }) });
    for (const grant of page.items) {
      // Safe: `metadata` is written only by authorize.ts, as a `GrantNote`; anything else is not this sign-in's.
      if ((grant.metadata as Partial<GrantNote> | null | undefined)?.link !== link) continue;
      await api.revokeGrant(grant.id, device);
      revoked += 1;
    }
    cursor = page.cursor;
  } while (cursor !== undefined);
  return revoked;
}

/**
 * The sign-ins of a device whose grants live: what the device compares its own list with (idle.ts `sift`), so that a
 * sign-in whose grant ended — 180 days without a refresh, or revoked — leaves that list too.
 * @param env - the Worker's bindings with the library's storage
 * @param device - the SHA-256 of the device key
 * @returns each living sign-in's id with the moment its grant ends, in ms (`null` = the library names none)
 */
export async function liveLinks(env: AuthEnv, device: string): Promise<ReadonlyMap<string, number | null>> {
  const api = getOAuthApi(optionsFor(publicOrigin(env)), env);
  const live = new Map<string, number | null>();
  let cursor: string | undefined;
  do {
    const page = await api.listUserGrants(device, { limit: GRANTS_PAGE, ...(cursor === undefined ? {} : { cursor }) });
    for (const grant of page.items) {
      // Safe: `metadata` is written only by authorize.ts, as a `GrantNote`.
      const link = (grant.metadata as Partial<GrantNote> | null | undefined)?.link;
      if (typeof link !== "string") continue;
      const end = grant.expiresAt === undefined ? null : grant.expiresAt * 1_000;
      const known = live.get(link);
      // A sign-in has one grant; were there two, it lives as long as the later one (`null` = no end named).
      let lasts = end;
      if (known === null) lasts = null;
      else if (known !== undefined && end !== null) lasts = Math.max(known, end);
      live.set(link, lasts);
    }
    cursor = page.cursor;
  } while (cursor !== undefined);
  return live;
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
