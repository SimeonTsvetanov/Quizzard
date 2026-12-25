// The bytes of a free clip (agents media SPEC §6; lazy, with free.ts): fetched from Wikimedia's file host in the turn
// every request to Wikimedia waits for (net.ts), never past the size its type may have, never without room for it on the
// device, and never for longer than a clip is worth waiting for.
import { SourceUnreachable, fetched } from "../screens/ai/pictures/net.ts";
import { hasRoomFor } from "../storage/space.ts";
import { type ClipType, type FreeCopy, SOURCE_MAX_BYTES } from "./free-copy.ts";

/**
 * How long one clip may take to come, in ms; then Wikimedia counts as busy. A film is up to twice as big as a sound, and a
 * connection that brings it at 2 Mbit/s is a usual one on a phone: 60 MB take four minutes there.
 */
export const DOWNLOAD_MAX_MS: Readonly<Record<ClipType, number>> = { audio: 120_000, video: 300_000 };
/** Kept free on the device beside a clip that comes in by itself, in bytes: nobody chose to fill the device with it. */
export const CLIP_HEADROOM_BYTES = 200 * 1024 * 1024;

/** What a copy is once it is fetched: how the cutter reads it, and the ending of its name. */
const FETCHED_AS: Readonly<Record<ClipType, { readonly mime: string; readonly ending: string }>> = {
  audio: { mime: "audio/mpeg", ending: "mp3" },
  video: { mime: "video/webm", ending: "webm" },
};

/** The statuses that say a file is not there, and will not be. */
const GONE_STATUSES: readonly number[] = [404, 410];

/** A copy to fetch. */
export interface Download {
  readonly copy: FreeCopy;
  readonly type: ClipType;
  /** The name the file has on Commons. */
  readonly name: string;
  readonly signal: AbortSignal;
  /** Told how many bytes came, piece by piece: also those of a download that ends with nothing. */
  readonly onBytes: ((bytes: number) => void) | undefined;
}

/** Why there are no bytes: about the clip, or no room on this device. */
export type NotFetched = "too-big" | "not-found" | "space";

/** The bytes of an answer, read piece by piece so that one that is too big is left as soon as that shows; `null` then. */
async function readUpTo(response: Response, maxBytes: number, onBytes: Download["onBytes"]): Promise<Uint8Array<ArrayBuffer>[] | null> {
  const pieces: Uint8Array<ArrayBuffer>[] = [];
  if (!response.body) return pieces;
  const reader = response.body.getReader();
  const announced = Number(response.headers.get("content-length") ?? 0);
  let bytes = 0;
  while (announced <= maxBytes && bytes <= maxBytes) {
    const { done, value } = await reader.read();
    if (done) return pieces;
    pieces.push(value);
    bytes += value.byteLength;
    onBytes?.(value.byteLength);
  }
  await reader.cancel();
  return null;
}

/** Makes the file of an answer. */
async function read(response: Response, { type, name, onBytes }: Download): Promise<File | NotFetched> {
  if (GONE_STATUSES.includes(response.status)) return "not-found";
  if (!response.ok) {
    // Kept for the reports: a refusal (403), a moved file — nothing that says there is no such clip.
    console.error("Quizmage: a free clip was not handed out", response.status);
    throw new SourceUnreachable("busy");
  }
  const pieces = await readUpTo(response, SOURCE_MAX_BYTES[type], onBytes);
  const { mime, ending } = FETCHED_AS[type];
  return pieces === null ? "too-big" : new File(pieces, `${name.replace(/\.[a-z0-9]{1,5}$/i, "")}.${ending}`, { type: mime });
}

/**
 * Fetches a clip's copy under the clip's own name.
 * @param request - the copy and what it is of
 * @returns the file, or why there is none
 * @throws {@link SourceUnreachable} when Wikimedia cannot be reached, asks to wait, or takes too long; the signal's own
 * reason when that ended it
 */
export async function download(request: Download): Promise<File | NotFetched> {
  const { copy, type, signal } = request;
  // Asked before the bytes come, not after: a device without room downloads nothing.
  if (!(await hasRoomFor((copy.bytes ?? 0) + CLIP_HEADROOM_BYTES))) return "space";
  const clock = new AbortController();
  const timer = setTimeout(() => { clock.abort(); }, DOWNLOAD_MAX_MS[type]);
  try {
    // Its turn at Wikimedia lasts while the bytes come (net.ts).
    return await fetched(copy.url, AbortSignal.any([signal, clock.signal]), (response) => read(response, request));
  } catch (error) {
    if (signal.aborted || error instanceof SourceUnreachable) throw error;
    // Because it took too long, or the connection broke off half-way.
    throw new SourceUnreachable(clock.signal.aborted || navigator.onLine ? "busy" : "offline");
  } finally {
    clearTimeout(timer);
  }
}
