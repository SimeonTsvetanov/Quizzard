// Cuts a clip to [start, end] and re-encodes it smaller, in the browser, with Mediabunny (WebCodecs;
// lazy: loaded with the cut window). The picked file is read in pieces from the disk, never whole
// (BlobSource), so its size is not a matter of memory; what is written is — it is collected here
// and the cut is stopped as soon as it has outgrown what a quiz takes (`maxBytes`), long before a
// phone runs out of memory. MP4 only: that is what a quiz file and an exported quiz carry — but for a sound whose packets
// are copied as they are: an MP3 stays one.
import { ALL_FORMATS, BlobSource, Conversion, Input, MP3, MP4, type MetadataTags, Mp3OutputFormat, Mp4OutputFormat, Output, type OutputFormat, Quality, StreamTarget, canEncode, type StreamTargetChunk } from "mediabunny";

/** How hard the clip is squeezed. */
export type CutLevel = "high" | "medium" | "low";

/** What to cut and how small to make it. */
export interface CutOptions {
  readonly file: Blob;
  readonly isVideo: boolean;
  readonly start: number;
  readonly end: number;
  /** The tallest picture allowed, in px; `null` = as it is. */
  readonly maxHeight: number | null;
  readonly level: CutLevel;
  /** The largest file wanted, in bytes: the cut stops when it is clearly past it. */
  readonly maxBytes: number;
  readonly onProgress: (fraction: number) => void;
  readonly signal: AbortSignal;
}

/** How a cut ended: the new file; too big for a quiz; or not possible in this browser. */
export type CutResult =
  | { readonly ok: true; readonly blob: Blob }
  | { readonly ok: false; readonly reason: "too-big" | "unsupported" | "cancelled" };

/** The raw tag that holds a recording's copyright line, by the format it is read from: MP3 (ID3), MP4, Ogg/FLAC/Matroska, WAVE. */
const COPYRIGHT_TAGS: readonly string[] = ["TCOP", "cprt", "COPYRIGHT", "ICOP"];
/** The raw tag of an MP3 that holds the recording's code (ISRC). */
const ISRC_TAG = "TSRC";
/** How the written format names the copyright line. */
const COPYRIGHT_IN = { mp3: "TCOP", mp4: "cprt" } as const;

/** The first of the raw tags that is a text with something in it. */
function textOf(raw: NonNullable<MetadataTags["raw"]>, names: readonly string[]): string | undefined {
  return names.map((name) => raw[name]).find((value): value is string => typeof value === "string" && value.trim() !== "");
}

/**
 * The raw tags a cut keeps: the words that say whose the recording is — its copyright line, under the name the written
 * format has for it, and an MP3's recording code (ISRC), which an MP4 has no tag for. They are rights information, and a
 * cut must not lose it; everything else among the raw tags goes.
 */
function rightsTags(raw: MetadataTags["raw"], to: keyof typeof COPYRIGHT_IN): MetadataTags["raw"] {
  if (!raw) return undefined;
  const copyright = textOf(raw, COPYRIGHT_TAGS);
  const isrc = to === "mp3" ? textOf(raw, [ISRC_TAG]) : undefined;
  if (copyright === undefined && isrc === undefined) return undefined;
  return { ...(copyright === undefined ? {} : { [COPYRIGHT_IN[to]]: copyright }), ...(isrc === undefined ? {} : { [ISRC_TAG]: isrc }) };
}

/**
 * The tags a cut keeps of its file's: the texts (title, artist, album: Quizmage's own music is credited by them) and,
 * of the raw tags, the rights information ({@link rightsTags}) — never the pictures or the other raw tags: three seconds
 * of a song would carry its whole cover, a megabyte and more.
 * @param to - the format that is written
 */
function textTags(to: keyof typeof COPYRIGHT_IN): (tags: MetadataTags) => MetadataTags {
  return (tags) => {
    const raw = rightsTags(tags.raw, to);
    return { ...Object.fromEntries(Object.entries(tags).filter(([name]) => name !== "images" && name !== "raw")), ...(raw ? { raw } : {}) };
  };
}

/** How far past the limit the written file may get before the cut is stopped (the last pieces are written late). */
const OVERSHOOT = 1.05;

