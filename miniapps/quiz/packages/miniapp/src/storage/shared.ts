// A text another app shared with the installed Quizzard: the service worker keeps it in one cache entry
// (scripts/share-target.ts — the names below are the same there; tests/e2e/quiz-ai.spec.ts holds them together), and the
// creator takes it once: read, shown in a window, then deleted, so opening the same address again opens nothing. An
// answer shared in parts (cut off mid-way) keeps its parts here until the next share.

/** The cache and the entry, below the app's own address. */
export const SHARED_CACHE = "quizzard-shared";
export const SHARED_ENTRY = "shared-text";

/** Reads the shared text, leaving it in place; `""` when there is none or the browser keeps no caches. */
export async function readSharedText(): Promise<string> {
  if (typeof caches === "undefined") return "";
  try {
    const cache = await caches.open(SHARED_CACHE);
    const found = await cache.match(SHARED_ENTRY);
    return found ? await found.text() : "";
  } catch {
    return "";
  }
}

/** Forgets the shared text, once a window shows it. */
export async function forgetSharedText(): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(SHARED_CACHE);
    await cache.delete(SHARED_ENTRY);
  } catch {
    // Nothing kept, or the browser refuses: the text is shown again next time, which harms nothing.
  }
}

/**
 * The entry of an answer shared in parts: the parts so far, while the answer stops mid-way. Every share opens the app
 * anew (its window and field are gone), so the parts wait here for the next one; an hour later they are stale.
 */
const PART_ENTRY = "shared-part";
const PART_KEPT_AT = "x-kept-at";
const PART_LIFE_MS = 60 * 60 * 1000;

/**
 * Keeps the parts of a cut-off answer shared so far, for the next share to be joined to.
 * @param text - the parts, as the window's field holds them
 * @param now - the time, in milliseconds
 */
export async function keepSharedPart(text: string, now = Date.now()): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    const cache = await caches.open(SHARED_CACHE);
    await cache.put(PART_ENTRY, new Response(text, { headers: { [PART_KEPT_AT]: String(now) } }));
  } catch {
    // The browser keeps no caches: the next part comes alone, and the window says it cannot be read.
  }
}

/**
 * Reads the parts of a cut-off answer shared earlier; `""` when there are none, or they are older than an hour.
 * @param now - the time, in milliseconds
 */
export async function readSharedPart(now = Date.now()): Promise<string> {
  if (typeof caches === "undefined") return "";
  try {
    const found = await (await caches.open(SHARED_CACHE)).match(PART_ENTRY);
    const keptAt = Number(found?.headers.get(PART_KEPT_AT));
    return found && Number.isFinite(keptAt) && now - keptAt < PART_LIFE_MS ? await found.text() : "";
  } catch {
    return "";
  }
}

/** Forgets the parts of a cut-off answer: it was taken whole, or its window was closed. */
export async function forgetSharedPart(): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    await (await caches.open(SHARED_CACHE)).delete(PART_ENTRY);
  } catch {
    // Nothing kept, or the browser refuses: the parts go stale within the hour.
  }
}
