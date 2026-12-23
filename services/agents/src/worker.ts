// The relay's Worker (docs/agents/SPEC.md §4): the app's routes (`/link`, `/link/code`, `/link/forget`: only for the
// pages in `ORIGINS`), the assistant's sign-in (discovery, registration, tokens and the /authorize page: oauth.ts) and
// `/mcp` behind a bearer token. Before anything is stored or a Durable Object is asked: https, the `Origin` checks, the
// shapes and sizes, and the per-minute rate limits, keyed by the connecting address (never logged). Nothing lists devices.
import { originValidationResponse } from "@modelcontextprotocol/server";
import { rateKeyOf } from "./address.ts";
import { readCaps } from "./caps.ts";
import { allowedOrigin, failure, preflight, readLimited, readOrigins, withCors, withHsts } from "./http.ts";
import { BUDGET_MESSAGE } from "./kv.ts";
import { CODE_PATH, FORGET_PATH, LINK_PATH, forgetDevice, issueCode, openLink } from "./link.ts";
import { log, quietWarnings } from "./log.ts";
import { MCP_PATH, REGISTER_BODY_MAX_BYTES, REGISTER_PATH, TOKEN_BODY_MAX_BYTES, TOKEN_PATH, publicOrigin, serveSignIn, storageFor } from "./oauth.ts";

export { Desk } from "./desk.ts";
export { Device } from "./device.ts";

/** Seconds a client waits after the day's rows are used up before it asks again. */
const BUDGET_RETRY_AFTER = "3600";
const APP_PATHS: ReadonlySet<string> = new Set([LINK_PATH, CODE_PATH, FORGET_PATH]);
// From the Worker's start a library's warning is one fixed line of ours (src/log.ts), never its own words.
quietWarnings();

/** Asks a per-minute rate limit for the request's address; with `RATE_LIMITS` "off" nothing is asked. */
async function isUnderRate(env: Env, limit: RateLimit, request: Request): Promise<boolean> {
  if (!readCaps(env).hasRateLimits) return true;
  return (await limit.limit({ key: rateKeyOf(request.headers.get("CF-Connecting-IP")) })).success;
}

/** The app's routes: an allowed `Origin` first, then the route. */
async function appRoute(request: Request, env: Env, pathname: string): Promise<Response> {
  const origin = allowedOrigin(request, readOrigins(env.ORIGINS));
  if (request.method === "OPTIONS") return withCors(preflight(origin), origin);
  if (origin === null) {
    log("origin-refused");
    return withCors(failure(403, "origin"), origin);
  }
  if (pathname === LINK_PATH) return request.method === "GET" ? openLink(request, env) : withCors(failure(405, "method"), origin);
  if (request.method !== "POST") return withCors(failure(405, "method"), origin);
  const answer = pathname === CODE_PATH ? await issueCode(request, env) : await forgetDevice(request, { ...env, OAUTH_KV: storageFor(env) });
  return withCors(answer, origin);
}

/**
 * What /mcp refuses before a token is looked at: a browser page that is not allowed (MCP: an `Origin` that is not valid
 * is answered 403), and the methods this server has no use for (no stream to open, no session to end: 405).
 */
async function mcpRefusal(request: Request, env: Env): Promise<Response | null> {
  const hosts = [...readOrigins(env.MCP_ORIGINS)].map((origin) => new URL(origin).hostname);
  const refused = originValidationResponse(request, hosts);
  if (refused !== undefined) {
    log("origin-refused");
    return refused;
  }
  if (request.method === "GET" || request.method === "DELETE") return new Response(null, { status: 405, headers: { Allow: "POST, OPTIONS" } });
  if (await isUnderRate(env, env.MCP, request)) return null;
  log("mcp-limited");
  return failure(429, "rate");
}

/** Whether a token request names its client by a web address: the sign-in library then fetches that address. */
function namesClientByAddress(form: string): boolean {
  const fields = new URLSearchParams(form);
  return /^https?:/i.test(fields.get("client_id") ?? "") || fields.has("client_assertion");
}

/**
 * A registration or a token request with its body read within the route's size and its address within the route's
 * rate; the answer to give instead when it is not. The body is handed on as text: it was read to be measured.
 */
async function bounded(request: Request, env: Env, pathname: string): Promise<Request | Response> {
  if (request.method !== "POST" || (pathname !== REGISTER_PATH && pathname !== TOKEN_PATH)) return request;
  const isRegistration = pathname === REGISTER_PATH;
  if (!(await isUnderRate(env, isRegistration ? env.REGISTER : env.TOKEN, request))) {
    log(isRegistration ? "register-limited" : "token-limited");
    return failure(429, "rate");
  }
  const body = await readLimited(request, isRegistration ? REGISTER_BODY_MAX_BYTES : TOKEN_BODY_MAX_BYTES);
  if (body === null) {
    log("register-too-large");
    return failure(413, "body");
  }
  // Fewer a minute for requests that make this Worker fetch an address of the caller's choosing.
  if (!isRegistration && namesClientByAddress(body) && !(await isUnderRate(env, env.TOKEN_URL, request))) {
    log("token-limited");
    return failure(429, "rate");
  }
  return new Request(request, { body });
}

/** Everything the sign-in library answers; a write the day's budget refused becomes a 503 with when to come back. */
async function signInRoute(incoming: Request, env: Env, ctx: ExecutionContext, pathname: string): Promise<Response> {
  const request = await bounded(incoming, env, pathname);
  if (request instanceof Response) return request;
  const storage = storageFor(env);
  let answer: Response | null = null;
  try {
    answer = await serveSignIn(request, { ...env, OAUTH_KV: storage }, ctx);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== BUDGET_MESSAGE) throw error;
  }
  if (answer !== null && !(storage.wasRefused && answer.status >= 500)) return answer;
  log("rows-full");
  const full = failure(503, "full");
  full.headers.set("Retry-After", BUDGET_RETRY_AFTER);
  return full;
}

/** The route of a request: the app's, /mcp's own refusals, then the sign-in library with /mcp behind it. */
async function route(request: Request, env: Env, ctx: ExecutionContext, pathname: string): Promise<Response> {
  if (APP_PATHS.has(pathname)) return appRoute(request, env, pathname);
  // The sign-in library takes every address that starts with /mcp for the endpoint: only /mcp itself is one, with its
  // `Origin` check and its rate limit, so nothing beside it may be a second way in.
  if (pathname.startsWith(`${MCP_PATH}/`)) return failure(404, "not-found");
  if (pathname === MCP_PATH) {
    const refused = await mcpRefusal(request, env);
    if (refused !== null) return refused;
  }
  return signInRoute(request, env, ctx, pathname);
}

/** The Worker: https only where the relay lives at https, and every answer says so to the browser. */
// The Workers runtime takes the handler only as the module's default export (ESLint allows it for this file alone).
export default {
  async fetch(request, env, ctx): Promise<Response> {
    const { pathname, protocol } = new URL(request.url);
    // Locally the relay lives at http://localhost (`pnpm agents:dev`): there is no https to keep to.
    if (!publicOrigin(env).startsWith("https:")) return route(request, env, ctx, pathname);
    if (protocol !== "https:") {
      log("http-refused");
      return withHsts(failure(403, "https"));
    }
    return withHsts(await route(request, env, ctx, pathname));
  },
} satisfies ExportedHandler<Env>;
