// A launch parameter that acts on arrival (`#/quiz?topic=…`: "Make a quiz with AI" opens with that topic) acts once per
// history entry: not again when the same entry loads again — a reload, which an update makes at a quiet moment or on a
// move inside the tool (DECISIONS 2026-12-15), or the phone discarding a hidden page — nor on the creator's later entries,
// which copy the address and the state (routes.ts `entryState`). A new link is a new entry and acts again.

/** Where an entry keeps the launch parameters that have acted. */
export const TAKEN_KEY = "quizzardTaken";

/**
 * Reads the launch parameters that have already acted in an entry.
 * @param state - `history.state` as found
 */
export function readTaken(state: unknown): readonly string[] {
  const taken: unknown = typeof state === "object" && state !== null ? Reflect.get(state, TAKEN_KEY) : undefined;
  return Array.isArray(taken) ? taken.filter((name): name is string => typeof name === "string") : [];
}

/**
 * Tells whether the launch parameter `name` may act now, and marks it in the current entry as acted (everything else in
 * `history.state` — the shell's mark, the screen — is kept).
 * @param name - the launch parameter
 * @returns false when it has already acted in this entry
 */
export function takeOnce(name: string): boolean {
  const state: unknown = history.state;
  const taken = readTaken(state);
  if (taken.includes(name)) return false;
  const kept = typeof state === "object" && state !== null ? state : {};
  history.replaceState({ ...kept, [TAKEN_KEY]: [...taken, name] }, "", location.href);
  return true;
}
