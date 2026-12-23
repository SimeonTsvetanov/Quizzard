// An assistant's name as a person may see it (docs/agents/SPEC.md §4b): a client registers any text as its name, so
// before the relay shows it on the sign-in page or sends it to the app, everything that could mislead the eye goes —
// control characters, format characters (zero-width and directional marks, embeddings, overrides, isolates, the soft
// hyphen, tag characters), line and paragraph separators and halves of surrogate pairs — and the rest is cut to a line.
// A line break or a tab becomes a space first, so that two words do not run together.
// It is still only what the client calls itself: the page and the app say so beside it.
import { ASSISTANT_NAME_MAX } from "./limits.ts";

const UNSHOWN = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;
const SPACES = /\s+/gu;
const CUT = "…";

/**
 * Returns a name without the characters a person cannot see or that turn the text around, with runs of spaces made
 * one, and at most `ASSISTANT_NAME_MAX` UTF-16 units long (a longer one ends in "…"). Applying it twice changes nothing.
 * @param name - what a client calls itself
 */
export function shownName(name: string): string {
  // Because a name of megabytes is cut before it is looked at: no more than a few lines of it can matter.
  const clean = name.slice(0, ASSISTANT_NAME_MAX * 8).replace(SPACES, " ").replace(UNSHOWN, "").replace(SPACES, " ").trim();
  if (clean.length <= ASSISTANT_NAME_MAX) return clean;
  let cut = "";
  for (const character of clean) {
    if (cut.length + character.length > ASSISTANT_NAME_MAX - CUT.length) break;
    cut += character;
  }
  return `${cut.trimEnd()}${CUT}`;
}
