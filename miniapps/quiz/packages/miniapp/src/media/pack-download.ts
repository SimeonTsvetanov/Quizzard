// Downloads Quizmage's own music (DECISIONS 2026-12-02; lazy, with the pack button): the manifest, then only the
// songs a quiz needs, from the site's own `music/v1/` (same origin: no new address in the CSP, no third party).
// Every song is checked against the manifest's size and SHA-256; any failure stops the whole download, so the
// caller adds nothing unless every song arrived whole.
import { PACK_PATH, type PackManifest, type PackTrack, parsePackManifest } from "@simeonts/quizzard-quiz-core/pack";

/** Why the music could not be downloaded: no connection, an answer that is not the pack, a damaged song, or stopped. */
export type PackErrorCode = "PACK_OFFLINE" | "PACK_FAILED" | "PACK_DAMAGED" | "PACK_CANCELLED";

/** A failed download, with a stable code. */
export class PackError extends Error {
  /**
   * @param code - why it failed
   * @param message - what failed, for the console of a developer (the person is shown the code's text)
   */
  constructor(readonly code: PackErrorCode, message: string) {
    super(message);
    this.name = "PackError";
  }
}

/** How a file is fetched: the browser's `fetch`, or a test's own. */
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/**
 * The pack's folder on this site: `music/v1/` under the site's base path — never under the page's own address,
 * which a `<base>` or a deeper route could move.
 * @param basePath - the site's base path (`import.meta.env.BASE_URL`, from `app.config.basePath`)
 * @param origin - the site's origin (`location.origin`)
 */
export function packBase(basePath: string, origin: string): URL {
  return new URL(PACK_PATH, new URL(basePath, origin));
}

/** One file of the pack; a refused connection is "offline", a refused answer "failed". */
async function get(fetcher: Fetcher, url: URL, signal: AbortSignal): Promise<Response> {
  let response: Response;
  try {
    response = await fetcher(url.href, { credentials: "same-origin", signal });
  } catch (error) {
    if (signal.aborted) throw new PackError("PACK_CANCELLED", "cancelled");
    throw new PackError("PACK_OFFLINE", `${url.href}: ${String(error)}`);
  }
  if (!response.ok) throw new PackError("PACK_FAILED", `${url.href}: HTTP ${String(response.status)}`);
  return response;
}

/**
 * The pack's manifest, checked.
 * @param base - the pack's folder ({@link packBase})
 * @param fetcher - how to fetch
 * @param signal - stops the download
 */
export async function loadManifest(base: URL, fetcher: Fetcher, signal: AbortSignal): Promise<PackManifest> {
  const response = await get(fetcher, new URL("manifest.json", base), signal);
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new PackError("PACK_FAILED", "manifest.json is not JSON");
  }
  const parsed = parsePackManifest(json);
  if (!parsed.ok) throw new PackError("PACK_FAILED", `manifest.json: ${parsed.message}`);
  return parsed.manifest;
}

/** The SHA-256 of some bytes, as lowercase hex. */
async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Downloads songs of the pack, one after the other, each checked against the manifest.
 * @param base - the pack's folder
 * @param tracks - the songs to fetch
 * @param fetcher - how to fetch
 * @param onProgress - called before each song with how many are done and how many there are
 * @param signal - stops the download
 * @returns every song by its id; throws a {@link PackError} when one cannot be had whole
 */
export async function downloadSongs(base: URL, tracks: readonly PackTrack[], fetcher: Fetcher, onProgress: (done: number, total: number) => void, signal: AbortSignal): Promise<ReadonlyMap<string, Blob>> {
  const songs = new Map<string, Blob>();
  for (const [index, track] of tracks.entries()) {
    onProgress(index, tracks.length);
    const response = await get(fetcher, new URL(`${track.id}.m4a`, base), signal);
    let bytes: ArrayBuffer;
    try {
      bytes = await response.arrayBuffer();
    } catch (error) {
      if (signal.aborted) throw new PackError("PACK_CANCELLED", "cancelled");
      throw new PackError("PACK_OFFLINE", `${track.id}: ${String(error)}`);
    }
    if (bytes.byteLength !== track.bytes || (await sha256(bytes)) !== track.sha256) throw new PackError("PACK_DAMAGED", `${track.id}: not the file of the manifest`);
    songs.set(track.id, new Blob([bytes], { type: "audio/mp4" }));
  }
  if (signal.aborted) throw new PackError("PACK_CANCELLED", "cancelled");
  return songs;
}
