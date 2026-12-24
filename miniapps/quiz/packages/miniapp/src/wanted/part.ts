// Cuts the part of a clip that is asked for, without a window (agents media SPEC §6): by copying the packets of an MP3 or
// M4A — no encoder, no loss — else by encoding it as the cut window does with its defaults, else the file stays whole.
// It knows nothing of the quiz: filling a slot (fill.ts) stores what it makes, and so can a free clip or an assistant's cut.
import { MEDIA_RULES, type MediaSource, mimeOf } from "@simeonts/quizzard-quiz-core";
import { isCutRange } from "@simeonts/quizzard-quiz-core/wanted";
import { CUT_SOURCE_MAX_BYTES, canCut, isClipOf, mustCut } from "../media/cut/can-cut.ts";
import type * as Convert from "../media/cut/convert.ts";
import { type KeptPart, cutMade } from "../media/cut/made.ts";

/** A clip and the part of it to keep; the whole of it when neither side is given. */
export interface PartRequest extends KeptPart {
  readonly file: File;
  readonly type: "audio" | "video";
  readonly signal: AbortSignal;
  /** How far an encoding is, from 0 to 1; copying is over before there is anything to tell. */
  readonly onProgress?: (fraction: number) => void;
}

/** What the person is told of a part that is not what was asked: the file ends earlier, or could not be cut and is whole. */
export type PartNote = "shorter" | "whole";

/**
 * Why there is no part: the file ends before it starts (`seconds` = its length), it is over the limit even when cut, the
 * cut broke on a file this browser cannot read (`failed`: it is about the file), the cutter could not be loaded or broke
 * on a file it can read (`broken`: memory, an encoder that died, no connection for the cutter's own code — it may work
 * the next time), or it was stopped.
 */
export type PartFailure = "too-short" | "too-big" | "failed" | "broken" | "stopped";

/** The clip to take in — `source` only when it was cut — or why there is none. */
export type PartResult =
  | { readonly ok: true; readonly file: File; readonly source?: MediaSource; readonly note: PartNote | null }
  | { readonly ok: false; readonly reason: PartFailure; readonly seconds?: number };

/** The cut window's own first choices (media/cut/dialog.ts). */
const PICTURE_HEIGHT = 720;
const LEVEL = "medium";

/** An end this far past the file's is rounding, not a shorter file, in seconds. */
const WORTH_SAYING = 0.5;

/** A part inside a file whose length is known. */
interface Span {
  readonly seconds: number;
  readonly from: number;
  readonly to: number;
}

/** Copies the part when the file is a sound that allows it and the piece fits a quiz. */
async function copied({ file, type, signal }: PartRequest, span: Span, { copyPart }: typeof Convert): Promise<PartResult | null> {
  if (type !== "audio") return null;
  const blob = await copyPart(file, { start: span.from, end: span.to }, signal);
  return blob === null || blob.size > MEDIA_RULES.audio.maxBytes ? null : { ok: true, note: null, ...cutMade(blob, { name: file.name, ...span }) };
}

/** Encodes the part, where this browser can write what a quiz carries and read the file; `null` where it cannot. */
async function encoded({ file, type, signal, onProgress }: PartRequest, span: Span, { canRead, canWriteMp4, cutClip }: typeof Convert): Promise<PartResult | null> {
  const isVideo = type === "video";
  if (!canCut(type) || !(await canWriteMp4(isVideo)) || !(await canRead(file, isVideo))) return null;
  const made = await cutClip({
    file, isVideo, start: span.from, end: span.to, maxHeight: isVideo ? PICTURE_HEIGHT : null, level: LEVEL,
    maxBytes: MEDIA_RULES[type].maxBytes, onProgress: onProgress ?? (() => undefined), signal,
  });
  if (made.ok) return { ok: true, note: null, ...cutMade(made.blob, { name: file.name, ...span }) };
  if (made.reason === "unsupported") return null;
  return { ok: false, reason: made.reason === "cancelled" ? "stopped" : "too-big" };
}

/** Whether the quiz takes the file as it is. */
function fitsAsItIs({ file, type }: PartRequest): boolean {
  return MEDIA_RULES[type].mimes.includes(mimeOf(file.type, file.name)) && file.size <= MEDIA_RULES[type].maxBytes;
}

/** Cuts a file that is a clip of the wanted type and has to be cut, for its part or for its format. */
async function cut(request: PartRequest, isPart: boolean, convert: typeof Convert): Promise<PartResult> {
  const { file, from = 0, to } = request;
  const seconds = await convert.clipSeconds(file);
  // Not to be read at all: the usual check says what is wrong with it.
  if (seconds <= 0) return { ok: true, file, note: isPart ? "whole" : null };
  const span: Span = { seconds, from, to: Math.min(to ?? seconds, seconds) };
  if (isPart && !isCutRange(span.from, span.to)) return { ok: false, reason: "too-short", seconds };
  const isShorter = to !== undefined && to - seconds > WORTH_SAYING;
  const note = isShorter ? "shorter" : null;
  // The part is all there is of the file.
  if (span.from === 0 && span.to === seconds && fitsAsItIs(request)) return { ok: true, file, note };
  const made = (isPart ? await copied(request, span, convert) : null) ?? (request.signal.aborted ? null : await encoded(request, span, convert));
  if (request.signal.aborted) return { ok: false, reason: "stopped" };
  if (made === null) return { ok: true, file, note: isPart ? "whole" : null };
  return made.ok ? { ...made, note } : made;
}

/**
 * Makes the clip a quiz takes out of a file: the part asked for, and in a format and size a quiz carries where this browser
 * can write one. A file it cannot cut comes back as it is — whether a quiz takes it whole is the usual check's to say
 * (media/import.ts), as it is for a file of another type. It never throws.
 * @param request - the file, its wanted type and the part to keep
 */
export async function cutPart(request: PartRequest): Promise<PartResult> {
  const { file, type, from = 0, to, signal } = request;
  const isPart = from > 0 || to !== undefined;
  const isReadable = isClipOf(type, file) && file.size <= CUT_SOURCE_MAX_BYTES;
  if (!isReadable || (!isPart && !mustCut(type, file, mimeOf(file.type, file.name)))) return { ok: true, file, note: null };
  let convert: typeof Convert;
  try {
    // Loaded apart from the cut: a cutter that does not come (no connection, an update in between) says nothing of the file.
    convert = await import("../media/cut/convert.ts");
  } catch (error) {
    if (signal.aborted) return { ok: false, reason: "stopped" };
    console.error("Quizmage: the cutter could not be loaded", error);
    return { ok: false, reason: "broken" };
  }
  try {
    return await cut(request, isPart, convert);
  } catch (error) {
    if (signal.aborted) return { ok: false, reason: "stopped" };
    // Kept for the reports from phones: the message alone does not say what the browser refused.
    console.error("Quizmage: the clip could not be cut", error);
    // About the file only when this browser cannot read it; a file it reads broke something else, and may work later.
    const isReadable = await convert.canRead(file, type === "video").catch(() => true);
    return { ok: false, reason: isReadable ? "broken" : "failed" };
  }
}
