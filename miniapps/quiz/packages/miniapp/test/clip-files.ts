// The clips of tests/e2e/fixtures/quiz-media as picked files, for the unit tests of the cut without a window: jsdom and
// Node read them with Mediabunny, but have no media elements, so `tried` stands for the browser's own try of a clip.
import clipMp4 from "../../../../../tests/e2e/fixtures/quiz-media/clip.mp4?inline";
import clipWebm from "../../../../../tests/e2e/fixtures/quiz-media/clip.webm?inline";
import filmWebm from "../../../../../tests/e2e/fixtures/quiz-media/film.webm?inline";
import tenM4a from "../../../../../tests/e2e/fixtures/quiz-media/ten-seconds.m4a?inline";
import tenMp3 from "../../../../../tests/e2e/fixtures/quiz-media/ten-seconds.mp3?inline";
import { clipSeconds } from "../src/media/cut/convert.ts";
import type { Prepared } from "../src/media/picture.ts";

const CLIPS = { "clip.mp4": clipMp4, "clip.webm": clipWebm, "film.webm": filmWebm, "ten-seconds.m4a": tenM4a, "ten-seconds.mp3": tenMp3 } as const;

/** A fixture as the picker would hand it over. */
export function clipFile(name: keyof typeof CLIPS, type: string): File {
  const base64 = CLIPS[name].split(",")[1] ?? "";
  return new File([Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))], name, { type });
}

/** What media/clip.ts finds out in a browser: here the length its packets add up to; `null` for a file without any. */
export async function tried(file: Blob, mime: string): Promise<Prepared | null> {
  const seconds = await clipSeconds(file);
  return seconds > 0 ? { blob: new Blob([file], { type: mime }), seconds } : null;
}
