// The shell's language chunks (languages PLAN G-07, DECISIONS 2026-12-14): one language's dictionary with its first-load
// app.config texts (app/src/generated/language-<lang>.ts, imported only while that language is on show), and one
// language's long app.config texts (generated/long-texts-<lang>.ts, imported only when something shows them); both are
// written by scripts/shell-config.ts. Loading one is a boundary: the import may fail (first visit, flaky network) or
// resolve with nothing (a stale chunk after a deploy, which app/src/pwa.ts answers with one reload), so its result is
// checked here once.
import type { FirstLoadText, LongText } from "../config.ts";
import type { Messages } from "./index.ts";

/** A language's words: the shell dictionary and the first-load app.config texts. */
export interface LanguagePack {
  readonly messages: Messages;
  readonly texts: FirstLoadText;
}

/** Imports a language's chunk (app/src/generated/locales.ts `languagePacks`). */
export type PackLoader = () => Promise<{ readonly pack: LanguagePack }>;

/** Imports a language's long texts (app/src/generated/locales.ts `longTextLoaders`). */
export type LongTextLoader = () => Promise<{ readonly longTexts: LongText }>;

/** Why a language's chunk gave no words: the import failed, or the chunk lacks its words. */
export type PackErrorCode = "LANGUAGE_CHUNK_FAILED" | "LANGUAGE_CHUNK_EMPTY";

/** What loading one of a language's chunks ended in; `value` is its words. */
export type ChunkLoad<T> =
  | { readonly status: "loaded"; readonly value: T }
  /** The chunk failed and app/src/pwa.ts is reloading the page for it (Vite then resolves the import with `undefined`). */
  | { readonly status: "reloading" }
  | { readonly status: "failed"; readonly code: PackErrorCode; readonly message: string };

/** What loading a language's chunk ended in. */
export type PackLoad = ChunkLoad<LanguagePack>;

/**
 * Imports a chunk and takes its export `name`, if `isValid` accepts it.
 * @returns the export, `reloading` while the page reloads for a stale chunk, or why it failed (never throws)
 */
async function loadChunk<T>(loader: () => Promise<unknown>, name: string, isValid: (value: unknown) => value is T): Promise<ChunkLoad<T>> {
  let loaded: unknown;
  try {
    loaded = await loader();
  } catch (error: unknown) {
    return { status: "failed", code: "LANGUAGE_CHUNK_FAILED", message: error instanceof Error ? error.message : String(error) };
  }
  if (loaded === undefined) return { status: "reloading" };
  const value: unknown = typeof loaded === "object" && loaded !== null ? Reflect.get(loaded, name) : undefined;
  if (!isValid(value)) return { status: "failed", code: "LANGUAGE_CHUNK_EMPTY", message: "The language's chunk has no words." };
  return { status: "loaded", value };
}

/**
 * Loads one language's chunk and checks what it gave.
 * @param loader - the language's import
 * @returns the pack, `reloading` while the page reloads for a stale chunk, or why it failed (never throws)
 */
export function loadPack(loader: PackLoader): Promise<PackLoad> {
  return loadChunk(loader, "pack", isPack);
}

/**
 * Loads one language's long texts and checks what they gave.
 * @param loader - the import of the language's long texts
 * @returns the texts, `reloading` while the page reloads for a stale chunk, or why it failed (never throws)
 */
export function loadLongTexts(loader: LongTextLoader): Promise<ChunkLoad<LongText>> {
  return loadChunk(loader, "longTexts", isLongText);
}

const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

/** A pack as generate.ts writes it: a dictionary object and the first-load texts with their tagline. */
function isPack(value: unknown): value is LanguagePack {
  if (!isObject(value)) return false;
  const messages: unknown = Reflect.get(value, "messages");
  const texts: unknown = Reflect.get(value, "texts");
  return isObject(messages) && isObject(texts) && typeof Reflect.get(texts, "tagline") === "string";
}

/** Long texts as generate.ts writes them: a description, Help's steps and features, and the FAQ. */
function isLongText(value: unknown): value is LongText {
  if (!isObject(value)) return false;
  const help: unknown = Reflect.get(value, "help");
  return typeof Reflect.get(value, "description") === "string" && typeof Reflect.get(value, "about") === "string"
    && Array.isArray(Reflect.get(value, "faq")) && isObject(help) && Array.isArray(Reflect.get(help, "steps")) && Array.isArray(Reflect.get(help, "features"));
}
