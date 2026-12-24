// What every picture source shares (screens/ai/pictures/), and the free clips (wanted/free.ts): one fetch that tells "no
// connection" from "the source asks to wait", the size of a batch, the renames a MediaWiki answer reports, and how a
// credit line is cut.

/** Thrown when a source cannot be reached or asks to wait. */
export class SourceUnreachable extends Error {
  constructor(readonly reason: "offline" | "busy") {
    super(reason);
  }
}

/** Most titles in one question to a MediaWiki API (its limit). */
export const BATCH = 50;
/** Longest credit line, in characters. */
const CREDIT_MAX = 140;

/** The hosts of Wikimedia: Commons and its files, the Wikipedias, Wikidata. */
const WIKIMEDIA_HOST = /(?:^|\.)(?:wikimedia|wikipedia|wikidata)\.org$/;
/** How long an address that failed may take to show that it is there, in ms. */
const ANSWER_WAIT_MS = 5_000;

/**
 * Tells whether an address is one of Wikimedia's own.
 * @param address - any text, also one that is no address
 */
export function isWikimedia(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname } = new URL(address);
  return protocol === "https:" && WIKIMEDIA_HOST.test(hostname);
}

/**
 * Whether Wikimedia refused a fetch that failed. Its "too many requests" (429) has no CORS header, so the page gets the
 * same error as without a connection (docs/agents/STACK.md, "Media"): the address is asked once more in the mode that
 * needs no such header — it tells nothing but that the host answered.
 */
async function isRefusal(url: string, signal: AbortSignal): Promise<boolean> {
  if (!navigator.onLine || !isWikimedia(url)) return false;
  try {
    await fetch(url, { method: "HEAD", mode: "no-cors", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.any([signal, AbortSignal.timeout(ANSWER_WAIT_MS)]) });
    return true;
  } catch {
    return false; // because it cannot be reached at all: no connection, or none to this host
  }
}

/**
 * A fetch without cookies or referrer that says "offline" when there is no connection and "busy" when the
 * source asks to wait (429, or a server error) — also when it does so in a way a page cannot read.
 * @param url - the address
 * @param signal - aborted when the window closes
 */
export async function get(url: string, signal: AbortSignal): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new SourceUnreachable((await isRefusal(url, signal)) ? "busy" : "offline");
  }
  if (response.status === 429 || response.status >= 500) throw new SourceUnreachable("busy");
  return response;
}

/**
 * The JSON of an answer that must be one: a refused or broken answer counts as "busy".
 * @param url - the address
 * @param signal - aborted when the window closes
 */
export async function getJson(url: string, signal: AbortSignal): Promise<Record<string, unknown>> {
  const response = await get(url, signal);
  if (!response.ok) throw new SourceUnreachable("busy");
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    throw new SourceUnreachable("busy");
  }
}

/**
 * What a MediaWiki answer says it renamed: written titles to their normal form, redirects to their target.
 * @param query - the answer's `query`
 */
export function renames(query: Record<string, unknown>): Map<string, string> {
  const steps = new Map<string, string>();
  const moves = [query["normalized"], query["redirects"]].flatMap((list) => (Array.isArray(list) ? (list as { from?: unknown; to?: unknown }[]) : []));
  for (const step of moves) if (typeof step.from === "string" && typeof step.to === "string") steps.set(step.from, step.to);
  return steps;
}

/**
 * Where a written title ends up after the renames (at most three steps).
 * @param steps - the renames
 * @param title - the title as written
 */
export function followed(steps: ReadonlyMap<string, string>, title: string): string {
  let name = title;
  for (let hop = 0; hop < 3 && steps.has(name); hop += 1) name = steps.get(name) ?? name;
  return name;
}

/**
 * A credit line from its parts, the empty ones left out, cut to a line.
 * @param parts - author, licence, source…
 */
export function creditLine(parts: readonly string[]): string {
  const line = parts.filter((part) => part !== "").join(" · ");
  return line.length > CREDIT_MAX ? `${line.slice(0, CREDIT_MAX - 1)}…` : line;
}
