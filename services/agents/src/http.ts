// The Worker's own answers (the app's routes; the sign-in's and /mcp's come from their libraries): JSON bodies, the error
// codes the app can get, the `Origin` allowlist and its CORS headers — as the room server's (services/rooms/src/http.ts).
// A browser check, not a secret: CORS headers go only to the pages in `ORIGINS`.

/** Every error the app's routes answer, as `{ error }`. */
export type ErrorCode = "not-found" | "origin" | "upgrade" | "body" | "version" | "rate" | "full" | "device" | "method" | "https";

/** How long a browser may keep a preflight's answer, in seconds. */
const PREFLIGHT_MAX_AGE = "86400";
/** Seconds a client waits after a 429: the rate limits' period. */
const RETRY_AFTER = "60";

/**
 * Answers with a JSON body.
 * @param status - the HTTP status
 * @param body - anything `JSON.stringify` writes
 */
export function json(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Answers with `{ error: code }`; a 429 also says when to try again.
 * @param status - the HTTP status
 * @param code - what went wrong, for the client to translate
 */
export function failure(status: number, code: ErrorCode): Response {
  const response = json(status, { error: code });
  if (status === 429) response.headers.set("Retry-After", RETRY_AFTER);
  return response;
}

/**
 * Reads a list of origins separated by spaces or commas (`ORIGINS`, `MCP_ORIGINS`).
 * @param text - the variable's value
 */
export function readOrigins(text: string): ReadonlySet<string> {
  return new Set(text.split(/[\s,]+/).filter((origin) => origin !== ""));
}

/**
 * Returns the request's `Origin` when it is allowed, else `null` (also when there is none: browsers always send one on
 * a cross-origin `POST` and on a WebSocket upgrade).
 * @param request - the incoming request
 * @param origins - the allowlist
 */
export function allowedOrigin(request: Request, origins: ReadonlySet<string>): string | null {
  const origin = request.headers.get("Origin");
  return origin !== null && origins.has(origin) ? origin : null;
}

/**
 * Answers a preflight: 204 for an allowed origin (methods and headers the app's routes are called with), else 403.
 * @param origin - the allowed origin, or `null`
 */
export function preflight(origin: string | null): Response {
  if (origin === null) return failure(403, "origin");
  return new Response(null, {
    status: 204,
    headers: { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": PREFLIGHT_MAX_AGE },
  });
}

/**
 * Adds the CORS headers for an allowed origin, and `Vary: Origin` always, so no cache hands one page's answer to another.
 * A switching (101) response is returned as it is: CORS does not apply to a WebSocket.
 * @param response - the route's answer
 * @param origin - the allowed origin, or `null`
 */
export function withCors(response: Response, origin: string | null): Response {
  if (response.status === 101) return response;
  // because a response from a Durable Object's fetch may have immutable headers, it is copied first
  const copy = new Response(response.body, response);
  copy.headers.append("Vary", "Origin");
  if (origin !== null) copy.headers.set("Access-Control-Allow-Origin", origin);
  return copy;
}

/**
 * Reads a request's body as text, giving up as soon as it is larger than allowed: a body is never held whole in memory
 * before its size is known, whatever `Content-Length` says or leaves out.
 * @param request - the request; its body is used up
 * @param maxBytes - the most bytes
 * @returns the text; `null` when the body is larger
 */
export async function readLimited(request: Request, maxBytes: number): Promise<string | null> {
  if (Number(request.headers.get("Content-Length") ?? "0") > maxBytes) return null;
  if (request.body === null) return "";
  // Safe: a request's body is a stream of bytes.
  const reader = request.body.getReader() as ReadableStreamDefaultReader<Uint8Array>;
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const step = await reader.read();
    if (step.done) break;
    const { value } = step;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const whole = new Uint8Array(bytes);
  let at = 0;
  for (const chunk of chunks) {
    whole.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(whole);
}

/** A year, as browsers are told to keep to https. */
const HSTS = "max-age=31536000; includeSubDomains";

/**
 * Adds `Strict-Transport-Security` to an answer. A switching (101) response is returned as it is.
 * @param response - any answer of the Worker
 */
export function withHsts(response: Response): Response {
  if (response.status === 101) return response;
  // because a response from a library or a Durable Object may have immutable headers, it is copied first
  const copy = new Response(response.body, response);
  copy.headers.set("Strict-Transport-Security", HSTS);
  return copy;
}
