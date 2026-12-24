// Audio and video of a draft (agents media SPEC §4): an assistant cannot send a file, so it says what the person should
// add — `"audio": "The first 20 s of the Bulgarian anthem"`, or an object with `want`, the words its file name is
// matched by (`name`), the part to keep (`from`, `to`) and a free clip to try first (`free`). Each becomes a wanted
// file of its question (wanted.ts). Whatever is fetched later is named here by a Wikimedia Commons file or a Wikipedia
// article only: an address, also Wikimedia's own, is refused (media PLAN fence 5).
import * as limits from "../limits.ts";
import type { FreeClip, WantedFile } from "../model.ts";
import { isCutRange } from "../wanted.ts";
import { PICTURE_WIKIS, articleTitle, commonsTitle } from "./pictures.ts";
import { type Raw, type Reader, isRaw, note, pick, textOf } from "./reader.ts";

/** A file a converted draft's question waits for; one with `wanted.free` is tried by the creator before the person is asked. */
export interface PendingClip {
  readonly questionId: string;
  /** What the question holds as its `wanted`. */
  readonly wanted: WantedFile;
  /** Where in the draft it was named. */
  readonly path: string;
  /** `round` and `question` of the place (from 1). */
  readonly place: Readonly<Record<string, number>>;
}

/** The clip types a draft names, by its field. */
export const CLIP_TYPES = ["audio", "video"] as const;
/** A clip type a draft names. */
export type ClipType = (typeof CLIP_TYPES)[number];

/** Which of an article's clips a draft may name, per type; the first is meant when it names none. */
export const FREE_PLAYS: Readonly<Record<ClipType, readonly string[]>> = { audio: ["audio", "anthem", "voice", "pronunciation"], video: ["video"] };

/** The endings of the sound and video files Wikimedia Commons has (its MIDI files cannot be fetched as sound). */
const CLIP_ENDING = /\.(?:ogg|oga|opus|mp3|wav|flac|ogv|webm|mpe?g)$/i;

/** How an address starts when it has no scheme: a host and a path ("youtu.be/abc", "192.168.0.1/clip.ogg"). A title has no dot right before its "/" ("AC/DC"), or no "/" at all ("Youtube.com"). */
const HOST_PATH = /^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+\//u;

/** How every other address starts: a scheme and a slash, also a broken one ("http:/x"), "//", "www.", or a scheme that needs no slash. */
const SCHEME = /^(?:[a-z][a-z\d+.-]*:\/|\/\/|www\.|(?:data|blob|file|javascript|mailto|about):\S)/i;

/** Whether a text starts as an address does. */
const isAddress = (text: string): boolean => SCHEME.test(text) || HOST_PATH.test(text);

/** A Wikimedia file's name written where words belong: "File:Mila Rodino.ogg" ("File: the anthem, first 20 s" is words). */
const FILE_NAME = /^file:\S.*\.\w{2,5}$/i;

/** Whether a text is an address or a file's name and nothing else: no words a person can act on. A sentence that mentions one has spaces. */
const isLink = (text: string): boolean => FILE_NAME.test(text) || (!/\s/.test(text) && isAddress(text));

/** A web address anywhere in a text: a scheme with its slashes, or "www.". */
const ADDRESS_INSIDE = /:\/\/|\bwww\./i;

/**
 * Whether a text is words a person can act on: not empty, no address in it, and not only a file's name.
 * @param text - the text
 */
export const isPlainWords = (text: string): boolean => text.trim() !== "" && !isLink(text.trim()) && !ADDRESS_INSIDE.test(text);

/**
 * What a draft holds under a clip's name; nothing for `null` and an empty text.
 * @param raw - the question, or the round that is one task
 * @param type - the clip's name
 */
export function givenClip(raw: Raw, type: ClipType): unknown {
  const value = pick(raw, [type]);
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}

/** A Commons file by its name; `undefined` for an address (no title has a "/") and a file that is no clip. */
function freeFile(name: string): FreeClip | undefined {
  const title = name.includes("/") ? undefined : commonsTitle(name);
  return title !== undefined && CLIP_ENDING.test(title) ? { file: title } : undefined;
}

