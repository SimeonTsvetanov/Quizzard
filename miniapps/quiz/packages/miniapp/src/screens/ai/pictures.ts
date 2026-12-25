// The pictures an assistant named (core draft/pictures.ts), fetched by the creator itself before the quiz is
// taken, from free sources only (screens/ai/pictures/): a Wikipedia article's picture through its Wikipedia and
// Wikidata, a flag from FlagCDN, an artwork from the Art Institute of Chicago, a Commons file. Every Commons file
// is asked about in one question for up to 50 (its address, author and licence); then each file is fetched and
// prepared like a picture the person picked (media/import.ts). What cannot be found comes back as an issue for the
// assistant — that is what stops a made-up picture. Nothing but titles, codes and file names leaves the device.
import type { MediaEntry } from "@simeonts/quizzard-quiz-core";
import { type DraftCode, type DraftIssue, type PendingPicture, type PictureRef, pictureKey } from "@simeonts/quizzard-quiz-core/draft";
import { hasRoomFor } from "../../storage/space.ts";
import { articlePictures } from "./pictures/articles.ts";
import { artworkFile } from "./pictures/artworks.ts";
import { type Found, lookUpFiles } from "./pictures/commons.ts";
import { flagCodes, flagFile } from "./pictures/flags.ts";
import { SourceUnreachable, fetched } from "./pictures/net.ts";
import type { Direct, Source } from "./pictures/sources.ts";

/** What fetching the pictures gave: every file and its description, or why none could be fetched. */
export type PictureOutcome =
  | { readonly ok: true; readonly entries: readonly MediaEntry[]; readonly files: ReadonlyMap<string, Blob>; readonly issues: readonly DraftIssue[] }
  | { readonly ok: false; readonly reason: "offline" | "busy" | "space" | "stopped" };

/** The issue for the assistant when a picture cannot be had: said for what was named. */
function issueAt(picture: PendingPicture, code: DraftCode = "picture-not-found"): DraftIssue {
  const { ref, path, place } = picture;
  const at = { level: "error", path } as const;
  if (ref.from === "article") return { ...at, code: "picture-no-article", values: { ...place, title: ref.title, wiki: ref.wiki, show: ref.show } };
  if (ref.from === "flag") return { ...at, code: "picture-no-flag", values: { ...place, code: ref.code } };
  if (ref.from === "artwork") return { ...at, code: "picture-no-artwork", values: { ...place, title: ref.title, artist: ref.artist } };
  return { ...at, code, values: { ...place, title: ref.title } };
}

/** Where each picture comes from; a picture without a source is left out (its issue is made later). */
async function sourcesOf(pictures: readonly PendingPicture[], signal: AbortSignal): Promise<Map<string, Source>> {
  const refs = pictures.map((picture) => picture.ref);
  const articles = await articlePictures(refs.filter((ref): ref is Extract<PictureRef, { from: "article" }> => ref.from === "article"), signal);
  const codes = refs.some((ref) => ref.from === "flag") ? await flagCodes(signal) : new Set<string>();
  const found = new Map<string, Source>();
  for (const picture of pictures) {
    const { ref } = picture;
    let source: Source | undefined;
    if (ref.from === "file") source = { commons: ref.title };
    else if (ref.from === "article") source = articles.get(pictureKey(ref));
    else if (ref.from === "flag") source = codes.has(ref.code) ? { direct: flagFile(ref.code) } : undefined;
    else {
      const work = await artworkFile(ref.title, ref.artist, signal);
      source = work ? { direct: work } : undefined;
    }
    if (source) found.set(picture.id, source);
  }
  return found;
}

/** Fetches one file and prepares it like a picked picture; an issue when it is not one, `"space"` when the device is full. */
async function fetchOne(picture: PendingPicture, found: Direct, usedBytes: number, signal: AbortSignal): Promise<MediaEntry & { readonly blob: Blob } | DraftIssue | "space"> {
  // Its turn at Wikimedia lasts while the bytes come (net.ts).
  const blob = await fetched(found.url, signal, async (response) => (response.ok ? response.blob() : null));
  if (!blob) return issueAt(picture);
  const file = new File([blob], found.name, { type: blob.type });
  const { importMedia } = await import("../../media/import.ts");
  const result = await importMedia(file, { type: "image", usedBytes, id: picture.id, hasRoomFor });
  if (!result.ok) return result.reason === "no-space" ? "space" : issueAt(picture, "picture-not-image");
  return { ...result.entry, credit: found.credit, ...(found.attribution === undefined ? {} : { attribution: found.attribution }), blob: result.blob };
}

/** The file to fetch for a source: a direct one as it is, a Commons one as Commons described it (or an issue). */
function fileOf(picture: PendingPicture, source: Source, commons: ReadonlyMap<string, Found>): Direct | DraftIssue {
  if ("direct" in source) return source.direct;
  const one = commons.get(source.commons) ?? "missing";
  if (one === "missing" || one === "not-image") return issueAt(picture, one === "missing" ? "picture-not-found" : "picture-not-image");
  return { ...one, attribution: { commons: source.commons, ...one.attribution }, name: source.commons.replace(/^File:/, "") };
}

/**
 * Fetches the pictures a draft named.
 * @param pictures - the pictures, one per file
 * @param usedBytes - media the quiz already has
 * @param signal - aborted when the window closes: nothing more is fetched
 * @param progress - told after each file: how many are done of how many
 */
export async function fetchPictures(pictures: readonly PendingPicture[], usedBytes: number, signal: AbortSignal, progress: (done: number, count: number) => void): Promise<PictureOutcome> {
  try {
    progress(0, pictures.length);
    const sources = await sourcesOf(pictures, signal);
    const commons = await lookUpFiles([...new Set([...sources.values()].flatMap((source) => ("commons" in source ? [source.commons] : [])))], signal);
    const issues: DraftIssue[] = [];
    const entries: MediaEntry[] = [];
    const files = new Map<string, Blob>();
    let used = usedBytes;
    for (const [index, picture] of pictures.entries()) {
      progress(index, pictures.length);
      const source = sources.get(picture.id);
      const file = source ? fileOf(picture, source, commons) : issueAt(picture);
      if ("code" in file) {
        issues.push(file);
        continue;
      }
      if (signal.aborted) return { ok: false, reason: "stopped" };
      const made = await fetchOne(picture, file, used, signal);
      if (made === "space") return { ok: false, reason: "space" };
      if ("code" in made) {
        issues.push(made);
        continue;
      }
      const { blob, ...entry } = made;
      entries.push(entry);
      files.set(entry.id, blob);
      used += entry.bytes;
    }
    progress(pictures.length, pictures.length);
    return { ok: true, entries, files, issues };
  } catch (error) {
    if (signal.aborted) return { ok: false, reason: "stopped" };
    if (error instanceof SourceUnreachable) return { ok: false, reason: error.reason };
    throw error;
  }
}