/** Collects what the muxer writes, piece by piece with its place, and says how long the file is so far. */
function collector(): { readonly writable: WritableStream<StreamTargetChunk>; readonly size: () => number; readonly blob: (type: string) => Blob } {
  const pieces: StreamTargetChunk[] = [];
  let length = 0;
  const writable = new WritableStream<StreamTargetChunk>({
    write(chunk) {
      pieces.push(chunk);
      length = Math.max(length, chunk.position + chunk.data.byteLength);
    },
  });
  const blob = (type: string): Blob => {
    const bytes = new Uint8Array(length);
    for (const piece of pieces) bytes.set(piece.data, piece.position);
    pieces.length = 0; // the pieces are in the file now: not kept a second time
    return new Blob([bytes], { type });
  };
  return { writable, size: () => length, blob };
}

/** The height the picture is scaled to: never up. */
async function targetHeight(input: Input, maxHeight: number | null): Promise<number | null> {
  if (maxHeight === null) return null;
  const track = await input.getPrimaryVideoTrack();
  if (track === null || (await track.getDisplayHeight()) <= maxHeight) return null;
  return maxHeight;
}

/**
 * Whether the file is a clip this browser can read and decode: asked before the cut window opens, so
 * a file that only looks like a clip gets the usual refusal instead of an empty window.
 * @param file - the picked file
 * @param isVideo - whether a picture is wanted (else sound)
 */
export async function canRead(file: Blob, isVideo: boolean): Promise<boolean> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = isVideo ? await input.getPrimaryVideoTrack() : await input.getPrimaryAudioTrack();
    return track !== null && (await track.canDecode());
  } catch {
    return false;
  } finally {
    input.dispose();
  }
}

/**
 * The sound codec the cut writes: AAC where the browser can encode it, else Opus (Firefox and Linux
 * have no AAC encoder; Opus in MP4 plays in every current browser). `null` when it can write neither.
 */
async function soundCodec(): Promise<"aac" | "opus" | null> {
  if (await canEncode("aac").catch(() => false)) return "aac";
  return (await canEncode("opus").catch(() => false)) ? "opus" : null;
}

/**
 * Whether this browser can write what a quiz carries: sound (AAC or Opus) and, for a video, an H.264
 * picture. Having the encoders is not enough, so the codecs themselves are asked.
 * @param isVideo - whether a picture is wanted too
 */
export async function canWriteMp4(isVideo: boolean): Promise<boolean> {
  return (await soundCodec()) !== null && (!isVideo || (await canEncode("avc").catch(() => false)));
}

/**
 * A clip's length in seconds as its file says; 0 when it cannot be read.
 * @param file - the clip
 */
export async function clipSeconds(file: Blob): Promise<number> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    return await input.computeDuration();
  } catch {
    return 0;
  } finally {
    input.dispose();
  }
}

/**
 * Cuts and shrinks a clip.
 * @param options - the file, the part to keep, how small to make it and the limit
 */
export async function cutClip(options: CutOptions): Promise<CutResult> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(options.file) });
  try {
    return await convert(options, input);
  } finally {
    input.dispose();
  }
}

/** How a part of a sound is copied out: the container it is written in and how far its packets may move on the time line. */
interface CopyPlan {
  readonly format: OutputFormat;
  readonly mime: string;
  /** Most seconds the packets may be shifted for the container to take them; 0 = they stand exactly where they stood. */
  readonly shiftTolerance: number;
}

/** Copies the packets of a part of a sound into a new file; `null` when they cannot be copied as they are, or `signal` ended. */
async function copySound(input: Input, part: { readonly start: number; readonly end: number }, plan: CopyPlan, signal: AbortSignal): Promise<Blob | null> {
  const written = collector();
  const output = new Output({ format: plan.format, target: new StreamTarget(written.writable) });
  const conversion = await Conversion.init({ input, output, trim: { ...part }, video: { discard: true }, audio: {}, copy: { mode: "forced", shiftTolerance: plan.shiftTolerance }, tags: textTags(plan.format instanceof Mp3OutputFormat ? "mp3" : "mp4") });
  const hasLost = conversion.discardedTracks.some((one) => one.reason !== "discarded_by_user");
  if (signal.aborted || !conversion.isValid || hasLost) return null;
  signal.addEventListener("abort", () => { void conversion.cancel(); }, { once: true });
  await conversion.execute();
  return written.blob(plan.mime);
}

/**
 * How the part of a file is copied, by what the file really is (a name can say anything): an MP3 stays MP3 — its packets
 * in an MP4 are not known to play in Safari — and AAC or Opus in an MP4/M4A stays there. `null` = it must be encoded.
 */
