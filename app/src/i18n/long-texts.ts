// The long app.config texts of each language (description, Home's sentence about the app, Help's steps and features,
// the FAQ: app.config `LONG_TEXT_FIELDS`) are not in Home's first load, English's neither (DECISIONS 2026-12-14): each
// language's page has them in its HTML from the build, so the app needs them only for Help and About and to translate the
// page's static texts into another language. Each language's are a chunk (generated/long-texts-<lang>.ts), loaded once.
import type { LongText } from "../config.ts";
import { longTextLoaders } from "../generated/locales.ts";
import type { Lang } from "./index.ts";
import { loadLongTexts, type ChunkLoad, type LongTextLoader } from "./pack.ts";

/** Each language on show: the import of its long texts. */
const loaders: Readonly<Partial<Record<Lang, LongTextLoader>>> = longTextLoaders;
/** The long texts of every language whose chunk is in. */
const loaded = new Map<Lang, LongText>();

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
 * @returns the texts, `reloading` while the page reloads for a stale chunk, or why they failed (never throws)
 */
export async function bringLongTexts(lang: Lang): Promise<ChunkLoad<LongText>> {
  const ready = loaded.get(lang);
  if (ready !== undefined) return { status: "loaded", value: ready };
  const loader = loaders[lang];
  // because generate.ts writes a loader for every language on show: none means a stale generated folder
  if (loader === undefined) return { status: "failed", code: "LANGUAGE_CHUNK_EMPTY", message: "No long texts for the language." };
  const load = await loadLongTexts(loader);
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
 * Returns a loader of a sheet's code (Help, About) that also brings the long texts of the language on show, so the sheet
 * opens with them in one step. It rejects when either fails, as the sheet's own chunk did alone (main.ts says so in a
 * note), and resolves with nothing while the page reloads for a stale chunk.
 * @param load - the sheet's own import, kept apart so the build wraps it (`vite:preloadError`)
 * @param language - the language on show when the sheet is asked for
 */
export function withLongTexts<M>(load: () => Promise<M | undefined>, language: () => Lang): () => Promise<WithLongTexts<M> | undefined> {
  return async () => {
    const [module, texts] = await Promise.all([load(), bringLongTexts(language())]);
    if (texts.status === "failed") throw new Error(`${texts.code}: ${texts.message}`);
    if (module === undefined || texts.status === "reloading") return undefined;
    return { module, texts: texts.value };
  };
}
