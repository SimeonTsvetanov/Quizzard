// What the creator keeps in the history entry it belongs to, so a reload of that entry brings it back (code review
// 2026-12-15): a waiting version goes in by a quiet reload or on a move inside the tool, and it would otherwise be gone —
// what is typed in a search field (the library's search, a round's "Find a question") and the line under the quiz's
// actions that names the file the last export saved. `history.state` survives a
// reload and goes with the entry, never to another tab or visit; everything else in it (the shell's mark, the screen)
// is kept as it is. Later entries copy it (routes.ts `entryState`).

/** Where an entry keeps the library's search text. */
export const QUERY_KEY = "quizzardQuery";
/** Where an entry keeps "Find a question" and the round it is for. */
export const FOUND_KEY = "quizzardFound";
/** Where an entry keeps the last export's file (state.ts `exported`). */
export const EXPORTED_KEY = "quizzardExported";

/**
 * A text field's longest text kept in an entry: a search is short, and a pasted page must not swell the state the
 * browser saves with the session.
 */
export const MAX_KEPT_CHARS = 200;

/** How long typing pauses before the entry is written: Safari refuses more than 100 history writes in 10 s. */
export const KEEP_AFTER_MS = 300;

/** What "Find a question" holds. */
export interface Found {
  readonly round: string;
  readonly text: string;
}

/** The last export of this visit: its quiz, its file's name and size. */
export interface Exported {
  readonly quiz: string;
  readonly name: string;
  readonly bytes: number;
}

/** Reads one key of a `history.state` value. */
function entryField(state: unknown, key: string): unknown {
  return typeof state === "object" && state !== null ? Reflect.get(state, key) : undefined;
}

/**
 * Reads the library's search text an entry kept; "" when none.
 * @param state - `history.state` as found
 */
export function readKeptQuery(state: unknown): string {
  const query = entryField(state, QUERY_KEY);
  return typeof query === "string" ? query.slice(0, MAX_KEPT_CHARS) : "";
}

/**
 * Reads the "Find a question" text an entry kept, with its round; null when none or not readable.
 * @param state - `history.state` as found
 */
export function readKeptFound(state: unknown): Found | null {
  const found = entryField(state, FOUND_KEY);
  const round = entryField(found, "round");
  const text = entryField(found, "text");
  if (typeof round !== "string" || round === "" || typeof text !== "string") return null;
  return { round, text: text.slice(0, MAX_KEPT_CHARS) };
}

/**
 * Reads the last export an entry kept; null when none or not readable.
 * @param state - `history.state` as found
 */
export function readKeptExported(state: unknown): Exported | null {
  const exported = entryField(state, EXPORTED_KEY);
  const quiz = entryField(exported, "quiz");
  const name = entryField(exported, "name");
  const bytes = entryField(exported, "bytes");
  if (typeof quiz !== "string" || quiz === "" || typeof name !== "string" || typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return null;
  return { quiz, name: name.slice(0, MAX_KEPT_CHARS), bytes };
}

/**
 * Writes `value` under `key` in the current entry, keeping the rest of its state; `null` removes the key.
 * @param key - {@link QUERY_KEY}, {@link FOUND_KEY} or another key of the creator's own
 * @param value - what to keep (structured-clonable)
 */
export function keepInEntry(key: string, value: unknown): void {
  const state: unknown = history.state;
  const kept: Record<string, unknown> = typeof state === "object" && state !== null ? { ...state } : {};
  if (value === null) Reflect.deleteProperty(kept, key);
  else kept[key] = value;
  history.replaceState(kept, "", location.href);
}

/**
 * Keeps what a search field holds in its entry a moment after typing pauses, and at once when the field is left (a tap
 * on a card that may reload the page comes right after). A write that lands after a move goes into the next entry,
 * which copies the state anyway.
 * @param field - the search field
 * @param write - writes the field's value into the entry ({@link keepInEntry})
 */
export function keepWhileTyping(field: HTMLInputElement, write: () => void): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const now = (): void => {
    clearTimeout(timer);
    write();
  };
  field.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(now, KEEP_AFTER_MS);
  });
  field.addEventListener("change", now);
}
