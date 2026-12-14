// Chunks the app works without (the menu swipe, ui/menu-swipe-loader.ts; a language's long texts on a switch, i18n/long-texts.ts).
// pwa.ts reloads the page once when a chunk fails to load (a stale deploy); for an optional chunk that would turn a lost
// connection on a first visit into a reload (offline: the browser's error page) for an extra the app does not need, so
// its failure is left to its caller.

/**
 * The start of the file name of each optional chunk being loaded now (Vite names a chunk `<module>-<hash>.js`), once per
 * load: two loads under one name (two languages' long texts) overlap, and the first to end must not end the second's.
 */
const loading: string[] = [];

/**
 * Returns whether a failed chunk load (the payload of `vite:preloadError`) is that of an optional chunk being loaded.
 * @remarks Chromium and Firefox name the failed file in the message; WebKit does not ("Importing a module script
 * failed."), so there any failure while an optional chunk loads counts as its own — at worst one stale chunk that
 * failed at that very moment shows its own error instead of a reload.
 * @param error - the failure Vite reports
 * @param names - the optional chunks being loaded (default: those of {@link loadOptionalChunk} and {@link importOptionalChunk})
 */
export function isOptionalChunkFailure(error: unknown, names: ReadonlySet<string> = new Set(loading)): boolean {
  if (names.size === 0) return false;
  const message = error instanceof Error ? error.message : String(error);
  const url = /https?:\/\/\S+/.exec(message)?.[0];
  if (url === undefined) return true;
  const file = url.split("/").at(-1) ?? "";
  return [...names].some((name) => file.startsWith(`${name}-`));
}

/**
 * Imports an optional chunk: its module, or the import's own failure — never a reload of the page.
 * @param name - the start of the chunk's file name: its module's name ("long-texts" for generated/long-texts-<lang>.ts)
 * @param load - the `import()` of the module
 * @throws the import's error when the chunk did not arrive, for a caller that says why
 */
export async function importOptionalChunk<T>(name: string, load: () => Promise<T>): Promise<T> {
  loading.push(name);
  try {
    return await load();
  } finally {
    loading.splice(loading.indexOf(name), 1);
  }
}

/**
 * Loads an optional chunk: its module, or undefined when it did not arrive — never a reload of the page.
 * @param name - the start of the chunk's file name: its module's name ("menu-swipe" for ui/menu-swipe.ts)
 * @param load - the `import()` of the module
 */
export async function loadOptionalChunk<T>(name: string, load: () => Promise<T | undefined>): Promise<T | undefined> {
  try {
    return await importOptionalChunk(name, load);
  } catch {
    return undefined; // because the chunk is optional: its caller goes on without it
  }
}
