// The long app.config texts of each language (description, Home's sentence about the app, Help's steps and features,
// the FAQ: app.config `LONG_TEXT_FIELDS`) are not in Home's first load, English's neither (DECISIONS 2026-12-14): each
// language's page has them in its HTML from the build, so the app needs them only for Help and About and to translate the
// page's static texts into another language. Each language's are a chunk (generated/long-texts-<lang>.ts), loaded once.
import type { LongText } from "../config.ts";
import { longTextLoaders } from "../generated/locales.ts";
import { importOptionalChunk } from "../optional-chunk.ts";
import type { Lang } from "./index.ts";
import { loadLongTexts, type ChunkLoad, type LongTextLoader } from "./pack.ts";

/** Each language on show: the import of its long texts. */
const loaders: Readonly<Partial<Record<Lang, LongTextLoader>>> = longTextLoaders;
/** The long texts of every language whose chunk is in. */
const loaded = new Map<Lang, LongText>();
/** The start of a long texts chunk's file name (`long-texts-<lang>-<hash>.js`), as optional-chunk.ts knows it. */
const CHUNK_NAME = "long-texts";

/**
 * What a failed long texts chunk does: `heals` like every lazy part (pwa.ts reloads once, so a chunk a deploy replaced
 * comes back — Help and About, whose own chunk does the same), or `optional` (no reload: the caller keeps the page as it
 * is and says so — a switch of language, which offline on a first visit would else end on the browser's error page).
 */
export type LongTextsPath = "heals" | "optional";

/**
 * Returns a language's long texts when their chunk is in, without loading it.
 * @param lang - the language
 */
export function longTextsIfLoaded(lang: Lang): LongText | undefined {
  return loaded.get(lang);
}

/**
 * Brings a language's long texts in: at once when their chunk is in, else from it. A failure is logged for the report
 * dialog's details.
 * @param lang - the language
 * @param path - what a failed chunk does ({@link LongTextsPath})
 * @returns the texts, `reloading` while the page reloads for a stale chunk, or why they failed (never throws)
 */
export async function bringLongTexts(lang: Lang, path: LongTextsPath): Promise<ChunkLoad<LongText>> {
  const ready = loaded.get(lang);
  if (ready !== undefined) return { status: "loaded", value: ready };
  const loader = loaders[lang];
  // because generate.ts writes a loader for every language on show: none means a stale generated folder
  if (loader === undefined) return { status: "failed", code: "LANGUAGE_CHUNK_EMPTY", message: "No long texts for the language." };
  const load = await loadLongTexts(path === "optional" ? () => importOptionalChunk(CHUNK_NAME, loader) : loader);
  if (load.status === "failed") console.error(`${load.code}: ${lang} long texts — ${load.message}`);
  if (load.status === "loaded") loaded.set(lang, load.value);
  return load;
}

/** A sheet's code together with the long texts it shows ({@link withLongTexts}). */
export interface WithLongTexts<M> {
  readonly module: M;
  readonly texts: LongText;
}

/**
 * Brings the long texts of the language on show, and again for the new one while the language changed meanwhile: the
 * sheet builds its other words with `t()` when it opens, so both must be of one language.
 */
async function longTextsOnShow(language: () => Lang): Promise<ChunkLoad<LongText>> {
  for (;;) {
    const lang = language();
    const texts = await bringLongTexts(lang, "heals");
    if (texts.status !== "loaded" || language() === lang) return texts;
  }
}

/**
 * Returns a loader of a sheet's code (Help, About) that also brings the long texts of the language on show when it opens
 * (also after a switch while it loaded), so the sheet opens with them in one step and in one language. It rejects when
 * either fails, as the sheet's own chunk did alone (main.ts says so in a note), and resolves with nothing while the page
 * reloads for a stale chunk of either — no note then, even when the other part failed.
 * @param load - the sheet's own import, kept apart so the build wraps it (`vite:preloadError`)
 * @param language - the language on show
 */
export function withLongTexts<M>(load: () => Promise<M | undefined>, language: () => Lang): () => Promise<WithLongTexts<M> | undefined> {
  return async () => {
    const [sheet, long] = await Promise.allSettled([load(), longTextsOnShow(language)]);
    const isSheetReloading = sheet.status === "fulfilled" && sheet.value === undefined;
    if (isSheetReloading || (long.status === "fulfilled" && long.value.status === "reloading")) return undefined;
    if (sheet.status === "rejected") throw sheet.reason;
    if (long.status === "rejected") throw long.reason; // because a loader that never throws may still break: no silent sheet
    // The language may have changed after the long texts, while the sheet's code was still on its way.
    const texts = long.value.status === "loaded" ? await longTextsOnShow(language) : long.value;
    if (texts.status === "failed") throw new Error(`${texts.code}: ${texts.message}`);
    if (texts.status === "reloading" || sheet.value === undefined) return undefined;
    return { module: sheet.value, texts: texts.value };
  };
}
