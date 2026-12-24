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
