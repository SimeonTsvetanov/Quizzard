// The two requests door B makes of the relay beside its socket (agents SPEC §4b; services/agents `POST /link/code`,
// `POST /link/forget`): a pairing code for the sign-in page, and "forget this device", which ends every assistant's
// sign-in. Both carry the device's key in the body, never in an address. Each answer is read by hand and turned into
// one typed result — never a thrown error — so the row can say what to do next. The only file of the creator that
// calls `fetch` on the relay.
import { PROTOCOL, isCode } from "@simeonts/quizzard-quiz-agent-link";

/** The `fetch` a request goes through (the browser's, or a fake in tests). */
export type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** How long the relay may take to answer, in ms, before the request counts as not answered. */
export const DESK_TIMEOUT_MS = 10_000;

/**
 * What asking for a code gave: the code and when it ends (the relay's clock), or why not — `busy` (too many codes
 * from here: wait a minute), `full` (the relay's day is used up), `offline` (no answer at all) or `error`.
 */
export type CodeResult =
  | { readonly kind: "ok"; readonly code: string; readonly until: number }
  | { readonly kind: "busy" | "full" | "offline" | "error" };

/** Posts `{ v, key }` to a route of the relay; `null` when no answer came. */
async function post(relay: string, path: string, key: string, fetcher: Fetch): Promise<Response | null> {
  try {
    // No Content-Type header: a text body keeps the request "simple", so no preflight costs the relay a second request.
    return await fetcher(`${relay}${path}`, { method: "POST", body: JSON.stringify({ v: PROTOCOL, key }), credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(DESK_TIMEOUT_MS) });
  } catch {
    // Because `fetch` rejects only when no answer came (no network, a blocked address, the timeout).
    return null;
  }
}

/**
 * Asks the relay for a pairing code for this device; its earlier code ends.
 * @param relay - the relay's origin
 * @param key - the device's key
 * @param fetcher - the `fetch` to use
 * @returns the code, or why there is none; never throws
 */
export async function requestCode(relay: string, key: string, fetcher: Fetch): Promise<CodeResult> {
  const response = await post(relay, "/link/code", key, fetcher);
  if (response === null) return { kind: "offline" };
  if (response.status === 429) return { kind: "busy" };
  if (response.status === 503) return { kind: "full" };
  if (response.status !== 201) return { kind: "error" };
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    // Because a body that is not JSON (a proxy's page) is simply not the relay's answer.
    return { kind: "error" };
  }
  const code: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "code") : undefined;
  const until: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "until") : undefined;
  return typeof code === "string" && isCode(code) && typeof until === "number" && Number.isFinite(until) ? { kind: "ok", code, until } : { kind: "error" };
}

/**
 * Tells the relay to forget a device: every assistant's sign-in for it ends, and its waiting code and open link.
 * @param relay - the relay's origin
 * @param key - the device's key
 * @param fetcher - the `fetch` to use
 * @returns `done` when the relay did it — or refused the key's shape for good, so there is nothing to try again —
 * and `later` when it did not answer or could not just now
 */
export async function forgetDevice(relay: string, key: string, fetcher: Fetch): Promise<"done" | "later"> {
  const response = await post(relay, "/link/forget", key, fetcher);
  if (response === null) return "later";
  return response.status === 200 || response.status === 400 || response.status === 413 ? "done" : "later";
}
