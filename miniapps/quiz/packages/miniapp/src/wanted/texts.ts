// What is said of a wanted file wherever it stands — a row of "Files to add", the editor's line over the picker: the
// person's or the assistant's own words, and the part of the file that stays. Text only; whoever shows it adds it as text.
import { type WantedFile, clockText } from "@simeonts/quizzard-quiz-core";
import { isFreeState, wantedWords } from "@simeonts/quizzard-quiz-core/wanted";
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

/**
 * Why the free clip a wanted file names is not there: it is the person's turn. `null` while that is not known, or none is named.
 * @param words - the words of the language on show
 * @param wanted - the wanted file
 */
export function notFreeText(words: WantedWords, { freeState }: WantedFile): string | null {
  if (freeState === undefined) return null;
  // A reason a newer Quizmage gave reads as "none was found": what the person can do is the same.
  return words.notFree[isFreeState(freeState) ? freeState : "not-found"];
}

/** A text that goes on a line already begun: its first letter small. */
const lowerFirst = (text: string): string => text.slice(0, 1).toLowerCase() + text.slice(1);

/**
 * The words a file was asked for with, as they are shown everywhere: after the app's own label, inside quotation marks
 * and in an element of their own direction (`<bdi>`) — an assistant or a stranger's quiz file wrote them, and they must
 * never read as Quizmage's own sentence. One plain line of text, whatever the quiz holds (core `wantedWords`).
 * @param label - the app's own word before them ("Asked for:")
 * @param words - the words of the language on show
 * @param what - the words as the quiz holds them
 */
export function quoted(label: string, words: WantedWords, what: string): readonly Node[] {
  const own = document.createElement("bdi");
  own.textContent = wantedWords(what);
  const [open, close] = words.quotes;
  return [document.createTextNode(`${label} ${open}`), own, document.createTextNode(close)];
}

/**
 * "Wanted: “The first 20 s of the anthem” · keep 0:00–0:20", as the nodes of a line.
 * @param words - the words of the language on show
 * @param wanted - the wanted file
 */
export function wantedNodes(words: WantedWords, wanted: WantedFile): readonly Node[] {
  const keep = keepText(words, wanted);
  return [...quoted(words.wanted, words, wanted.what), ...(keep === null ? [] : [document.createTextNode(` · ${lowerFirst(keep)}`)])];
}
