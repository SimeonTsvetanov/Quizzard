// Artworks of the Art Institute of Chicago (api.artic.edu): public-domain works only, found by title (and artist),
// fetched through its IIIF server at the 843 px width it asks clients to use. No key; 60 requests a minute.
import { creditLine, getJson } from "./net.ts";
import type { Direct } from "./sources.ts";

const SEARCH = "https://api.artic.edu/api/v1/artworks/search";

/** Letters and digits only, in lower case and without accents: "Café" and "cafe" compare. */
const flat = (text: string): string => text.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** A title as it is compared: flat, without a leading article or a trailing year ("A Sunday on La Grande Jatte — 1884"). */
const titleKey = (text: string): string => flat(text).replace(/^(?:the|a|an) /, "").replace(/ (?:1[0-9]|20)[0-9]{2}(?: [0-9]{2,4})?$/, "");

/** A preparatory work, which a quiz never means unless it says so. */
const STUDY = /^(?:study|sketch|studies|sketches|drawing) (?:for|of|after) /;

/**
 * A public-domain artwork of the Art Institute, by title and artist; `undefined` when it has none that matches.
 * @param title - the work's title
 * @param artist - its artist ("" when not given)
 * @param signal - aborted when the window closes
 */
export async function artworkFile(title: string, artist: string, signal: AbortSignal): Promise<Direct | undefined> {
  const params = new URLSearchParams({ q: `${title} ${artist}`.trim(), "query[term][is_public_domain]": "true", fields: "id,title,artist_title,image_id", limit: "10" });
  const data = ((await getJson(`${SEARCH}?${params.toString()}`, signal))["data"] ?? []) as Record<string, unknown>[];
  const wanted = titleKey(title);
  const by = flat(artist).split(" ").at(-1) ?? "";
  // The same title (an article and a year aside), by the artist named; a study for it is another work.
  const work = data.find((one) => {
    const name = typeof one["title"] === "string" ? flat(one["title"]) : "";
    const maker = typeof one["artist_title"] === "string" ? flat(one["artist_title"]) : "";
    return typeof one["image_id"] === "string" && titleKey(name) === wanted && (STUDY.test(wanted) || !STUDY.test(name)) && (by === "" || maker.split(" ").includes(by));
  });
  if (!work || typeof work["image_id"] !== "string") return undefined;
  const maker = typeof work["artist_title"] === "string" ? work["artist_title"] : "";
  return { url: `https://www.artic.edu/iiif/2/${work["image_id"]}/full/843,/0/default.jpg`, credit: creditLine([maker, String(work["title"])], ["Art Institute of Chicago · CC0"]), name: `${flat(String(work["title"])).replace(/ /g, "-")}.jpg` };
}
