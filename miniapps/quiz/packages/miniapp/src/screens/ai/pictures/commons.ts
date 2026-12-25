// Wikimedia Commons (screens/ai/pictures/): one question for up to 50 files — each one's address at a size that
// fits the slide, its type, its author and licence. Every source but FlagCDN and the Art Institute ends here.
import { type MediaAttribution, licenceUrl } from "@simeonts/quizzard-quiz-core";
import { BATCH, creditLine, followed, getJson, renames } from "./net.ts";

/** What Commons says of one file. */
export type Found = { readonly url: string; readonly credit: string; readonly attribution?: MediaAttribution } | "missing" | "not-image";

/** Commons' API. */
export const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
/** Long side of the copy that is fetched; Commons rounds it up to its next standard thumbnail width. */
const EDGE = 1600;
/** What is asked of a file's rights: who made it, how they want to be named, and the licence with its address. */
export const RIGHTS_ASKED = "Artist|Attribution|LicenseShortName|LicenseUrl";
/** Longest author kept for the credits list, in characters: some fields hold a whole paragraph. */
const AUTHOR_MAX = 500;

/** The text of an author field, which Commons gives as a bit of HTML; never put in the page as HTML. */
function plain(html: unknown): string {
  if (typeof html !== "string") return "";
  const text = new DOMParser().parseFromString(html, "text/html").body.textContent;
  return text.replace(/\s+/g, " ").trim();
}

/** What Commons tells of one file: the first entry of its `imageinfo` or `videoinfo`. */
export type FileInfo = Readonly<Record<string, unknown>>;

/** One field of what Commons says of a file's rights, as plain text; empty where it does not say. */
function rightOf(info: FileInfo, name: "Artist" | "Attribution" | "LicenseShortName" | "LicenseUrl"): string {
  const meta = (info["extmetadata"] ?? {}) as Record<string, { value?: unknown } | undefined>;
  return plain(meta[name]?.value);
}

/**
 * Whose a file is, as plain text; empty where Commons does not say. An author who set how to be named is named so.
 * @param info - with its `extmetadata`
 */
export function ownerOf(info: FileInfo): { readonly author: string; readonly licence: string } {
  return { author: rightOf(info, "Attribution") || rightOf(info, "Artist"), licence: rightOf(info, "LicenseShortName") };
}

/** What a licence's short name has when the file may not be used for money (NC) or not be changed, so not cut (ND). */
const NOT_FREE = /\b(NC|ND)\b/;

/**
 * Whether a file may be taken into a quiz by what Commons says of its licence: it names one, and that one allows playing
 * the quiz anywhere and cutting the file. A file without a named licence counts as not there — nobody could credit it.
 * @param info - with its `extmetadata`
 */
export function isFree(info: FileInfo): boolean {
  const { licence } = ownerOf(info);
  return licence !== "" && !NOT_FREE.test(licence);
}

/**
 * The credit line of a file: "Author · Licence · Wikimedia Commons".
 * @param info - with its `extmetadata`
 */
export function creditOf(info: FileInfo): string {
  const { author, licence } = ownerOf(info);
  return creditLine([author], [licence, "Wikimedia Commons"]);
}

/**
 * What a full credit needs that the credit line does not say: the licence's address, and an author the line shortened.
 * @param info - with its `extmetadata`
 * @returns as fields to spread into what is known of the file; none when the line says everything
 */
export function attributionOf(info: FileInfo): { readonly attribution?: MediaAttribution } {
  const { author } = ownerOf(info);
  // Commons still writes some addresses as "http://…" or "//…"; every licence's host answers on https.
  const url = licenceUrl(rightOf(info, "LicenseUrl").replace(/^(?:http:)?\/\//, "https://"));
  const isWhole = creditOf(info).startsWith(author);
  if (isWhole && url === undefined) return {};
  const name = author.length > AUTHOR_MAX ? `${author.slice(0, AUTHOR_MAX - 1).trimEnd()}…` : author;
  return { attribution: { ...(isWhole ? {} : { author: name }), ...(url === undefined ? {} : { licenceUrl: url }) } };
}

/**
 * What Commons answered for each asked title, following its renames and redirects; `undefined` for a file it does not have.
 * @param data - the answer
 * @param titles - the titles that were asked
 * @param prop - what was asked of them
 */
export function infosOf(data: Record<string, unknown>, titles: readonly string[], prop: "imageinfo" | "videoinfo"): Map<string, FileInfo | undefined> {
  const query = (data["query"] ?? {}) as Record<string, unknown>;
  const steps = renames(query);
  const pages = new Map<string, Record<string, unknown>>();
  if (Array.isArray(query["pages"])) for (const page of query["pages"] as Record<string, unknown>[]) if (typeof page["title"] === "string") pages.set(page["title"], page);
  return new Map(titles.map((title) => {
    const page = pages.get(followed(steps, title));
    const isThere = page !== undefined && page["missing"] === undefined && page["invalid"] === undefined;
    return [title, isThere && Array.isArray(page[prop]) ? (page[prop] as FileInfo[])[0] : undefined];
  }));
}

/** The picture of each asked title. */
function answers(data: Record<string, unknown>, titles: readonly string[]): Map<string, Found> {
  const found = new Map<string, Found>();
  for (const [title, info] of infosOf(data, titles, "imageinfo")) {
    const url = info?.["thumburl"] ?? info?.["url"];
    // A picture whose licence is not named, or not free, is as good as not there: the question goes without it.
    if (!info || typeof url !== "string" || !isFree(info)) found.set(title, "missing");
    else if (typeof info["mime"] !== "string" || !info["mime"].startsWith("image/")) found.set(title, "not-image");
    else found.set(title, { url, credit: creditOf(info), ...attributionOf(info) });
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
    const params = new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", redirects: "1", prop: "imageinfo", iiprop: "url|mime|extmetadata", iiextmetadatafilter: RIGHTS_ASKED, iiurlwidth: String(EDGE), iiurlheight: String(EDGE), titles: part.join("|") });
    for (const [title, one] of answers(await getJson(`${COMMONS_API}?${params.toString()}`, signal), part)) found.set(title, one);
  }
  return found;
}
