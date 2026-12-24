// Every number of the quiz creator in one place: the media limits of SPEC §5 and the model limits.
// The ops clamp to these; `open()` does NOT check them, so changing a number never locks out a quiz
// that was saved under the old one.
import type { MediaType } from "./model.ts";

const MB = 1024 * 1024;

/** Longest quiz name, in characters. */
export const QUIZ_NAME_MAX = 80;
/** Longest round name, in characters. */
export const ROUND_NAME_MAX = 60;
/** Longest rules text of a round, in characters. */
export const RULES_MAX = 600;
/** Longest question text, in characters. */
export const PROMPT_MAX = 500;
/** Longest open answer, in characters. */
export const ANSWER_TEXT_MAX = 300;
/** Longest text of one multiple-choice option, in characters. */
export const OPTION_TEXT_MAX = 120;
/** Longest explanation shown with the answer, in characters. */
export const EXPLANATION_MAX = 700;
/** Longest host note of a question, in characters. */
export const HOST_NOTE_MAX = 500;
/** Longest points note ("1 for the band, 2 with the song"), in characters. */
export const POINTS_NOTE_MAX = 80;

/** Longest description of a wanted file (`WantedFile.what`), in characters. */
export const WANTED_TEXT_MAX = 200;
/** Longest name a wanted file is matched by (`WantedFile.name`), in characters. */
export const WANTED_NAME_MAX = 80;
/** Most files one quiz may wait for. */
export const WANTED_PER_QUIZ_MAX = 100;
/** Shortest part of a clip that can be kept, in seconds: the trim bar's own least length. */
export const CUT_MIN_SECONDS = 0.5;

/** Most accepted answers of one Golden pyramid question (SPEC §10: "name a US state" has 50). */
export const LIST_ITEMS_MAX = 60;
/** Largest number (either sign) a `number` answer keeps: enough for any count, year, distance or price. */
export const NUMBER_MAX_ABS = 1e12;
/** Decimals a `number` answer keeps (8848.86 m; a guess is compared on the same rounding). */
export const NUMBER_DECIMALS = 3;
/** Longest unit of a `number` answer ("m", "km", "years"), in characters. */
export const NUMBER_UNIT_MAX = 20;

/** Lowest and highest bonus of a Safe round, and the bonus a new one starts with (SPEC §10). */
export const SAFE_BONUS_MIN = 0;
export const SAFE_BONUS_MAX = 20;
/** Lowest and highest of any whole number a round kind keeps in the round's own data (a bonus, a prize, the most points). */
export const ROUND_VALUE_MIN = SAFE_BONUS_MIN;
export const ROUND_VALUE_MAX = SAFE_BONUS_MAX;
export const SAFE_BONUS_DEFAULT = 3;

/** Most rounds in one quiz. */
export const MAX_ROUNDS = 20;
/** Most questions in one round. */
export const MAX_QUESTIONS_PER_ROUND = 50;
/** Fewest options of a multiple-choice answer (SPEC F4). */
export const MIN_OPTIONS = 2;
/** Most options of a multiple-choice answer (SPEC F4). */
export const MAX_OPTIONS = 8;

/** Fewest teams of a game: one team plays alone (SOLO-SPEC S1; was 2 until 0.57.0). */
export const MIN_TEAMS = 1;
/**
 * Most teams of a game (SPEC §6; 12 until 0.77.0). Never more than the player's heroes or team colours (13 each), so every
 * team has a hero of its own (Moni 2026-12-18; player/test/mascots.test.ts holds it): to raise it, add heroes and colours first.
 */
export const MAX_TEAMS = 13;
/** Teams of a new quiz (SPEC §6). */
export const DEFAULT_TEAMS = 4;

/** Shortest time for a question, in seconds. */
export const MIN_SECONDS = 5;
/** Longest time for a question, in seconds. */
export const MAX_SECONDS = 600;
/** Time per question of a new round, in seconds. */
export const DEFAULT_SECONDS = 30;
/** Largest points value of one question. */
export const MAX_POINTS = 100;
/** Points per question of a new round. */
export const DEFAULT_POINTS = 1;

/** Largest picture as picked, in bytes (SPEC §5: 15 MB). */
export const PICTURE_MAX_BYTES = 15 * MB;
/**
 * Largest picture taken in to be scaled down, in bytes (60 MB): a photo is stored at 1,920 px, so its
 * limit is checked on what is stored, not on what was picked.
 */
export const PICTURE_SOURCE_MAX_BYTES = 60 * MB;
/** Largest audio file, in bytes (SPEC §5: 15 MB). */
export const AUDIO_MAX_BYTES = 15 * MB;
/** Largest video file, in bytes (SPEC §5: 50 MB). */
export const VIDEO_MAX_BYTES = 50 * MB;
/** Most media in one quiz, in bytes (SPEC §5: 250 MB ≈ a 335 MB HTML file). */
export const QUIZ_MEDIA_MAX_BYTES = 250 * MB;
/** Media size above which the export warns that the file may not open on a phone (SPEC §8: 100 MB). */
export const EXPORT_WARN_BYTES = 100 * MB;
/** Long side large photos are scaled down to on import, in pixels (SPEC §5). */
export const PICTURE_MAX_EDGE_PX = 1920;

/** Long side of the small still kept with a file (a picture's thumbnail, a video's frame), in pixels. */
export const POSTER_MAX_EDGE_PX = 480;
/** Largest still kept with a file, as its `data:` address, in characters; a larger one is left out. */
export const POSTER_MAX_CHARS = 120_000;

/** What one media type accepts: its formats (MIME types) and the largest file. */
export interface MediaRule {
  readonly mimes: readonly string[];
  readonly maxBytes: number;
}

