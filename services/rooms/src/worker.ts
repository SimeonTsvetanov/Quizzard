// The room server's Worker (docs/online/ARCHITECTURE.md §5): `OPTIONS *`, `POST /rooms`, `GET /rooms/:pin/socket`,
// `POST /visit` (the site's visit count, visit.ts), else 404 — no route lists rooms. Before any Durable Object is touched: the `Origin` allowlist, the PIN's shape and the rate
// limits, keyed by the connecting address (an IPv6 one by its /64, address.ts), which is used as a key and nothing else
// (never logged; the gate keeps only a salted hash of it for the day, gate.ts).
import { isPin } from "@simeonts/quizzard-quiz-online-core";
import { rateKeyOf } from "./address.ts";
import { readCaps } from "./caps.ts";
import { createRoom } from "./create.ts";
import { allowedOrigin, failure, preflight, readOrigins, withCors } from "./http.ts";
import { log } from "./log.ts";
import { countVisit } from "./visit.ts";

export { Gate } from "./gate.ts";
export { Room } from "./room-object.ts";

const SOCKET_PATH = /^\/rooms\/([^/]*)\/socket$/;

/** The rate-limit key of a request: Cloudflare's connecting address (always set behind Cloudflare), by `rateKeyOf`. */
function addressOf(request: Request): string {
  return rateKeyOf(request.headers.get("CF-Connecting-IP"));
}

/** Asks a per-minute rate limit for the address; with `RATE_LIMITS` "off" (caps.ts) nothing is asked and every call passes. */
async function isUnderRate(env: Env, limit: RateLimit, address: string): Promise<boolean> {
  if (!readCaps(env).hasRateLimits) return true;
  return (await limit.limit({ key: address })).success;
}

async function openRoom(request: Request, env: Env, origin: string | null, after: (work: Promise<void>) => void): Promise<Response> {
  if (origin === null) {
    log("origin-refused");
    return failure(403, "origin");
  }
  const address = addressOf(request);
  if (!(await isUnderRate(env, env.CREATE, address))) {
    log("create-limited");
    return failure(429, "rate");
  }
  return createRoom(request, env, Date.now(), { address, after });
}

async function openSocket(request: Request, env: Env, origin: string | null, pin: string): Promise<Response> {
  if (origin === null) {
    log("origin-refused");
    return failure(403, "origin");
  }
  if (!isPin(pin)) return failure(400, "pin");
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return failure(426, "upgrade");
  if (!(await isUnderRate(env, env.JOIN, addressOf(request)))) {
    log("join-limited");
    return failure(429, "rate");
  }
  return env.ROOMS.getByName(pin).fetch(request);
}

async function openPage(request: Request, env: Env, origin: string | null): Promise<Response> {
  // Not logged: a page opened from elsewhere, or too often, is no event of a room.
  if (origin === null) return failure(403, "origin");
  if (!(await isUnderRate(env, env.VISIT, addressOf(request)))) return failure(429, "rate");
  return countVisit(request, env.VISITS);
}

function route(request: Request, env: Env, origin: string | null, after: (work: Promise<void>) => void): Promise<Response> | Response {
  if (request.method === "OPTIONS") return preflight(origin);
  const { pathname } = new URL(request.url);
  if (request.method === "POST" && pathname === "/rooms") return openRoom(request, env, origin, after);
  if (request.method === "POST" && pathname === "/visit") return openPage(request, env, origin);
  const socket = SOCKET_PATH.exec(pathname);
  if (request.method === "GET" && socket !== null) return openSocket(request, env, origin, socket[1] ?? "");
  return failure(404, "not-found");
}

/** The Worker: every request through {@link route}, with CORS headers for an allowed origin. */
// The Workers runtime takes the handler only as the module's default export (ESLint allows it for this file alone).
export default {
  async fetch(request, env, ctx): Promise<Response> {
    const origin = allowedOrigin(request, readOrigins(env.ORIGINS));
    return withCors(await route(request, env, origin, (work) => { ctx.waitUntil(work); }), origin);
  },
} satisfies ExportedHandler<Env>;
