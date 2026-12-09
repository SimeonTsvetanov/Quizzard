// One language's chunk of the shell (languages PLAN G-07): its dictionary and its app.config texts, written by
// scripts/shell-config.ts as app/src/generated/language-<lang>.ts and imported only while that language is on show.
// Loading it is a boundary: the import may fail (first visit, flaky network) or resolve with nothing (a stale chunk
// after a deploy, which app/src/pwa.ts answers with one reload), so its result is checked here once.
import type { AppText } from "../config.ts";
import type { Messages } from "./index.ts";

/** A language's words: the shell dictionary and the app.config texts. */
export interface LanguagePack {
  readonly messages: Messages;
  readonly texts: AppText;
}

/** Imports a language's chunk (app/src/generated/locales.ts `languagePacks`). */
export type PackLoader = () => Promise<{ readonly pack: LanguagePack }>;

/** Why a language's chunk gave no words: the import failed, or the chunk lacks its pack. */
export type PackErrorCode = "LANGUAGE_CHUNK_FAILED" | "LANGUAGE_CHUNK_EMPTY";

/** What loading a language's chunk ended in. */
export type PackLoad =
  | { readonly status: "loaded"; readonly pack: LanguagePack }
  /** The chunk failed and app/src/pwa.ts is reloading the page for it (Vite then resolves the import with `undefined`). */
  | { readonly status: "reloading" }
  | { readonly status: "failed"; readonly code: PackErrorCode; readonly message: string };

/**
 * Loads one language's chunk and checks what it gave.
 * @param loader - the language's import
 * @returns the pack, `reloading` while the page reloads for a stale chunk, or why it failed (never throws)
 */
export async function loadPack(loader: PackLoader): Promise<PackLoad> {
  let loaded: unknown;
  try {
    loaded = await loader();
  } catch (error: unknown) {
    return { status: "failed", code: "LANGUAGE_CHUNK_FAILED", message: error instanceof Error ? error.message : String(error) };
  }
  if (loaded === undefined) return { status: "reloading" };
  const pack: unknown = typeof loaded === "object" && loaded !== null ? Reflect.get(loaded, "pack") : undefined;
  if (!isPack(pack)) return { status: "failed", code: "LANGUAGE_CHUNK_EMPTY", message: "The language's chunk has no words." };
  return { status: "loaded", pack };
}

/** A pack as generate.ts writes it: a dictionary object and the app texts with their tagline. */
function isPack(value: unknown): value is LanguagePack {
  if (typeof value !== "object" || value === null) return false;
  const messages: unknown = Reflect.get(value, "messages");
  const texts: unknown = Reflect.get(value, "texts");
  return typeof messages === "object" && messages !== null && typeof texts === "object" && texts !== null && typeof Reflect.get(texts, "tagline") === "string";
}
