// A Wikipedia article's pictures (screens/ai/pictures/): the article's Wikidata item and free main picture in one
// question to its Wikipedia (up to 50 titles), then the item's pictures in one question to Wikidata (up to 50
// items) — its image (P18), flag (P41, or FlagCDN by its ISO code P297), logo (P154), coat of arms (P94) and
// location map (P242), each a Commons file. A deprecated value, or one that has ended (P582), is skipped.
import { type PictureRef, pictureKey } from "@simeonts/quizzard-quiz-core/draft";
import { flagCodes, flagFile } from "./flags.ts";
import { BATCH, followed, getJson, renames } from "./net.ts";
import type { Source } from "./sources.ts";

/** An article picture asked for. */
type ArticleRef = Extract<PictureRef, { readonly from: "article" }>;

/** What a Wikipedia says of one article: its Wikidata item and its free main picture. */
export interface Page {
  readonly item?: string;
  readonly image?: string;
}

/** The Wikidata properties of each picture an article can have. */
const PROPERTY = { photo: "P18", flag: "P41", logo: "P154", arms: "P94", map: "P242" } as const;

/**
 * The pages of the titles, 50 at a time: their item and free main picture.
 * @param wiki - one of core's `PICTURE_WIKIS`: it becomes part of the host's name
 * @param titles - the articles
 * @param signal - aborted when the window closes
 * @returns by the title as written; none for a missing article
 */
export async function pages(wiki: string, titles: readonly string[], signal: AbortSignal): Promise<Map<string, Page>> {
  const found = new Map<string, Page>();
  for (let start = 0; start < titles.length; start += BATCH) {
    const part = titles.slice(start, start + BATCH);
    const params = new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", redirects: "1", prop: "pageimages|pageprops", piprop: "name", pilicense: "free", ppprop: "wikibase_item", titles: part.join("|") });
    const query = ((await getJson(`https://${wiki}.wikipedia.org/w/api.php?${params.toString()}`, signal))["query"] ?? {}) as Record<string, unknown>;
    const steps = renames(query);
    const byTitle = new Map<string, Page>();
    for (const page of Array.isArray(query["pages"]) ? (query["pages"] as Record<string, unknown>[]) : []) {
      const props = (page["pageprops"] ?? {}) as Record<string, unknown>;
      const item = typeof props["wikibase_item"] === "string" ? props["wikibase_item"] : undefined;
      const image = typeof page["pageimage"] === "string" ? page["pageimage"] : undefined;
      if (typeof page["title"] === "string" && page["missing"] === undefined) byTitle.set(page["title"], { ...(item ? { item } : {}), ...(image ? { image } : {}) });
    }
    for (const title of part) {
      const page = byTitle.get(followed(steps, title));
      if (page) found.set(title, page);
    }
  }
  return found;
}

/** A claim as Wikidata writes it. */
export interface Claim {
  readonly rank?: string;
  readonly mainsnak?: { readonly datavalue?: { readonly value?: unknown } };
  readonly qualifiers?: Readonly<Record<string, unknown>>;
}

/** An item's claims, by property. */
export type Claims = Readonly<Record<string, readonly Claim[] | undefined>>;

/** A claim's value as text: a file's name, a code, or the id of the item it names. */
function valueOf(claim: Claim | undefined): string | undefined {
  const value = claim?.mainsnak?.datavalue?.value;
  const text = typeof value === "object" && value !== null && "id" in value ? value.id : value;
  return typeof text === "string" ? text : undefined;
}

/** When a claim ended (its P582 time), for ordering; 0 when it has none. */
function endOf(claim: Claim): number {
  const ends = claim.qualifiers?.["P582"];
  const time = Array.isArray(ends) ? (ends[0] as { datavalue?: { value?: { time?: unknown } } } | undefined)?.datavalue?.value?.time : undefined;
  return typeof time === "string" ? Number.parseInt(time.replace(/^\+/, ""), 10) || 0 : 0;
}

