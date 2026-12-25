// Where a free clip is (agents media SPEC §6; lazy, with free.ts): which file of Wikimedia Commons a wanted file names —
// itself, or through a Wikipedia article's Wikidata item — and what Commons says of that file. The shapes of its answers:
// docs/agents/STACK.md, "Media". What names a clip may come from anybody's quiz file, so it is checked again before it is
// asked for: a Wikipedia is one of the known ones, and only Wikimedia's own addresses are handed on (media PLAN fence 5).
import type { MediaAttribution } from "@simeonts/quizzard-quiz-core";
import type { FreeClip } from "@simeonts/quizzard-quiz-core/wanted";
import { PICTURE_WIKIS, articleTitle, commonsTitle } from "@simeonts/quizzard-quiz-core/draft";
import { best, claimsOf, pages } from "../screens/ai/pictures/articles.ts";
import { COMMONS_API, type FileInfo, RIGHTS_ASKED, attributionOf, creditOf, infosOf, isFree, ownerOf } from "../screens/ai/pictures/commons.ts";
import { BATCH, SourceUnreachable, getJson, isWikimedia } from "../screens/ai/pictures/net.ts";

/** A sound on Commons that a quiz can carry. */
export interface FreeSound {
  /** The address of its MP3. */
  readonly url: string;
  /** The size of that MP3, when Commons says it: it does for a file that is an MP3 itself. */
  readonly bytes?: number;
  readonly seconds?: number;
  readonly credit: string;
  /** What the credits list adds to the credit. */
  readonly attribution?: MediaAttribution;
}

/** What Commons has under a title: a sound, nothing, a file that is no sound, or a sound without an MP3. */
export type ClipFound = FreeSound | "missing" | "not-sound" | "no-mp3";

/** Notes for an instrument, not a sound: what they sound like is the player's choice. */
const MIDI = /^audio\/(?:x-|sp-)?midi?$/;
/** The types an MP3 is known by. */
const MP3_MIMES: readonly string[] = ["audio/mpeg", "audio/mp3"];
/** The MP3 among the copies Commons makes of a sound; the list also has other formats and streams. */
const MP3_KEY = "mp3";

/**
 * What is asked of a file. `duration` has no name of its own here: it comes with `size`.
 */
const ASKED = { prop: "videoinfo", viprop: "url|mime|mediatype|size|derivatives|extmetadata", viextmetadatafilter: RIGHTS_ASKED } as const;
/** Files a search gives. */
const SEARCH_MAX = 8;

