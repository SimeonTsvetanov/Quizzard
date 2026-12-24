// The rows of "Files to add" (agents media SPEC §7), worked out from the quiz as it is now: every place that waits for a
// file, and every place that got one in this visit while it still has one. Pure: the checklist (checklist.ts) keeps what
// the quiz does not say — the files on their way and why one did not get in.
import { type MediaEntry, type Question, type Registries, findQuestion } from "@simeonts/quizzard-quiz-core";
import { type WantedSlot, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { SLOTS } from "../screens/file-slot.ts";
import type { StoredQuiz } from "../storage/store.ts";

/** A row whose file is still to be picked. */
export interface OpenRow {
  readonly kind: "open";
  /** Why the last file is not in; `null` when none was tried. */
  readonly text: string | null;
  /** That file, when the cut window can still make one of it that fits. */
  readonly cut: File | null;
}

/** What a row shows and offers. */
export type RowState =
  | OpenRow
  /** Its file comes after another one's. */
  | { readonly kind: "waiting" }
  /** Its file is read, cut and stored; `share` = how far a cut is, from 0 to 1, `null` while there is nothing to tell. */
  | { readonly kind: "working"; readonly share: number | null }
  /** It has its file; `text` = what is not as it was asked. */
  | { readonly kind: "filled"; readonly entry: MediaEntry; readonly text: string | null };

/** One line of the checklist. */
export interface WantedRow {
  readonly key: string;
  /** Its place in the checklist, from 1: what a leading number in a file's name means. */
  readonly number: number;
  readonly slot: WantedSlot;
  readonly state: RowState;
}

/** A place that got its file in this visit. */
export interface FilledPlace {
  readonly kind: "filled";
  readonly slot: WantedSlot;
  /** The question just before, still waiting: what "Take off" goes back to. */
  readonly before: Question;
  /** The file that was picked, to cut again from. */
  readonly file: File;
  /** The id of the clip it was filled with: "Take off" takes only that one off. */
  readonly entryId: string;
  readonly text: string | null;
}

/** What is known of a row beside the quiz. */
export type Known =
  | OpenRow
  | { readonly kind: "waiting"; readonly file: File }
  | { readonly kind: "working"; readonly file: File; readonly share: number | null; readonly stop: AbortController }
  | FilledPlace;

const NOTHING_TRIED: OpenRow = { kind: "open", text: null, cut: null };

const keyOf = ({ questionId, place }: WantedSlot): string => `${questionId}:${place}`;

/** Play order: by round, by question, a question's own file before the one with its answer. */
function byPlay(a: WantedSlot, b: WantedSlot): number {
  return a.roundIndex - b.roundIndex || a.index - b.index || Number(a.place === "answer") - Number(b.place === "answer");
}

/** A filled place where it is by now, with the clip it has — also one put there since, in the editor; `null` without one. */
function filledNow({ quiz, media }: StoredQuiz, { slot, text }: FilledPlace): { readonly slot: WantedSlot; readonly state: RowState } | null {
  const found = findQuestion(quiz, slot.questionId);
  const id = found?.question[SLOTS[slot.place].field]?.id;
  const entry = media.find((one) => one.id === id && one.type !== "image");
  if (!found || !entry) return null;
  return { slot: { ...slot, roundId: found.round.id, roundIndex: quiz.rounds.indexOf(found.round), index: found.index }, state: { kind: "filled", entry, text } };
}

/**
 * The rows of a quiz, in play order.
 * @param stored - the quiz and its files as they are now
 * @param known - what is known of its rows, by key
 * @param registries - which question kinds play which type
 */
export function rowsOf(stored: StoredQuiz, known: ReadonlyMap<string, Known>, registries: Registries): readonly WantedRow[] {
  const open = wantedFiles(stored.quiz, registries).map((slot) => {
    const one = known.get(keyOf(slot));
    return { slot, state: one === undefined || one.kind === "filled" ? NOTHING_TRIED : one };
  });
  const openKeys = new Set(open.map(({ slot }) => keyOf(slot)));
  const filled = [...known].flatMap(([key, one]) => {
    const now = one.kind === "filled" && !openKeys.has(key) ? filledNow(stored, one) : null;
    return now ? [now] : [];
  });
  return [...open, ...filled].sort((a, b) => byPlay(a.slot, b.slot)).map(({ slot, state }, index) => ({ key: keyOf(slot), number: index + 1, slot, state }));
}

/**
 * Whether a row's file was picked and is not in yet.
 * @param row - the row
 */
export function isOnItsWay({ state }: WantedRow): boolean {
  return state.kind === "waiting" || state.kind === "working";
}
