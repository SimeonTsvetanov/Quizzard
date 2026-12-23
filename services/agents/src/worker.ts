// The relay's Worker (docs/agents/SPEC.md §4): the app's routes (`/link`, `/link/code`, `/link/forget`: only for the
// pages in `ORIGINS`), the assistant's sign-in (discovery, registration, tokens and the /authorize page: oauth.ts) and
// `/mcp` behind a bearer token. Before anything is stored or a Durable Object is asked: the `Origin` checks, the shapes
// and the per-minute rate limits, keyed by the connecting address (never logged). Nothing lists devices.
import { originValidationResponse } from "@modelcontextprotocol/server";
import { rateKeyOf } from "./address.ts";
import { readCaps } from "./caps.ts";
import { allowedOrigin, failure, preflight, readOrigins, withCors } from "./http.ts";
import { BUDGET_MESSAGE } from "./kv.ts";
import { CODE_PATH, FORGET_PATH, LINK_PATH, forgetDevice, issueCode, openLink } from "./link.ts";
import { log } from "./log.ts";
import { MCP_PATH, REGISTER_PATH, serveSignIn, storageFor } from "./oauth.ts";

export { Desk } from "./desk.ts";
export { Device } from "./device.ts";

/** Seconds a client waits after the day's rows are used up before it asks again. */
const BUDGET_RETRY_AFTER = "3600";
const APP_PATHS: ReadonlySet<string> = new Set([LINK_PATH, CODE_PATH, FORGET_PATH]);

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

/** Everything the sign-in library answers; a write the day's budget refused becomes a 503 with when to come back. */
async function signInRoute(request: Request, env: Env, ctx: ExecutionContext, pathname: string): Promise<Response> {
  if (pathname === REGISTER_PATH && request.method === "POST" && !(await isUnderRate(env, env.REGISTER, request))) {
    log("register-limited");
    return failure(429, "rate");
  }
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

/** The Worker: the app's routes, then /mcp's own refusals, then the sign-in library with /mcp behind it. */
// The Workers runtime takes the handler only as the module's default export (ESLint allows it for this file alone).
export default {
  async fetch(request, env, ctx): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (APP_PATHS.has(pathname)) return appRoute(request, env, pathname);
    if (pathname === MCP_PATH) {
      const refused = await mcpRefusal(request, env);
      if (refused !== null) return refused;
    }
    return signInRoute(request, env, ctx, pathname);
  },
} satisfies ExportedHandler<Env>;