/** The number under a name of an answer. */
function numberAt(info: FileInfo, name: string): number | undefined {
  const value = info[name];
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** The address of the copy Commons made as an MP3. */
function mp3Of(info: FileInfo): unknown {
  const copies = Array.isArray(info["derivatives"]) ? (info["derivatives"] as (FileInfo | null)[]) : [];
  return copies.find((copy) => copy?.["transcodekey"] === MP3_KEY)?.["src"];
}

/** What a file's `videoinfo` says it is. */
function clipOf(info: FileInfo | undefined): ClipFound {
  if (!info) return "missing";
  const mime = typeof info["mime"] === "string" ? info["mime"].toLowerCase() : "";
  // An Ogg file is `application/ogg`, whatever is in it: then the media type tells sound from film.
  const isSound = mime.startsWith("audio/") || info["mediatype"] === "AUDIO";
  if (!isSound || MIDI.test(mime)) return "not-sound";
  // No licence named, or one that forbids playing for money or cutting: not a free sound, so the person is asked for a file.
  if (!isFree(info)) return "missing";
  // Commons makes no MP3 of an MP3: that one is taken itself.
  const isMp3 = MP3_MIMES.includes(mime);
  const url = isMp3 ? info["url"] : mp3Of(info);
  if (typeof url !== "string" || !isWikimedia(url)) return "no-mp3";
  const bytes = isMp3 ? numberAt(info, "size") : undefined;
  const seconds = numberAt(info, "duration");
  return { url, credit: creditOf(info), ...attributionOf(info), ...(bytes === undefined ? {} : { bytes }), ...(seconds === undefined ? {} : { seconds }) };
}

/**
 * Asks Commons about sounds, 50 at a time: the clips' sibling of the pictures' `lookUpFiles`.
 * @param titles - `File:…` titles
 * @param signal - aborted when nobody waits for the answer any more
 * @returns by the title as written
 * @throws {@link SourceUnreachable} when Commons cannot be reached, asks to wait or answers with an error
 */
export async function lookUpClips(titles: readonly string[], signal: AbortSignal): Promise<Map<string, ClipFound>> {
  const found = new Map<string, ClipFound>();
  for (let start = 0; start < titles.length; start += BATCH) {
    const part = titles.slice(start, start + BATCH);
    const params = new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", redirects: "1", ...ASKED, titles: part.join("|") });
    const data = await getJson(`${COMMONS_API}?${params.toString()}`, signal);
    // An answer that is only an error says nothing of the file: it must not pass for "there is no such file".
    if (data["query"] === undefined) throw new SourceUnreachable("busy");
    for (const [title, info] of infosOf(data, part, "videoinfo")) found.set(title, clipOf(info));
  }
  return found;
}

/** The Wikidata properties from an article's subject to its clip; each but the last names the item the next is read from. */
function pathOf(play: string): readonly string[] {
  switch (play) {
    case "audio": return ["P51"];
    case "anthem": return ["P85", "P51"];
    case "voice": return ["P990"];
    case "pronunciation": return ["P443"];
    // A film, or a word of a newer Quizmage.
    default: return [];
  }
}

/** The Commons file an article's Wikidata item names for a play. */
async function articleClip({ wiki, of, play }: Extract<FreeClip, { readonly wiki: string }>, signal: AbortSignal): Promise<string | undefined> {
  const known = PICTURE_WIKIS.find((one) => one === wiki); // it becomes a part of the host's name
  const title = articleTitle(of)?.title;
  const path = pathOf(play);
  if (known === undefined || title === undefined || path.length === 0) return undefined;
  let value = (await pages(known, [title], signal)).get(title)?.item;
  for (const property of path) {
    if (value === undefined) return undefined;
    const claims = (await claimsOf([value], signal)).get(value);
    value = claims && best(claims, property);
  }
  return value === undefined ? undefined : commonsTitle(`File:${value}`);
}

/**
 * The Commons file a wanted file's free clip names.
 * @param free - a file, or an article and which of its clips; any text of an opened quiz file
 * @param signal - aborted when nobody waits for the answer any more
 * @returns its title, `File:…`; `undefined` when there is none, and then nothing but Wikimedia was asked
 */
export async function freeTitle(free: FreeClip, signal: AbortSignal): Promise<string | undefined> {
  return "file" in free ? commonsTitle(free.file) : articleClip(free, signal);
}

/** One file a search found, as Commons describes it: every text is a stranger's. */
export interface FoundFile {
  readonly title: string;
  readonly mime: string;
  readonly seconds?: number;
  readonly bytes?: number;
  readonly author: string;
  readonly licence: string;
}

/** A page of a search's answer as a file; `null` for one that is not of the type, not free, or a sound a quiz cannot carry. */
function foundFile(page: FileInfo, type: "audio" | "video"): FoundFile | null {
  const [info] = Array.isArray(page["videoinfo"]) ? (page["videoinfo"] as (FileInfo | undefined)[]) : [];
  const title = page["title"];
  const mime = info?.["mime"];
  if (!info || typeof title !== "string" || typeof mime !== "string" || !isFree(info)) return null;
  const isOfType = type === "audio" ? typeof clipOf(info) === "object" : mime.startsWith("video/") || info["mediatype"] === "VIDEO";
  if (!isOfType) return null;
  const seconds = numberAt(info, "duration");
  const bytes = numberAt(info, "size");
  return { title, mime, ...(seconds === undefined ? {} : { seconds: Math.round(seconds * 100) / 100 }), ...(bytes === undefined ? {} : { bytes }), ...ownerOf(info) };
}

/**
 * Searches Commons for sounds or films, in one request.
 * @param query - the words, as somebody wrote them: a parameter of Commons' own address, never one themselves
 * @param type - what kind of file
 * @param signal - aborted when nobody waits for the answer any more
 * @returns the files in Commons' own order, the best match first
 * @throws {@link SourceUnreachable} when Commons cannot be reached, asks to wait or answers with an error
 */
export async function searchClips(query: string, type: "audio" | "video", signal: AbortSignal): Promise<readonly FoundFile[]> {
  const params = new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", generator: "search", gsrnamespace: "6", gsrlimit: String(SEARCH_MAX), gsrsearch: `filetype:${type} ${query}`, ...ASKED });
  const data = await getJson(`${COMMONS_API}?${params.toString()}`, signal);
  if (data["error"] !== undefined) throw new SourceUnreachable("busy");
  // No `query` at all: nothing was found.
  const answer = (data["query"] ?? {}) as Record<string, unknown>;
  const pages = Array.isArray(answer["pages"]) ? (answer["pages"] as FileInfo[]) : [];
  // The answer lists the pages by their id; `index` is their place in the search.
  return pages.toSorted((a, b) => Number(a["index"] ?? 0) - Number(b["index"] ?? 0)).flatMap((page) => foundFile(page, type) ?? []);
}
