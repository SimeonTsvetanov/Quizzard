// What is said of a wanted file wherever it stands — a row of "Files to add", the editor's line over the picker: the
// person's or the assistant's own words, and the part of the file that stays. Text only; whoever shows it adds it as text.
import { type WantedFile, clockText } from "@simeonts/quizzard-quiz-core";
import type { WantedWords } from "../i18n/wanted.ts";

/**
 * "Keep 0:00–0:20"; `null` when the whole file is wanted.
 * @param words - the words of the language on show
 * @param wanted - the wanted file
 */
export function keepText(words: WantedWords, { from = 0, to }: WantedFile): string | null {
  if (to !== undefined) return words.keep(clockText(from), clockText(to));
  return from > 0 ? words.keepFrom(clockText(from)) : null;
}

/** The reasons that say more than that no free clip was found. */
const OWN_WORDS = ["cannot-convert", "too-big"] as const;

/**
 * Why the free clip a wanted file names is not there: it is the person's turn. `null` while that is not known, or none is named.
 * @param words - the words of the language on show
 * @param wanted - the wanted file
 */
export function notFreeText(words: WantedWords, { freeState }: WantedFile): string | null {
  if (freeState === undefined) return null;
  // A reason a newer Quizmage gave reads as "none was found": what the person can do is the same.
  return words.notFree[OWN_WORDS.find((one) => one === freeState) ?? "not-found"];
}

/** A text that goes on a line already begun: its first letter small. */
const lowerFirst = (text: string): string => text.slice(0, 1).toLowerCase() + text.slice(1);

/**
 * "Wanted: The first 20 s of the anthem · keep 0:00–0:20".
 * @param words - the words of the language on show
 * @param wanted - the wanted file
 */
export function wantedText(words: WantedWords, wanted: WantedFile): string {
  const keep = keepText(words, wanted);
  return keep === null ? words.wanted(wanted.what) : `${words.wanted(wanted.what)} · ${lowerFirst(keep)}`;
}
