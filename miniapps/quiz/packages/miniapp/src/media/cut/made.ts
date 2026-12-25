// What a cut hands on: the new file and which part of which file it is (`MediaEntry.source`, agents media SPEC §4). Every
// cut ends here — the window's, the one without a window (wanted/part.ts) and the songs' (media/playlist.ts, pack.ts).
import type { MediaEntry, MediaSource } from "@simeonts/quizzard-quiz-core";

/** A new clip and what it is a part of. */
export interface CutMade {
  readonly file: File;
  readonly source: MediaSource;
}

/** The part of a clip to keep, in seconds of it: from its start and to its end where a side is left out. */
export interface KeptPart {
  readonly from?: number;
  readonly to?: number;
}

/** The file a cut was made from and the part that was kept. */
export interface CutOf {
  readonly name: string;
  /** Its length. */
  readonly seconds: number;
  readonly from: number;
  readonly to: number;
}

const NAME_ENDINGS: Readonly<Record<string, string>> = { "video/mp4": "mp4", "audio/mpeg": "mp3" };

/** Hundredths of a second, as a clip's own length is kept (media/clip.ts). */
const hundredths = (seconds: number): number => Math.round(seconds * 100) / 100;

/**
 * Names a cut and says what it is a part of.
 * @param blob - the new clip, with its type
 * @param of - what it was cut from; it keeps that name, with the ending of what it is now
 */
export function cutMade(blob: Blob, of: CutOf): CutMade {
  const name = `${of.name.replace(/\.[a-z0-9]{1,5}$/i, "")}.${NAME_ENDINGS[blob.type] ?? "m4a"}`;
  return { file: new File([blob], name, { type: blob.type }), source: { name: of.name, seconds: hundredths(of.seconds), from: hundredths(of.from), to: hundredths(of.to) } };
}

/**
 * The source of a clip that was cut out of another cut, told by the first file: 0:05–0:10 of what was 0:45–1:05 of a
 * song is 0:50–0:55 of the song.
 * @param source - the new clip's, as the cut wrote it
 * @param before - what the clip it was cut from is a part of; nothing for a file that was stored whole
 */
export function withinSource(source: MediaSource, before: MediaSource | undefined): MediaSource {
  if (!before) return source;
  // A copied piece is up to a few tenths longer than was asked: never told past what was kept of the first file.
  const inFirst = (seconds: number): number => hundredths(Math.min(before.from + seconds, before.to));
  return { ...before, from: inFirst(source.from), to: inFirst(source.to) };
}

/**
 * Whose a file is, as the piece cut out of it carries it on: its credit and what the credits list adds to that.
 * @param of - the file it was cut from
 */
export function rightsOf({ credit, attribution }: Pick<MediaEntry, "credit" | "attribution">): Pick<MediaEntry, "credit" | "attribution"> {
  return { ...(credit === undefined ? {} : { credit }), ...(attribution === undefined ? {} : { attribution }) };
}