async function copyPlan(input: Input): Promise<CopyPlan | null> {
  const format = await input.getFormat();
  const codec = await (await input.getPrimaryAudioTrack())?.getCodec();
  // An MP3 has no time stamps, so its packets must be let move, or none is taken (agents STACK "Media", 2026-12-24).
  if (format === MP3 && codec === "mp3") return { format: new Mp3OutputFormat(), mime: "audio/mpeg", shiftTolerance: Infinity };
  if (format === MP4 && (codec === "aac" || codec === "opus")) return { format: new Mp4OutputFormat(), mime: "audio/mp4", shiftTolerance: 0 };
  return null;
}

/**
 * A part of an MP3 or M4A sound, cut without encoding it again: no loss, and no encoder needed. Whole packets are kept,
 * and the few before the start that the first one needs, so the piece is a little longer than asked: up to 0.3 s, 0.6 s
 * for an MP3 of a low rate.
 * @param file - the sound
 * @param part - what to keep, in seconds of it
 * @param signal - stops the cut
 * @returns the piece in the format the file has; `null` when it cannot be copied, or `signal` ended
 */
export async function copyPart(file: Blob, part: { readonly start: number; readonly end: number }, signal: AbortSignal): Promise<Blob | null> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const plan = await copyPlan(input);
    return plan === null ? null : await copySound(input, part, plan, signal);
  } catch {
    // Not readable packet by packet, or stopped: the caller asks the signal, and else tries to encode it.
    return null;
  } finally {
    input.dispose();
  }
}

/**
 * The first `seconds` of a sound, cut without encoding it again: its packets are copied as they are, so the
 * piece sounds like the file and weighs only its share (Quizmage's own music, DECISIONS 2026-12-02). Needs no
 * encoder, so it works where {@link cutClip} cannot.
 * @param file - an MP4/M4A sound in a codec a quiz carries (AAC)
 * @param seconds - how much of its start to keep
 * @param signal - stops the cut
 * @returns the piece as M4A; `null` when the packets cannot be copied (the caller keeps the file whole)
 */
export async function copyCutSound(file: Blob, seconds: number, signal: AbortSignal): Promise<Blob | null> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    return await copySound(input, { start: 0, end: seconds }, { format: new Mp4OutputFormat(), mime: "audio/mp4", shiftTolerance: 0 }, signal);
  } catch {
    // A file that cannot be read for copying is kept whole: it is checked like any song afterwards.
    return null;
  } finally {
    input.dispose();
  }
}

/** Whether the cut was stopped — asked through a function, because the signal changes while the cut runs. */
function isStopped(signal: AbortSignal): boolean {
  return signal.aborted;
}

/** The cut itself, on an input the caller disposes of. */
async function convert(options: CutOptions, input: Input): Promise<CutResult> {
  const { isVideo, signal } = options;
  const written = collector();
  const output = new Output({ format: new Mp4OutputFormat(), target: new StreamTarget(written.writable) });
  const height = isVideo ? await targetHeight(input, options.maxHeight) : null;
  const quality = new Quality(options.level);
  // The codecs are named: a quiz carries H.264 with AAC (or Opus), whatever else MP4 allows and the browser offers.
  const sound = await soundCodec();
  if (sound === null) return { ok: false, reason: "unsupported" };
  const conversion = await Conversion.init({
    input,
    output,
    trim: { start: options.start, end: options.end },
    video: isVideo ? { codec: "avc", quality, ...(height === null ? {} : { height }) } : { discard: true },
    audio: { codec: sound, quality },
    tags: textTags("mp4"),
  });
  // The window was closed while the cut was being prepared: nothing is started.
  if (signal.aborted) return { ok: false, reason: "cancelled" };
  // Every track must make it: a video that would lose its sound, or its picture, is not the clip that was picked.
  const hasLost = conversion.discardedTracks.some((one) => one.reason !== "discarded_by_user");
  if (!conversion.isValid || hasLost) return { ok: false, reason: "unsupported" };
  const over = { isTooBig: false };
  conversion.onProgress = (fraction) => {
    options.onProgress(fraction);
    if (!over.isTooBig && written.size() > options.maxBytes * OVERSHOOT) {
      over.isTooBig = true;
      void conversion.cancel();
    }
  };
  signal.addEventListener("abort", () => { void conversion.cancel(); }, { once: true });
  try {
    await conversion.execute();
  } catch (error) {
    if (over.isTooBig) return { ok: false, reason: "too-big" };
    if (isStopped(signal)) return { ok: false, reason: "cancelled" };
    throw error;
  }
  if (written.size() > options.maxBytes) return { ok: false, reason: "too-big" };
  return { ok: true, blob: written.blob(isVideo ? "video/mp4" : "audio/mp4") };
}
