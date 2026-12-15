// What the pinned note says while a new version waits (pwa-moment.ts decides when it changes; pwa-update-texts.ts has
// the words): which of its sentences is true now, and when the one on show changes.
import type { TabPresence } from "./tab-presence.ts";
import type { UpdateMoment } from "./update-moment.ts";

/**
 * What the note says while a version waits: it goes in by itself in a moment (at the next break or once the screen is
 * left alone: "soon"), or by itself once the person is done here (an update hold keeps it out meanwhile — one that ends
 * by itself, as a download's minute, or when the screen is left: "held"), or it needs the person's tap because another
 * tab is open or it cannot go in by itself.
 */
export type UpdateNote = "soon" | "held" | "other-tabs" | "tap";

/**
 * The note for a moment that did not apply: the next break or the quiet time takes it in a moment, on any screen — unless
 * an update hold keeps it out (Teams off its link's count, a clip playing, a note that must be read, a file being saved),
 * another tab is open, or only the tap can take it.
 * @param moment - the rule's answer ("apply" that could not be recorded counts as "note-only")
 * @param presence - what the other tabs answered
 * @param isHeld - an update hold is on (state.ts `areUpdatesHeld`)
 */
export function noteFor(moment: UpdateMoment, presence: TabPresence, isHeld: boolean): UpdateNote {
  if (moment !== "wait" || presence === "unknown") return "tap"; // the loop guard, or a version that could not be recorded
  if (presence === "others") return "other-tabs";
  return isHeld ? "held" : "soon";
}

/**
 * How long an update hold must last before the note on show changes from "in a moment" to the held words: a short one (a
 * file read in a second, a clip tapped on and off) would otherwise re-draw the pinned note — and have a screen reader
 * read it — three times within seconds (soon → held → soon; code review 2026-12-15).
 */
export const HELD_NOTE_AFTER_MS = 2_000;

/** The note's words as they are shown: {@link NoteWords.say} offers them again only when they change. */
export interface NoteWords {
  readonly say: (note: UpdateNote) => void;
  /** Drops a change still waiting for {@link HELD_NOTE_AFTER_MS}. */
  readonly stop: () => void;
}

/** Builds the note's words for one wait: a change from "soon" to "held" waits {@link HELD_NOTE_AFTER_MS}, any other is at once. */
export function createNoteWords(offer: (note: UpdateNote) => void): NoteWords {
  let offered: UpdateNote | null = null;
  let heldTimer: ReturnType<typeof setTimeout> | undefined;
  const stop = (): void => {
    clearTimeout(heldTimer);
    heldTimer = undefined;
  };
  const sayNow = (note: UpdateNote): void => {
    stop(); // whatever the words are now, a change to "held" still waiting is overtaken
    if (note === offered) return;
    offered = note;
    offer(note);
  };
  const say = (note: UpdateNote): void => {
    if (offered === "soon" && note === "held") heldTimer ??= setTimeout(() => { sayNow("held"); }, HELD_NOTE_AFTER_MS);
    else sayNow(note);
  };
  return { say, stop };
}
