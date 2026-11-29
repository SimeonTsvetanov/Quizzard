// Wikimedia Commons (screens/ai/pictures/): one question for up to 50 files — each one's address at a size that
// fits the slide, its type, its author and licence. Every source but FlagCDN and the Art Institute ends here.
import { BATCH, creditLine, followed, getJson, renames } from "./net.ts";

/** What Commons says of one file. */
export type Found = { readonly url: string; readonly credit: string } | "missing" | "not-image";

const API = "https://commons.wikimedia.org/w/api.php";
/** Long side of the copy that is fetched; Commons rounds it up to its next standard thumbnail width. */
const EDGE = 1600;

/** The text of an author field, which Commons gives as a bit of HTML; never put in the page as HTML. */
function plain(html: unknown): string {
  if (typeof html !== "string") return "";
  const text = new DOMParser().parseFromString(html, "text/html").body.textContent;
  return text.replace(/\s+/g, " ").trim();
}

/** "Author · Licence · Wikimedia Commons". */
function creditOf(info: Record<string, unknown>): string {
  const meta = (info["extmetadata"] ?? {}) as Record<string, { value?: unknown } | undefined>;
  return creditLine([plain(meta["Artist"]?.value), plain(meta["LicenseShortName"]?.value), "Wikimedia Commons"]);
}

/** What Commons answered for each asked title, following its renames and redirects. */
function answers(data: Record<string, unknown>, titles: readonly string[]): Map<string, Found> {
  const query = (data["query"] ?? {}) as Record<string, unknown>;
  const steps = renames(query);
  const pages = new Map<string, Record<string, unknown>>();
  if (Array.isArray(query["pages"])) for (const page of query["pages"] as Record<string, unknown>[]) if (typeof page["title"] === "string") pages.set(page["title"], page);
  const found = new Map<string, Found>();
  for (const title of titles) {
    const page = pages.get(followed(steps, title));
    const info = Array.isArray(page?.["imageinfo"]) ? (page["imageinfo"] as Record<string, unknown>[])[0] : undefined;
    const url = info?.["thumburl"] ?? info?.["url"];
    if (!page || page["missing"] !== undefined || page["invalid"] !== undefined || !info || typeof url !== "string") found.set(title, "missing");
    else if (typeof info["mime"] !== "string" || !info["mime"].startsWith("image/")) found.set(title, "not-image");
    else found.set(title, { url, credit: creditOf(info) });
  }
  return found;
}

/**
 * Asks Commons about the files, 50 at a time.
 * @param titles - `File:…` titles
 * @param signal - aborted when the window closes
 */
export async function lookUpFiles(titles: readonly string[], signal: AbortSignal): Promise<Map<string, Found>> {
  const found = new Map<string, Found>();
  for (let start = 0; start < titles.length; start += BATCH) {
    const part = titles.slice(start, start + BATCH);
    const params = new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", redirects: "1", prop: "imageinfo", iiprop: "url|mime|extmetadata", iiextmetadatafilter: "Artist|LicenseShortName", iiurlwidth: String(EDGE), iiurlheight: String(EDGE), titles: part.join("|") });
    for (const [title, one] of answers(await getJson(`${API}?${params.toString()}`, signal), part)) found.set(title, one);
  }
  return found;
}
