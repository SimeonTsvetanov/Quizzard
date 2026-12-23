// The app's three routes (docs/agents/SPEC.md §4a–§4b), all only for the pages in `ORIGINS`: `GET /link` is the open
// app's socket, `POST /link/code` asks for a pairing code, `POST /link/forget` is "Disconnect". The device key travels
// in a `hello` frame or a request's body, never in an address; the socket's address carries only its SHA-256, which
// names the device's Durable Object.
import { CODE_TTL_MS, PROTOCOL, isDeviceHash, isDeviceKey } from "@simeonts/quizzard-quiz-agent-link";
import { rateKeyOf } from "./address.ts";
import { readCaps } from "./caps.ts";
import { DESK_NAME } from "./desk.ts";
import { failure, json } from "./http.ts";
import { log } from "./log.ts";
import { type AuthEnv, revokeDevice } from "./oauth.ts";
import { drawCode, hashSecret } from "./secret.ts";

/** The app's socket. */
export const LINK_PATH = "/link";
/** Asks for a pairing code. */
export const CODE_PATH = "/link/code";
/** Ends every sign-in of a device. */
export const FORGET_PATH = "/link/forget";
/** The largest body of the two POST routes: `{ "v": 1, "key": "<22 characters>" }`. */
const BODY_MAX_BYTES = 256;

function addressOf(request: Request): string {
  return rateKeyOf(request.headers.get("CF-Connecting-IP"));
}

async function isUnderRate(env: Env, limit: RateLimit, key: string): Promise<boolean> {
  if (!readCaps(env).hasRateLimits) return true;
  return (await limit.limit({ key })).success;
}

/** Reads `{ v, key }` and nothing else; the answer to give instead when it is not that. */
async function readKey(request: Request): Promise<string | Response> {
  const text = await request.text();
  if (text.length > BODY_MAX_BYTES) return failure(413, "body");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    // Because a body that is not JSON is a client's mistake, answered as one.
    return failure(400, "body");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return failure(400, "body");
  // Safe: a non-null, non-array object; its two fields are checked below.
  const { v, key, ...rest } = body as { readonly v?: unknown; readonly key?: unknown };
  if (Object.keys(rest).length > 0) return failure(400, "body");
  if (v !== PROTOCOL) return failure(400, "version");
  return typeof key === "string" && isDeviceKey(key) ? key : failure(400, "body");
}

/**
 * `GET /link?device=<hash>`: hands the upgrade to the device's object, which waits for the `hello` with the key.
 * @param request - the upgrade, from an allowed origin
 * @param env - the Worker's bindings
 */
export async function openLink(request: Request, env: Env): Promise<Response> {
  const device = new URL(request.url).searchParams.get("device") ?? "";
  if (!isDeviceHash(device)) return failure(400, "device");
  if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return failure(426, "upgrade");
  if (!(await isUnderRate(env, env.LINK, addressOf(request)))) {
    log("link-limited");
    return failure(429, "rate");
  }
  return env.DEVICES.getByName(device).fetch(request);
}

/**
 * `POST /link/code`: a new pairing code for the device, good for ten minutes and one sign-in; its earlier code ends.
 * @param request - `{ v, key }` from an allowed origin
 * @param env - the Worker's bindings
 * @returns 201 `{ code, until }`; 429 past a rate limit; 503 when the day's rows are used up
 */
export async function issueCode(request: Request, env: Env): Promise<Response> {
  const key = await readKey(request);
  if (key instanceof Response) return key;
  const device = await hashSecret(key);
  // Both are asked, so a flood from one address cannot use up a device's codes unseen, nor one device an address's.
  const [isAddressUnder, isDeviceUnder] = [await isUnderRate(env, env.CODE, addressOf(request)), await isUnderRate(env, env.CODE, `device:${device}`)];
  if (!isAddressUnder || !isDeviceUnder) {
    log("code-limited");
    return failure(429, "rate");
  }
  const code = drawCode();
  const now = Date.now();
  const until = now + CODE_TTL_MS;
  if (!(await env.DESK.getByName(DESK_NAME).issueCode(device, await hashSecret(code), until, now))) {
    log("rows-full");
    return failure(503, "full");
  }
  log("code-issued");
  return json(201, { code, until });
}

/**
 * `POST /link/forget`: ends every assistant's sign-in for the device, its waiting code and its open link.
 * @param request - `{ v, key }` from an allowed origin
 * @param env - the Worker's bindings with the sign-in library's storage
 * @returns 200 `{ ok: true }`
 */
export async function forgetDevice(request: Request, env: AuthEnv): Promise<Response> {
  const key = await readKey(request);
  if (key instanceof Response) return key;
  if (!(await isUnderRate(env, env.CODE, addressOf(request)))) return failure(429, "rate");
  const device = await hashSecret(key);
  const grants = await revokeDevice(env, device);
  await env.DESK.getByName(DESK_NAME).forgetCodes(device, Date.now());
  await env.DEVICES.getByName(device).forget();
  log("device-forgotten", { grants });
  return json(200, { ok: true });
}