/** The accepted formats and size per media type (SPEC §5 table). M4A is reported as either MIME type. */
export const MEDIA_RULES: Readonly<Record<MediaType, MediaRule>> = {
  image: { mimes: ["image/jpeg", "image/png", "image/webp", "image/gif"], maxBytes: PICTURE_MAX_BYTES },
  audio: { mimes: ["audio/mpeg", "audio/mp4", "audio/x-m4a"], maxBytes: AUDIO_MAX_BYTES },
  video: { mimes: ["video/mp4"], maxBytes: VIDEO_MAX_BYTES },
};

/** Why a picked file is refused, with the rule that refused it — enough for a message that names the limit (AC5). */
export type MediaCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "format" | "too-big" | "quiz-full"; readonly rule: MediaRule };

/**
 * Checks a picked file against SPEC §5 before anything is stored from it.
 * @param file - what the picker reported: the wanted media type, the MIME type and the size
 * @param usedBytes - media already in the quiz
 */
export function checkMedia(file: { readonly type: MediaType; readonly mime: string; readonly bytes: number }, usedBytes = 0): MediaCheck {
  const rule = MEDIA_RULES[file.type];
  if (!rule.mimes.includes(file.mime.toLowerCase())) return { ok: false, reason: "format", rule };
  if (file.bytes > rule.maxBytes) return { ok: false, reason: "too-big", rule };
  if (usedBytes + file.bytes > QUIZ_MEDIA_MAX_BYTES) return { ok: false, reason: "quiz-full", rule };
  return { ok: true };
}

/**
 * The size a picture is stored at: its long side at most `maxEdge`, its shape kept, never enlarged.
 * @param width - the picture's width in pixels
 * @param height - the picture's height in pixels
 * @param maxEdge - the longest side allowed
 * @returns whole pixels, each at least 1; `isScaled` says whether anything changed
 */
export function fitWithin(width: number, height: number, maxEdge: number = PICTURE_MAX_EDGE_PX): { readonly width: number; readonly height: number; readonly isScaled: boolean } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const long = Math.max(w, h);
  if (!Number.isFinite(long) || long <= maxEdge) return { width: w, height: h, isScaled: false };
  const scale = maxEdge / long;
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)), isScaled: true };
}

const EXTENSION_MIMES: Readonly<Record<string, string>> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", heif: "image/heif",
  mp3: "audio/mpeg", m4a: "audio/mp4", mp4: "video/mp4", wav: "audio/wav", ogg: "audio/ogg", mov: "video/quicktime", webm: "video/webm", svg: "image/svg+xml",
};

/**
 * The MIME type of a picked file: what the picker reported, or — when it reported nothing, as some
 * phones do — the type its name's ending stands for; `""` when neither says.
 * @param reported - `File.type`
 * @param name - the file's name
 */
export function mimeOf(reported: string, name: string): string {
  const mime = reported.trim().toLowerCase();
  if (mime !== "") return mime;
  const ending = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase() ?? "";
  return EXTENSION_MIMES[ending] ?? "";
}

/**
 * Keeps a number inside a range; anything that is not a finite number becomes the lowest value.
 * @param value - the number as typed
 * @param min - lowest allowed
 * @param max - highest allowed
 */
export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * How many UTF-16 units of a text are looked at for one character as people see it. A letter with its accents, a flag
 * or a family emoji is at most a dozen; a text with more per character is not one a person typed.
 */
const UNITS_PER_CHARACTER = 32;

/**
 * The first characters of a text as people see them — an emoji or an accented letter is one. Only the start of a long
 * text is looked at, and no further than asked: cutting a 200,000-character text to a name costs what the name costs.
 * @param text - the text
 * @param most - how many characters are wanted at most
 * @returns the characters, and whether the text has more after them
 */
function firstCharacters(text: string, most: number): { readonly characters: readonly string[]; readonly hasMore: boolean } {
  const room = (most + 1) * UNITS_PER_CHARACTER;
  const head = text.length > room ? text.slice(0, room) : text;
  const characters: string[] = [];
  for (const part of new Intl.Segmenter().segment(head)) {
    if (characters.length === most) return { characters, hasMore: true };
    characters.push(part.segment);
  }
  if (head.length === text.length) return { characters, hasMore: false };
  // The text was longer than what was looked at: the last character may be cut in half there, so it is left out.
  return { characters: characters.slice(0, -1), hasMore: true };
}

/**
 * Cuts a text to its longest allowed length, counted in characters as people see them — an emoji or
 * an accented letter is never cut in half.
 * @param text - the text as typed
 * @param max - longest allowed, in characters
 */
export function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const { characters, hasMore } = firstCharacters(text, max);
  return hasMore ? characters.join("") : text;
}

/**
 * Cuts a text that came from outside (an AI draft) to its longest allowed length the way a person would: at the end of
 * a word, with "…" — never mid-word ("…title beh", audit 2026-12-11, B-11). A text with no space in its second half is
 * cut at the limit, still with "…". Counted in characters as people see them, "…" included.
 * @param text - the text
 * @param max - longest allowed, in characters (at least 1)
 */
export function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const { characters, hasMore } = firstCharacters(text, max);
  if (!hasMore) return text;
  if (max <= 1) return characters.slice(0, max).join("");
  const kept = characters.slice(0, max - 1).join("");
  // The last space, when it leaves at least half of the room: a long single word is cut where it must be.
  const space = kept.search(/\s\S*$/u);
  const head = space >= kept.length / 2 ? kept.slice(0, space) : kept;
  return `${head.replace(/[\s,;:.\-–—]+$/u, "")}…`;
}
