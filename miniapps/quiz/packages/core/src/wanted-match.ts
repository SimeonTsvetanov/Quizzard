// Which picked file is for which wanted file, by name (agents media SPEC §4 `matchFiles`): used when the person picks
// several at once. A wrong guess is worse than none, so a file is placed only when nothing else fits as well.
import type { MediaType, WantedFile } from "./model.ts";

/** A picked file: its name and what the picker found it to be (a name's ending does not always say: "clip.ogg"). */
export interface PickedFile {
  readonly name: string;
  readonly type: MediaType;
}

/** What the matching reads of a place in the checklist; a `WantedSlot` is one. */
export interface MatchSlot {
  readonly wanted: Pick<WantedFile, "type" | "what" | "name">;
}

/** What {@link matchFiles} found, both lists in the files' order. */
export interface FileMatches<Slot, File> {
  readonly matched: readonly { readonly slot: Slot; readonly file: File }[];
  /** The files the person must assign. */
  readonly unmatched: readonly File[];
}

/** The ending of an audio or video file's name. */
const ENDING = /\.(?:mp3|m4a|m4b|aac|wav|aiff?|wma|ogg|oga|opus|flac|mp4|m4v|mov|webm|mkv|avi|ogv|3gp)$/i;

/** The part of a name, by letters, that must be shared with the other: one common word ("the", "queen") is not a match. */
const MIN_SHARE = 0.5;

/** What a leading number that names the slot's place counts: less than any shared words, so it only decides between equals or where no words match. */
const PLACE_SCORE = 0.001;

/** The words of a name or a description: lowercase, without accents, punctuation and a file's ending. */
function wordsOf(text: string): readonly string[] {
  // An apostrophe joins ("Don't" = "Dont"); every other mark parts two words.
  const plain = text.trim().replace(ENDING, "").normalize("NFKD").replace(/[\p{M}'’`]+/gu, "").toLowerCase();
  return plain.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
}

const lettersOf = (words: ReadonlySet<string>): number => [...words].reduce((sum, word) => sum + word.length, 0);

/** How alike two sets of words are, from 0 to 1, long words counting more than short; 0 when neither has more than half of itself in the other. */
function likeness(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const shared = lettersOf(new Set([...a].filter((word) => b.has(word))));
  const [lettersA, lettersB] = [lettersOf(a), lettersOf(b)];
  if (shared === 0 || shared / Math.min(lettersA, lettersB) <= MIN_SHARE) return 0;
  return (2 * shared) / (lettersA + lettersB);
}

/** A file's name as its words and the place its leading number names; a number past the checklist is a word of the title ("1999"). */
function readName(name: string, slotCount: number): { readonly words: ReadonlySet<string>; readonly place: number | undefined } {
  const [first = "", ...rest] = wordsOf(name);
  const place = /^\d+$/.test(first) ? Number(first) : 0;
  if (place < 1 || place > slotCount) return { words: new Set([first, ...rest]), place: undefined };
  return { words: new Set(rest), place };
}

/** The index of the highest score when only one has it and it is above 0. */
function singleBest(scores: readonly number[]): number | undefined {
  const top = scores.reduce((most, score) => Math.max(most, score), 0);
  const first = scores.indexOf(top);
  return top > 0 && scores.lastIndexOf(top) === first ? first : undefined;
}

/**
 * Finds the wanted file each picked file is for. A file is offered only to slots of its type and compared by the words of
 * its name with the slot's `name` (else its `what`); a leading number ("03 - …") stands for the slot's place in the
 * checklist. A pair is made only when each is the other's single best.
 * @param slots - the checklist, in the order the person sees it (`wantedFiles`)
 * @param files - the picked files
 */
export function matchFiles<Slot extends MatchSlot, File extends PickedFile>(slots: readonly Slot[], files: readonly File[]): FileMatches<Slot, File> {
  const wanted = slots.map((slot) => ({ type: slot.wanted.type, words: new Set(wordsOf(slot.wanted.name ?? slot.wanted.what)) }));
  const scores = files.map((file) => {
    const { words, place } = readName(file.name, slots.length);
    return wanted.map((slot, index) => (slot.type === file.type ? likeness(words, slot.words) + (place === index + 1 ? PLACE_SCORE : 0) : 0));
  });
  const bestFiles = slots.map((_, index) => singleBest(scores.map((row) => row[index] ?? 0)));
  const matched: { slot: Slot; file: File }[] = [];
  const unmatched: File[] = [];
  files.forEach((file, fileIndex) => {
    const slotIndex = singleBest(scores[fileIndex] ?? []);
    const slot = slotIndex !== undefined && bestFiles[slotIndex] === fileIndex ? slots[slotIndex] : undefined;
    if (slot) matched.push({ slot, file });
    else unmatched.push(file);
  });
  return { matched, unmatched };
}
