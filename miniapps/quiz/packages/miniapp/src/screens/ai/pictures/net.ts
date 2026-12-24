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

/** How many requests to Wikimedia run at once, at most (it takes 3 from one address)… */
export const AT_ONCE = 3;
/** …and how many start within a minute (it takes 200). */
export const PER_MINUTE = 150;
const MINUTE_MS = 60_000;

/** The requests to Wikimedia that run now, when the last ones started (on the page's clock), and who waits for a turn. */
const turns = { running: 0, starts: [] as number[], waiting: new Set<() => void>() };

/**
 * Waits for a turn at Wikimedia: one limit for everything this page asks of it — pictures, free clips, an assistant's
 * searches — so that no quiz and no assistant can make the device hammer it.
 * @param signal - ends the wait
 * @returns the way to give the turn back
 * @throws the signal's reason when it ends the wait
 */
async function turn(signal: AbortSignal): Promise<() => void> {
  for (;;) {
    signal.throwIfAborted();
    const now = performance.now();
    turns.starts = turns.starts.filter((start) => start > now - MINUTE_MS);
    const [oldest] = turns.starts;
    if (turns.running < AT_ONCE && turns.starts.length < PER_MINUTE) break;
    await new Promise<void>((resolve) => {
      // The minute is full: its oldest request leaves it by the clock; a busy line is left by whoever ends.
      const timer = turns.running < AT_ONCE && oldest !== undefined ? setTimeout(() => { wake(); }, oldest + MINUTE_MS - now) : undefined;
      const wake = (): void => {
        clearTimeout(timer);
        signal.removeEventListener("abort", wake);
        turns.waiting.delete(wake);
        resolve();
      };
      turns.waiting.add(wake);
      signal.addEventListener("abort", wake, { once: true });
    });
  }
  turns.running += 1;
  turns.starts.push(performance.now());
  let isOver = false;
  return () => {
    if (isOver) return;
    isOver = true;
    turns.running -= 1;
    for (const wake of [...turns.waiting]) wake();
  };
}

/**
 * A fetch without cookies or referrer that says "offline" when there is no connection and "busy" when the
 * source asks to wait (429, or a server error) — also when it does so in a way a page cannot read. A request to
 * Wikimedia waits for its turn first ({@link AT_ONCE}, {@link PER_MINUTE}) and keeps it until `read` is done.
 * @param url - the address
 * @param signal - aborted when the window closes
 * @param read - what is made of the answer: its turn lasts until this ends, so a download counts while its bytes come
 */
export async function fetched<T>(url: string, signal: AbortSignal, read: (response: Response) => Promise<T>): Promise<T> {
  const release = isWikimedia(url) ? await turn(signal) : (): void => undefined;
  try {
    let response: Response;
    try {
      response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new SourceUnreachable((await isRefusal(url, signal)) ? "busy" : "offline");
    }
    if (response.status === 429 || response.status >= 500) throw new SourceUnreachable("busy");
    return await read(response);
  } finally {
    release();
  }
}

/**
 * {@link fetched} for an answer that is read later: its turn ends when the answer begins.
 * @param url - the address
 * @param signal - aborted when the window closes
 */
export function get(url: string, signal: AbortSignal): Promise<Response> {
  return fetched(url, signal, (response) => Promise.resolve(response));
}

/**
 * The JSON of an answer that must be one: a refused or broken answer counts as "busy".
 * @param url - the address
 * @param signal - aborted when the window closes
 */
export function getJson(url: string, signal: AbortSignal): Promise<Record<string, unknown>> {
  return fetched(url, signal, async (response) => {
    if (!response.ok) throw new SourceUnreachable("busy");
    try {
      return (await response.json()) as Record<string, unknown>;
    } catch {
      throw new SourceUnreachable("busy");
    }
  });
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
 * A credit line from its parts, the empty ones left out, no longer than a line. What is cut to fit is the name — the
 * author's, a work's title — never the licence or the source after it: they are what the person must follow and show.
 * @param names - author, title…: cut from the end, with "…", when the line is too long
 * @param kept - licence, source: always whole
 */
export function creditLine(names: readonly string[], kept: readonly string[]): string {
  const join = (parts: readonly string[]): string => parts.filter((part) => part !== "").join(" · ");
  const [name, rest] = [join(names), join(kept)];
  const room = CREDIT_MAX - (rest === "" ? 0 : rest.length + 3);
  if (name.length <= room) return join([name, rest]);
  // No room for a name worth reading: the licence and the source stand alone.
  return join([room < 2 ? "" : `${name.slice(0, room - 1).trimEnd()}…`, rest]);
}
