// Which picked file is for which wanted file, by name (agents media SPEC §4 `matchFiles`): used when the person picks
// several at once. A wrong guess is worse than none, so a file is placed only when nothing else fits as well. Names are
// compared in Latin letters: a song asked for as "Мила Родино" is on the disk as "Mila Rodino.mp3" as often as not.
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

/** What a leading number that names the slot's place counts: less than any shared words, so among slots the name fits it only decides between equals. */
const PLACE_SCORE = 0.001;

/** The shortest word that says something: "x" and "a" beside a number leave the number to speak alone. */
const MIN_WORD = 2;

/** Cyrillic letters in Latin ones, by the streamlined system Bulgaria uses; the letters Russian adds go the same way. */
const LATIN: Readonly<Record<string, string>> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u",
  ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya", ы: "y", э: "e",
};

/**
 * A word as it is compared: in Latin letters, with the spellings people mix written one way — "kh" for х, "j" or "i" for
 * й ("Rajna", "Raina"), "ia" for я, "-ia" for -ия ("Sofia"), "c" for ц. Both sides go through it, so it only ever joins.
 */
function folded(word: string): string {
  const latin = word.replace(/[а-яё]/g, (letter) => LATIN[letter] ?? letter);
  return latin.replace(/kh/g, "h").replace(/ts/g, "c").replace(/[yj]/g, "i").replace(/i{2,}/g, "i");
}

/** The words of a name or a description: lowercase, without accents, punctuation and a file's ending. */
function wordsOf(text: string): readonly string[] {
  // An apostrophe joins ("Don't" = "Dont"); every other mark parts two words.
  const plain = text.trim().replace(ENDING, "").normalize("NFKD").replace(/[\p{M}'’`]+/gu, "").toLowerCase();
  return plain.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "").map(folded);
}

const lettersOf = (words: ReadonlySet<string>): number => [...words].reduce((sum, word) => sum + word.length, 0);

/** How alike two sets of words are, from 0 to 1, long words counting more than short; 0 when neither has more than half of itself in the other. */
function likeness(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const shared = lettersOf(new Set([...a].filter((word) => b.has(word))));
  const [lettersA, lettersB] = [lettersOf(a), lettersOf(b)];
  if (shared === 0 || shared / Math.min(lettersA, lettersB) <= MIN_SHARE) return 0;
  return (2 * shared) / (lettersA + lettersB);
}

/** What a file's name says. */
interface ReadName {
  readonly words: ReadonlySet<string>;
  /** The place its leading number names. */
  readonly place: number | undefined;
  /** Whether the number is all the name says ("2.mp3", "03 - x.mp3"): only then does it place the file with no word shared. */
  readonly isBare: boolean;
}

/** A file's name as its words and the place its leading number names; a number past the checklist is a word of the title ("1999"). */
function readName(name: string, slotCount: number): ReadName {
  const [first = "", ...rest] = wordsOf(name);
  const place = /^\d+$/.test(first) ? Number(first) : 0;
  if (place < 1 || place > slotCount) return { words: new Set([first, ...rest]), place: undefined, isBare: false };
  return { words: new Set(rest), place, isBare: rest.every((word) => word.length < MIN_WORD) };
}

/** The index of the highest score when only one has it and it is above 0. */
function singleBest(scores: readonly number[]): number | undefined {
  const top = scores.reduce((most, score) => Math.max(most, score), 0);
  const first = scores.indexOf(top);
  return top > 0 && scores.lastIndexOf(top) === first ? first : undefined;
}

/**
 * Finds the wanted file each picked file is for. A file is offered only to slots of its type and compared by the words of
 * its name with the slot's `name` (else its `what`), Cyrillic and Latin spellings alike ("Mila Rodino" is "Мила Родино").
 * A leading number ("03 - …") stands for the slot's place in the checklist: it places a file whose name says nothing
 * else ("2.mp3"), and otherwise only decides between slots the words fit alike — a track number on a named song
 * ("02 Mila Rodino.mp3") is the album's, not the checklist's. A pair is made only when each is the other's single best.
 * @param slots - the checklist, in the order the person sees it (`wantedFiles`)
 * @param files - the picked files
 */
export function matchFiles<Slot extends MatchSlot, File extends PickedFile>(slots: readonly Slot[], files: readonly File[]): FileMatches<Slot, File> {
  const wanted = slots.map((slot) => ({ type: slot.wanted.type, words: new Set(wordsOf(slot.wanted.name ?? slot.wanted.what)) }));
  const scores = files.map((file) => {
    const { words, place, isBare } = readName(file.name, slots.length);
    return wanted.map((slot, index) => {
      if (slot.type !== file.type) return 0;
      const alike = likeness(words, slot.words);
      return alike + (place === index + 1 && (isBare || alike > 0) ? PLACE_SCORE : 0);
    });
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
