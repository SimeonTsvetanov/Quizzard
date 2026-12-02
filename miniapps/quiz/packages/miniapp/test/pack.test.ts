// Quizzard's own music (DECISIONS 2026-12-02), the parts that need no browser: where the pack is, the manifest
// and the songs downloaded and checked — offline, a refused answer, a damaged song and Cancel each stop the whole
// download — and how much of a song a question keeps.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { PackTrack } from "@simeonts/quizzard-quiz-core/pack";
import { keptSeconds } from "../src/media/pack.ts";
import { type Fetcher, PackError, downloadSongs, loadManifest, packBase } from "../src/media/pack-download.ts";

const base = packBase("/Quizzard/", "https://example.org");
const song = new Uint8Array([1, 2, 3, 4, 5]);
/** The SHA-256 of {@link song}. */
const SONG_SHA256 = "74f81fe167d99b4cb41d6d0ccda82278caee9f3e2f25d5e5a3936ff3dcec60d0";
const track = (id: string): PackTrack => ({
  id, title: "Song", artist: "Someone", source: "Free Music Archive", sourcePage: "https://freemusicarchive.org/music/someone/song/",
  licence: "CC0-1.0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/", licenceEvidence: "Song by Someone is licensed under a CC0 1.0 Universal License.",
  seconds: 90, bytes: song.length, sha256: SONG_SHA256, mood: "lofi-calm", bpm: 80,
});
const manifest = { version: 1, format: {}, totalBytes: song.length * 2, tracks: [track("fma-1"), track("fma-2")] };

/** A fetcher that answers from a table of addresses and records what was asked. */
function server(files: Readonly<Record<string, BodyInit | Error>>): { readonly fetcher: Fetcher; readonly asked: string[] } {
  const asked: string[] = [];
  const fetcher: Fetcher = (url) => {
    asked.push(url);
    const body = files[url];
    if (body instanceof Error) return Promise.reject(body);
    return Promise.resolve(body === undefined ? new Response("", { status: 404 }) : new Response(body));
  };
  return { fetcher, asked };
}

/** The code of a rejected download. */
async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "none";
  } catch (error) {
    return error instanceof PackError ? error.code : "other";
  }
}

describe("downloading Quizzard's music", () => {
  const signal = new AbortController().signal;
  const url = (name: string): string => new URL(name, base).href;

  it("finds the pack under the site's base path (app.config.basePath), whatever the page's own address", () => {
    expect(base.href).toBe("https://example.org/Quizzard/music/v1/");
  });

  it("reads the manifest and refuses one that is not the pack's", async () => {
    expect((await loadManifest(base, server({ [url("manifest.json")]: JSON.stringify(manifest) }).fetcher, signal)).tracks).toHaveLength(2);
    expect(await codeOf(loadManifest(base, server({ [url("manifest.json")]: "{" }).fetcher, signal))).toBe("PACK_FAILED");
    expect(await codeOf(loadManifest(base, server({ [url("manifest.json")]: JSON.stringify({ ...manifest, totalBytes: 1 }) }).fetcher, signal))).toBe("PACK_FAILED");
    expect(await codeOf(loadManifest(base, server({}).fetcher, signal))).toBe("PACK_FAILED");
    expect(await codeOf(loadManifest(base, server({ [url("manifest.json")]: new TypeError("Failed to fetch") }).fetcher, signal))).toBe("PACK_OFFLINE");
  });

  it("downloads only the songs asked for, says how far it is, and checks each one", async () => {
    const { fetcher, asked } = server({ [url("fma-1.m4a")]: song, [url("fma-2.m4a")]: song });
    const steps: string[] = [];
    const songs = await downloadSongs(base, [track("fma-2")], fetcher, (done, total) => steps.push(`${String(done)}/${String(total)}`), signal);
    expect([...songs.keys()]).toEqual(["fma-2"]);
    expect(asked).toEqual([url("fma-2.m4a")]);
    expect(steps).toEqual(["0/1"]);
  });

  it("stops the whole download on a damaged song, a missing one, no connection or Cancel", async () => {
    const both = [track("fma-1"), track("fma-2")];
    expect(await codeOf(downloadSongs(base, both, server({ [url("fma-1.m4a")]: song, [url("fma-2.m4a")]: new Uint8Array([1, 2, 3, 4, 6]) }).fetcher, () => undefined, signal))).toBe("PACK_DAMAGED");
    expect(await codeOf(downloadSongs(base, both, server({ [url("fma-1.m4a")]: song, [url("fma-2.m4a")]: new Uint8Array([1]) }).fetcher, () => undefined, signal))).toBe("PACK_DAMAGED");
    expect(await codeOf(downloadSongs(base, both, server({ [url("fma-1.m4a")]: song }).fetcher, () => undefined, signal))).toBe("PACK_FAILED");
    expect(await codeOf(downloadSongs(base, both, server({ [url("fma-1.m4a")]: new TypeError("Failed to fetch") }).fetcher, () => undefined, signal))).toBe("PACK_OFFLINE");
    const stop = new AbortController();
    const cancelling: Fetcher = (address) => {
      stop.abort();
      return Promise.reject(new DOMException(`${address} aborted`, "AbortError"));
    };
    expect(await codeOf(downloadSongs(base, both, cancelling, () => undefined, stop.signal))).toBe("PACK_CANCELLED");
  });
});

describe("how much of a pack song a question keeps", () => {
  it("cuts to the question's time (at least 30 s) only when the song is clearly longer", () => {
    expect(keptSeconds(90, 30)).toBe(30);
    expect(keptSeconds(90, 10)).toBe(30);
    expect(keptSeconds(90, 60)).toBe(60);
    expect(keptSeconds(90, 80)).toBeNull();
    expect(keptSeconds(44, 30)).toBe(30);
    expect(keptSeconds(40, 30)).toBeNull();
  });

  it("never keeps less than 30 s nor more than the song", () => {
    fc.assert(fc.property(fc.double({ min: 1, max: 90, noNaN: true }), fc.integer({ min: 0, max: 600 }), (songSeconds, questionSeconds) => {
      const kept = keptSeconds(songSeconds, questionSeconds);
      if (kept !== null) expect(kept >= 30 && kept < songSeconds && kept >= questionSeconds).toBe(true);
    }));
  });
});
