// Which copy of a file on Wikimedia Commons is fetched for a quiz (agents media SPEC §6; lazy, with free-lookup.ts), and
// how big it may be. A sound: the MP3 Commons makes of it. A film: a WebM — Commons makes no MP4 — which free.ts turns
// into one. The copies it lists have streams (DASH, HLS) and a QuickTime film among them, so one is chosen by its key,
// never by its place in the list (docs/agents/STACK.md, "Media").
import type { WaitedFile } from "@simeonts/quizzard-quiz-core/wanted";
import type { FileInfo } from "../screens/ai/pictures/commons.ts";
import { isWikimedia } from "../screens/ai/pictures/net.ts";

/** What a free clip is: a sound or a film. */
export type ClipType = WaitedFile["type"];

/** The largest file that is fetched to make a clip of, in bytes. */
export const SOURCE_MAX_BYTES: Readonly<Record<ClipType, number>> = { audio: 30 * 1024 * 1024, video: 60 * 1024 * 1024 };

/** A file on Wikimedia's own host. */
export interface FreeCopy {
  readonly url: string;
  /** Its size, when Commons says it: for a file itself, and for a film's copies by how many bits a second of them takes. */
  readonly bytes?: number;
}

/** Why there is no copy to fetch: Commons has none a quiz can use, or every one it has is too big. */
export type NoCopy = "no-copy" | "too-big";

/** The types an MP3 is known by. */
const MP3_MIMES: readonly string[] = ["audio/mpeg", "audio/mp3"];
/** The MP3 among the copies Commons makes of a sound. */
const MP3_KEY = "mp3";
/** A WebM among the copies Commons makes of a film: "480p.vp9.webm", or "480p.webm" of the older VP8 ones. Its group is the height. */
const WEBM_KEY = /^(\d{3,4})p(?:\.vp9)?\.webm$/;
/** The height that is enough for a slide: the smallest copy of at least this many lines is fetched. */
const ENOUGH_LINES = 480;
/** The codecs of a WebM a quiz's film is made of, where its type names any. */
const WEBM_CODECS = /vp0?[89]/i;

/**
 * The number under a name of an answer.
 * @param info - what Commons says of a file or of a copy
 * @param name - the field
 * @returns `undefined` for anything but a number over 0
 */
export function numberAt(info: FileInfo, name: string): number | undefined {
  const value = info[name];
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** The copies Commons lists for a file. */
function listed(info: FileInfo): readonly FileInfo[] {
  const copies = Array.isArray(info["derivatives"]) ? (info["derivatives"] as unknown[]) : [];
  return copies.filter((copy): copy is FileInfo => typeof copy === "object" && copy !== null);
}

/** A copy at an address; none when that is not one of Wikimedia's own (media PLAN fence 5). */
function copyAt(url: unknown, bytes?: number): readonly FreeCopy[] {
  return typeof url === "string" && isWikimedia(url) ? [{ url, ...(bytes === undefined ? {} : { bytes }) }] : [];
}

/** A sound's MP3: Commons makes none of a file that is one, so that one is taken itself. */
function soundCopies(info: FileInfo): readonly FreeCopy[] {
  const mime = typeof info["mime"] === "string" ? info["mime"].toLowerCase() : "";
  if (MP3_MIMES.includes(mime)) return copyAt(info["url"], numberAt(info, "size"));
  return copyAt(listed(info).find((copy) => copy["transcodekey"] === MP3_KEY)?.["src"]);
}

/** The file itself, when it is a WebM whose codecs, where Commons names them, are the ones a film is made of. */
function ownWebm(info: FileInfo): readonly FreeCopy[] {
  if (info["mime"] !== "video/webm") return [];
  // Only a file without any finished copy is in the list itself, and then its type may name the codecs.
  const type = listed(info).find((copy) => copy["src"] === info["url"])?.["type"];
  const isOther = typeof type === "string" && type.includes("codecs") && !WEBM_CODECS.test(type);
  return isOther ? [] : copyAt(info["url"], numberAt(info, "size"));
}

/** A film's WebMs, the best to fetch first: the smallest that is tall enough, then the file itself, then the smaller ones. */
function filmCopies(info: FileInfo): readonly FreeCopy[] {
  const seconds = numberAt(info, "duration");
  const made = listed(info).flatMap((copy) => {
    const lines = Number(WEBM_KEY.exec(String(copy["transcodekey"]))?.[1] ?? 0);
    const bits = numberAt(copy, "bandwidth");
    const bytes = bits === undefined || seconds === undefined ? undefined : Math.ceil((bits * seconds) / 8);
    return lines === 0 ? [] : copyAt(copy["src"], bytes).map((one) => ({ lines, one }));
  }).toSorted((a, b) => a.lines - b.lines);
  const tall = made.filter(({ lines }) => lines >= ENOUGH_LINES);
  const low = made.filter(({ lines }) => lines < ENOUGH_LINES).toReversed();
  return [...tall.map(({ one }) => one), ...ownWebm(info), ...low.map(({ one }) => one)];
}

/**
 * The copy of a file that is fetched.
 * @param info - what Commons says of the file, which is of that type
 * @param type - sound or film
 * @returns the first of its copies, best first, that is not known to be too big; else why there is none
 */
export function copyOf(info: FileInfo, type: ClipType): FreeCopy | NoCopy {
  const copies = type === "audio" ? soundCopies(info) : filmCopies(info);
  return copies.find(({ bytes }) => bytes === undefined || bytes <= SOURCE_MAX_BYTES[type]) ?? (copies.length === 0 ? "no-copy" : "too-big");
}
