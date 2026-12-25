import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { BrowserContext, Page } from "@playwright/test";

// Wikimedia Commons as the specs of the free clips meet it: the answers of its API are made after the shapes in
// docs/agents/STACK.md ("Media"), and every sound is the ten seconds of fixtures/quiz-media, the film its film.webm. Nothing goes to the network.

const OPEN = { "access-control-allow-origin": "*" };
const FILES = "https://upload.wikimedia.org/wikipedia/commons";
/** Ten seconds of MP3. */
export const TEN_SECONDS = readFileSync(fileURLToPath(new URL("../fixtures/quiz-media/ten-seconds.mp3", import.meta.url)));

/** What Commons says of a sound that has an MP3 copy. */
function soundOf(title: string): object {
  const name = encodeURIComponent(title.replace(/^File:/, "").replaceAll(" ", "_"));
  return {
    size: 412_345, width: 0, height: 0, duration: 10.03, url: `${FILES}/a/ab/${name}`, mime: "application/ogg", mediatype: "AUDIO",
    extmetadata: { Artist: { value: '<a href="https://x">Jane <b>Doe</b></a>' }, LicenseShortName: { value: "CC BY-SA 4.0" } },
    derivatives: [{ src: `${FILES}/transcoded/a/ab/${name}/${name}.mp3`, type: "audio/mpeg", transcodekey: "mp3", width: 0, height: 0 }],
  };
}

/** How the fake stands. */
export interface FakeCommons {
  /** The titles that were asked about, in order. */
  readonly asked: string[];
  /** Lets the answers through; until then a held Commons answers nothing. */
  readonly release: () => void;
}

/**
 * Answers for Commons and its file host: the named sounds are there, every other title is missing.
 * @param target - a page, or a context with all its pages
 * @param titles - "File:…"
 * @param options - `isHeld`: nothing is answered before `release`
 */
export async function fakeSounds(target: Page | BrowserContext, titles: readonly string[], { isHeld = false }: { readonly isHeld?: boolean } = {}): Promise<FakeCommons> {
  const asked: string[] = [];
  let release = (): void => undefined;
  const held = isHeld ? new Promise<void>((resolve) => { release = resolve; }) : Promise.resolve();
  await target.route("https://commons.wikimedia.org/**", async (route) => {
    const title = new URL(route.request().url()).searchParams.get("titles") ?? "";
    asked.push(title);
    await held;
    const page = titles.includes(title) ? { pageid: 1, ns: 6, title, videoinfo: [soundOf(title)] } : { ns: 6, title, missing: true };
    await route.fulfill({ headers: OPEN, json: { batchcomplete: true, query: { pages: [page] } } });
  });
  await target.route("https://upload.wikimedia.org/**", (route) => route.fulfill({ headers: OPEN, contentType: "audio/mpeg", body: TEN_SECONDS }));
  return { asked, release: () => { release(); } };
}

/** The one film of {@link fakeFilm}: three seconds of a test picture, made once with ffmpeg (VP9 and Opus, 854 × 480). */
const FILM = readFileSync(fileURLToPath(new URL("../fixtures/quiz-media/film.webm", import.meta.url)));
/** What Commons makes of a film: streams and a QuickTime film among the WebMs. */
const FILM_COPIES = [
  ["3x1080p.vp9.m3u8", "application/vnd.apple.mpegurl"], ["3x1080p.vp9.mpd", "application/dash+xml"], ["360p.mpeg4.mov", "video/quicktime"],
  ["1080p.vp9.webm", "video/webm"], ["240p.vp9.webm", "video/webm"], ["480p.vp9.webm", "video/webm"],
] as const;

/**
 * Answers for Commons and its file host: one film is there, and every copy of it is the same three seconds.
 * @param page - the page
 * @param title - "File:….webm"
 * @returns every address that was asked for, in order
 */
export async function fakeFilm(page: Page, title: string): Promise<readonly string[]> {
  const asked: string[] = [];
  const name = encodeURIComponent(title.replace(/^File:/, "").replaceAll(" ", "_"));
  const info = {
    size: 90_000_000, width: 1920, height: 1080, duration: 3.01, url: `${FILES}/c/ce/${name}`, mime: "video/webm", mediatype: "VIDEO",
    extmetadata: { Artist: { value: '<a href="https://x">Jane <b>Doe</b></a>' }, LicenseShortName: { value: "CC BY-SA 4.0" }, LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0/" } },
    derivatives: FILM_COPIES.map(([transcodekey, type]) => ({ src: `${FILES}/transcoded/c/ce/${name}/${name}.${transcodekey}`, type, transcodekey, width: 0, height: 0, bandwidth: 1_000_000 })),
  };
  await page.route("https://commons.wikimedia.org/**", (route) => {
    asked.push(route.request().url());
    return route.fulfill({ headers: OPEN, json: { batchcomplete: true, query: { pages: [{ pageid: 1, ns: 6, title, videoinfo: [info] }] } } });
  });
  await page.route("https://upload.wikimedia.org/**", (route) => {
    asked.push(route.request().url());
    return route.fulfill({ headers: OPEN, contentType: "video/webm", body: FILM });
  });
  return asked;
}
