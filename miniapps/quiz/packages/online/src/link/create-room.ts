// Opening a room (online ARCHITECTURE §5 "Worker routes"): `POST /rooms { v, lang }` → `201 { pin, key, until }`, or
// `503 { error: "full" }` past the day's cap, or `429` for too many tries. The answer is read by hand like every frame
// and turned into one typed result — never a thrown error — so the host's button can say what to do next.
import { type Lang, isPin, isSecret } from "@simeonts/quizzard-quiz-online-core";

/** What `POST /rooms` asks for: the protocol version and the game's language. */
export interface CreateRequest {
  readonly v: number;
  readonly lang: Lang;
}

/**
 * What opening a room gave: the room (its PIN, the host key and when it is gone), or why not — `full` for today (SPEC
 * O9), `busy` (too many tries from here: wait a minute), `offline` (no answer at all) or `error` (anything else).
 */
export type CreateResult =
  | { readonly kind: "ok"; readonly pin: string; readonly key: string; readonly until: number }
  | { readonly kind: "full" }
  | { readonly kind: "busy" }
  | { readonly kind: "offline" }
  | { readonly kind: "error" };

/** The `fetch` the request goes through (the browser's, or a fake in tests). */
export type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** How long the room server may take to answer, in ms, before the host is told there is no connection. */
export const CREATE_TIMEOUT_MS = 10_000;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The body of an answer as JSON, or `null` when it is not JSON. */
async function bodyOf(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    // Because a body that is not JSON (a proxy's page, an empty answer) is simply not the room server's answer.
    return null;
  }
}

/** A `201`'s body checked field by field: a PIN, a host key and a time. */
function openedOf(body: unknown): CreateResult {
  if (!isRecord(body)) return { kind: "error" };
  const { pin, key, until } = body;
  if (typeof pin !== "string" || !isPin(pin) || typeof key !== "string" || !isSecret(key) || typeof until !== "number" || !Number.isFinite(until)) return { kind: "error" };
  return { kind: "ok", pin, key, until };
}

/** Turns the room server's answer into a result. */
async function resultOf(response: Response): Promise<CreateResult> {
  if (response.status === 201) return openedOf(await bodyOf(response));
  if (response.status === 429) return { kind: "busy" };
  if (response.status === 503) {
    const body = await bodyOf(response);
    // A 503 that is not "full" means five drawn PINs were all taken: a try a moment later works.
    return isRecord(body) && body["error"] === "full" ? { kind: "full" } : { kind: "error" };
  }
  return { kind: "error" };
}

/**
 * Asks the room server for a new room.
 * @param origin - the room server's origin (`https://rooms.quizmage.com`; `http://localhost:8787` in the e2e build)
 * @param request - the protocol version and the game's language
 * @param fetcher - left out = the browser's `fetch`
 * @returns the room, or why there is none; never throws
 */
export async function createRoom(origin: string, request: CreateRequest, fetcher: Fetch = (input, init) => fetch(input, init)): Promise<CreateResult> {
  let response: Response;
  try {
    // No Content-Type header: a text body keeps the request "simple", so no preflight costs the server a second request.
    response = await fetcher(`${origin}/rooms`, {
      method: "POST",
      body: JSON.stringify({ v: request.v, lang: request.lang }),
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(CREATE_TIMEOUT_MS),
    });
  } catch {
    // Because `fetch` rejects only when no answer came (no network, a blocked address, the timeout).
    return { kind: "offline" };
  }
  return resultOf(response);
}