/** What a draft's `free` names: a Commons file, or an article and which of its clips; `undefined` for anything else. */
function freeFrom(value: unknown, type: ClipType): FreeClip | undefined {
  if (typeof value === "string") return freeFile(value);
  if (!isRaw(value)) return undefined;
  const { file, of, play, wiki } = value;
  if (typeof file === "string") return freeFile(file);
  // An article is named by its title alone: what starts as an address does is never read as one, whatever comes after.
  const article = typeof of === "string" && !of.includes("://") && !isAddress(of.trim()) ? articleTitle(of) : undefined;
  const word = play ?? FREE_PLAYS[type][0];
  const known = FREE_PLAYS[type].find((one) => typeof word === "string" && word.trim().toLowerCase() === one);
  if (!article || known === undefined) return undefined;
  const named = PICTURE_WIKIS.find((one) => typeof wiki === "string" && wiki.trim().toLowerCase() === one);
  return { wiki: named ?? article.wiki, of: article.title, play: known };
}

/** A time in seconds of the file, with its decimals; nothing for none, and an error for what is no number ("1:05"). */
function secondsOf(reader: Reader, value: unknown, path: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  const seconds = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof seconds === "number" && Number.isFinite(seconds)) return seconds;
  note(reader, "error", path, "wrong-type", { expected: "a number of seconds (65, not \"1:05\")" });
  return undefined;
}

/** Notes a value that names nothing Quizmage may fetch, with what may stand there instead. */
function refuseFree(reader: Reader, value: unknown, path: string, type: ClipType): void {
  const allowed = FREE_PLAYS[type].map((one) => `"${one}"`).join(", ");
  note(reader, "error", path, "free-not-commons", { value: typeof value === "string" ? value : JSON.stringify(value), type, allowed });
}

/**
 * The words for the person; `""` (and an error) when there are none, or only an address or a file's name. Words with a web
 * address anywhere in them are an error too: the person reads them in the app, where they must not pass for a link of its own.
 */
function wantOf(reader: Reader, value: unknown, path: string, type: ClipType): string {
  const what = textOf(reader, value, path, limits.WANTED_TEXT_MAX);
  if (what === "") note(reader, "error", path, "want-empty");
  else if (isLink(what)) refuseFree(reader, what, path, type);
  else if (ADDRESS_INSIDE.test(what)) note(reader, "error", path, "want-address");
  return what;
}

/** One clip as a wanted file. What is wrong with it is noted as errors, and then no quiz is made of what comes back. */
function readClip(reader: Reader, value: unknown, path: string, type: ClipType): WantedFile | undefined {
  if (typeof value === "string") return { type, what: wantOf(reader, value, path, type) };
  if (!isRaw(value)) {
    note(reader, "error", path, "wrong-type", { expected: "a text that says what the person should add, or an object with \"want\"" });
    return undefined;
  }
  const what = wantOf(reader, value["want"], `${path}.want`, type);
  const name = textOf(reader, value["name"], `${path}.name`, limits.WANTED_NAME_MAX);
  const isFree = value["free"] !== undefined && value["free"] !== null;
  const free = isFree ? freeFrom(value["free"], type) : undefined;
  if (isFree && !free) refuseFree(reader, value["free"], `${path}.free`, type);
  const from = secondsOf(reader, value["from"], `${path}.from`);
  const to = secondsOf(reader, value["to"], `${path}.to`);
  if (!isCutRange(from, to)) note(reader, "error", path, "cut-range", { min: limits.CUT_MIN_SECONDS });
  return { type, what, ...(name === "" ? {} : { name }), ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }), ...(free ? { free } : {}) };
}

/**
 * The clip a draft's question asks for, as its wanted file; `undefined` when it names none. A question has one file of
 * its own: a second clip, or a picture beside it, is an error.
 * @param reader - the reading
 * @param raw - the question as the draft holds it
 * @param path - where
 * @param hasPicture - whether it names a picture of its own
 */
export function clipOf(reader: Reader, raw: Raw, path: string, hasPicture: boolean): WantedFile | undefined {
  const types = CLIP_TYPES.filter((type) => givenClip(raw, type) !== undefined);
  if (types.length === 0) return undefined;
  const files = [...(hasPicture ? ["picture"] : []), ...types];
  if (files.length > 1) note(reader, "error", path, "clip-and-picture", { found: files.map((one) => `"${one}"`).join(", ") });
  // Every one is read, also after an error: all its problems come back in one go.
  return types.map((type) => readClip(reader, givenClip(raw, type), `${path}.${type}`, type))[0];
}

/**
 * Notes the clips a draft names in a round that plays none. An error, where a picture there is only left out: a question
 * about what is heard cannot be answered without it.
 * @param reader - the reading
 * @param raw - the question, or the round that is one task
 * @param path - where
 * @param type - the round's kind
 */
export function refuseClips(reader: Reader, raw: Raw, path: string, type: string): void {
  for (const field of CLIP_TYPES) {
    if (givenClip(raw, field) !== undefined) note(reader, "error", `${path}.${field}`, "clip-not-in-this-round", { type, field });
  }
}