/**
 * The value of a property: one that holds now — preferred first — and, for a thing that no longer exists (a former
 * state's flag, its coat of arms), the preferred one, else the one that ended last. Never a deprecated value.
 * @param claims - an item's claims
 * @param property - "P18"
 */
export function best(claims: Claims, property: string): string | undefined {
  const usable = (claims[property] ?? []).filter((claim) => claim.rank !== "deprecated" && valueOf(claim) !== undefined);
  const current = usable.filter((claim) => claim.qualifiers?.["P582"] === undefined);
  const latest = [...usable].sort((one, other) => endOf(other) - endOf(one));
  return valueOf(current.find((claim) => claim.rank === "preferred") ?? current[0] ?? usable.find((claim) => claim.rank === "preferred") ?? latest[0]);
}

/**
 * The claims of the items, 50 at a time.
 * @param items - their ids ("Q219")
 * @param signal - aborted when the window closes
 */
export async function claimsOf(items: readonly string[], signal: AbortSignal): Promise<Map<string, Claims>> {
  const found = new Map<string, Claims>();
  for (let start = 0; start < items.length; start += BATCH) {
    const params = new URLSearchParams({ action: "wbgetentities", format: "json", origin: "*", props: "claims", ids: items.slice(start, start + BATCH).join("|") });
    const entities = ((await getJson(`https://www.wikidata.org/w/api.php?${params.toString()}`, signal))["entities"] ?? {}) as Record<string, { claims?: Record<string, readonly Claim[]> } | undefined>;
    for (const [id, entity] of Object.entries(entities)) if (entity?.claims) found.set(id, entity.claims);
  }
  return found;
}

/** The picture of one article: what its item has for the kind asked, else (for a photo) its free main picture. */
function pictureOf(ref: ArticleRef, page: Page | undefined, claims: Claims | undefined, flags: ReadonlySet<string>): Source | undefined {
  if (!page) return undefined;
  // A country's flag comes from FlagCDN when it has one for the country's code; a former state's from Wikidata.
  const code = ref.show === "flag" && claims ? best(claims, "P297")?.toLowerCase() : undefined;
  if (code !== undefined && flags.has(code)) return { direct: flagFile(code) };
  const file = claims ? best(claims, PROPERTY[ref.show]) : undefined;
  if (file !== undefined) return { commons: `File:${file.replace(/_/g, " ")}` };
  return ref.show === "photo" && page.image !== undefined ? { commons: `File:${page.image.replace(/_/g, " ")}` } : undefined;
}

/**
 * The pictures of articles: one source each, or nothing when the article or that picture of it is missing.
 * @param refs - the article pictures asked for
 * @param signal - aborted when the window closes
 * @returns by `pictureKey(ref)`
 */
export async function articlePictures(refs: readonly ArticleRef[], signal: AbortSignal): Promise<Map<string, Source>> {
  const flags = refs.some((ref) => ref.show === "flag") ? await flagCodes(signal) : new Set<string>();
  const found = new Map<string, Source>();
  const byWiki = new Map<string, Map<string, Page>>();
  for (const wiki of new Set(refs.map((ref) => ref.wiki))) {
    byWiki.set(wiki, await pages(wiki, [...new Set(refs.filter((ref) => ref.wiki === wiki).map((ref) => ref.title))], signal));
  }
  const items = [...new Set([...byWiki.values()].flatMap((list) => [...list.values()].flatMap((page) => (page.item === undefined ? [] : [page.item]))))];
  const claims = items.length > 0 ? await claimsOf(items, signal) : new Map<string, Claims>();
  for (const ref of refs) {
    const page = byWiki.get(ref.wiki)?.get(ref.title);
    const source = pictureOf(ref, page, page?.item === undefined ? undefined : claims.get(page.item), flags);
    if (source) found.set(pictureKey(ref), source);
  }
  return found;
}
