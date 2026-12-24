// Wikimedia as the tests' pages meet it: a stand-in for `fetch` that answers by host, and the answers of its APIs. No
// live answer to `videoinfo` was seen from where this was built (docs/agents/STACK.md, "Media"): these are made after
// the shapes read there in Wikimedia's own code. Whoever sees a live one that differs corrects them here first.
import { vi } from "vitest";

/** What a host answers to a request; throwing is a fetch that fails. */
export type HostAnswer = (url: URL, init: RequestInit | undefined) => Response;

/** One request a test's page made. */
export interface Asked {
  readonly url: URL;
  readonly method: string;
}

/** A failed fetch as every browser tells it: with no word on why. */
export const failed = (): never => { throw new TypeError("Failed to fetch"); };

/**
 * Wikimedia's own "too many requests": no CORS header on it, so a page that wants to read the answer gets a failed fetch,
 * and only a request in the mode `no-cors` learns that somebody answered.
 */
export const refusedUnread: HostAnswer = (_url, init) => (init?.mode === "no-cors" ? new Response(null) : failed());

/** Puts the hosts in place of the network; any other host is a failed fetch. Returns every request, in order. */
export function wikimedia(hosts: Readonly<Record<string, HostAnswer>>): Asked[] {
  const asked: Asked[] = [];
  vi.stubGlobal("fetch", (address: string, init?: RequestInit) => {
    const url = new URL(address);
    asked.push({ url, method: init?.method ?? "GET" });
    if (init?.signal?.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
    return new Promise((resolve) => { resolve((hosts[url.hostname] ?? failed)(url, init)); });
  });
  return asked;
}

const FILES = "https://upload.wikimedia.org/wikipedia/commons";
/** The address the MP3 copies of the tests' sounds have. */
export const MP3_COPY = `${FILES}/transcoded/a/ab/Mila_Rodino.ogg/Mila_Rodino.ogg.mp3`;
/** The address of a sound that is an MP3 itself. */
export const MP3_ORIGINAL = `${FILES}/c/cd/Speech.mp3`;

const EXTMETADATA = { Artist: { value: '<a href="https://commons.wikimedia.org/wiki/User:Jane">Jane <b>Doe</b></a>', source: "commons-desc-page" }, LicenseShortName: { value: "CC BY-SA 4.0", source: "commons-desc-page", hidden: "" } };

/** The copies Commons made of a sound, streams among them; the MP3 stands neither first nor last. */
const COPIES = [
  { src: `${FILES}/transcoded/a/ab/Mila_Rodino.ogg/Mila_Rodino.ogg.m3u8`, type: "application/vnd.apple.mpegurl", transcodekey: "stereo.audio.mp3.m3u8", width: 0, height: 0 },
  { src: MP3_COPY, type: "audio/mpeg", transcodekey: "mp3", width: 0, height: 0 },
  { src: `${FILES}/transcoded/a/ab/Mila_Rodino.ogg/Mila_Rodino.ogg.mpd`, type: "application/dash+xml", transcodekey: "audio.mpd", width: 0, height: 0 },
];

/** The `videoinfo` of an Ogg sound of 10 s with its copies ready. */
export const OGG_SOUND = { size: 412_345, width: 0, height: 0, duration: 10.03, url: `${FILES}/a/ab/Mila_Rodino.ogg`, descriptionurl: "https://commons.wikimedia.org/wiki/File:Mila_Rodino.ogg", mime: "application/ogg", mediatype: "AUDIO", extmetadata: EXTMETADATA, derivatives: COPIES };
/** The same of a sound that is an MP3: no MP3 among its copies. */
export const MP3_SOUND = { ...OGG_SOUND, size: 160_000, url: MP3_ORIGINAL, mime: "audio/mpeg", derivatives: [{ src: `${FILES}/transcoded/c/cd/Speech.mp3/Speech.mp3.ogg`, type: 'audio/ogg; codecs="vorbis"', transcodekey: "ogg", width: 0, height: 0 }] };
/** A sound whose copies are not ready: the list is the original alone, without a key. */
export const NOT_READY = { ...OGG_SOUND, derivatives: [{ src: OGG_SOUND.url, type: 'audio/ogg; codecs="vorbis"', width: 0, height: 0 }] };
/** A picture, a film and notes for an instrument. */
export const NO_SOUNDS = {
  picture: { size: 90_000, width: 640, height: 360, url: `${FILES}/d/de/Paris.jpg`, mime: "image/jpeg", mediatype: "BITMAP", extmetadata: EXTMETADATA, derivatives: [] },
  film: { ...OGG_SOUND, width: 640, height: 360, mediatype: "VIDEO", derivatives: [{ src: `${FILES}/transcoded/e/ef/Film.ogv/Film.ogv.480p.vp9.webm`, type: 'video/webm; codecs="vp9, opus"', transcodekey: "480p.vp9.webm", width: 640, height: 480, bandwidth: 1_000_000 }] },
  midi: { ...OGG_SOUND, mime: "audio/midi" },
} as const;

/** Commons' answer to a question about files: those in `files` are there, the others are missing. */
export function commonsApi(files: Readonly<Record<string, object>>): HostAnswer {
  return (url) => {
    const titles = (url.searchParams.get("titles") ?? "").split("|");
    const prop = url.searchParams.get("prop") ?? "";
    const pages = titles.map((title, index) => (files[title] ? { pageid: index + 1, ns: 6, title, [prop]: [files[title]] } : { ns: 6, title, missing: true }));
    return Response.json({ batchcomplete: true, query: { pages } });
  };
}
