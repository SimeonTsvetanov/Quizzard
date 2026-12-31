// The site's own visit count (`POST /visit`; docs/DECISIONS.md 2026-12-31): one row per opened page in Workers Analytics
// Engine — the page, the country Cloudflare reads from the connection, and the site the person came from. Never an
// address, a browser, a cookie or an id: two visits of one person cannot be told apart. Apart from the rooms: it touches
// no Durable Object, so it takes nothing of the day's rows, and a failure here is not a room's failure.
import { readBodyText } from "./create-body.ts";
import { failure } from "./http.ts";

/** A page of the site: its path only, lower-case words between slashes. */
const PAGE = /^\/(?:[a-z0-9-]{1,40}\/){0,3}$/;
/** A site's host name. */
const HOST = /^(?=.{1,100}$)[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
/** What is written when Cloudflare names no country. */
const NO_COUNTRY = "XX";
/** Programs that open pages by themselves, by what they call themselves; asked once, never stored. */
const ROBOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|monitor/i;

/** One opened page. */
export interface Visit {
  readonly page: string;
  /** The host of the site the person came from; empty when there is none. */
  readonly from: string;
}

/**
 * Reads `{ page, from }` from a request's body; other fields are ignored.
 * @param text - the body as text
 * @returns the visit, or `null` when the page is no page; a `from` that is no host name is left out
 */
export function readVisit(text: string): Visit | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null; // because a body that is not JSON is the client's mistake, not a failure of the Worker
  }
  if (typeof value !== "object" || value === null) return null;
  const page: unknown = Reflect.get(value, "page");
  const from: unknown = Reflect.get(value, "from");
  if (typeof page !== "string" || !PAGE.test(page)) return null;
  return { page, from: typeof from === "string" && HOST.test(from) ? from : "" };
}

/**
 * Counts one opened page and answers 204; a robot gets the same answer and is not counted.
 * @param request - the request, from an allowed origin and under the rate limit
 * @param visits - the Analytics Engine dataset
 */
export async function countVisit(request: Request, visits: AnalyticsEngineDataset): Promise<Response> {
  const text = await readBodyText(request);
  const visit = text === null ? null : readVisit(text);
  if (visit === null) return failure(400, "body");
  const country = request.cf?.country;
  // blob1 page · blob2 country · blob3 from (README "The visit count" reads them by these names).
  if (!ROBOT.test(request.headers.get("User-Agent") ?? "")) {
    visits.writeDataPoint({ indexes: [visit.page], blobs: [visit.page, typeof country === "string" ? country : NO_COUNTRY, visit.from], doubles: [1] });
  }
  return new Response(null, { status: 204 });
}
