import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { BrowserContext, Page } from "@playwright/test";

// Wikimedia Commons as the specs of the free clips meet it: the answers of its API are made after the shapes in
// docs/agents/STACK.md ("Media"), and every sound is the ten seconds of fixtures/quiz-media. Nothing goes to the network.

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
