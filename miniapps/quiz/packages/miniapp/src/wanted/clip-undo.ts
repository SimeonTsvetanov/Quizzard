// Undo of a clip that was changed with nobody pressing for it (agents media SPEC §5–7): cut, taken off or replaced for an
// assistant. The quiz may be open or only stored, by now or when Undo is pressed, so the question gets its old clip back
// through the shelf (shelf.ts) — and the clip its bytes, for opening a quiz clears away what no question uses.
import type { TakenBack } from "@simeonts/quizzard-quiz-agent-tools";
import type { MediaEntry, Question } from "@simeonts/quizzard-quiz-core";
import type { WantedPlace } from "@simeonts/quizzard-quiz-core/wanted";
import type { ScreenKeeper } from "../agent/screen.ts";
import type { App } from "../app/state.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import { SLOTS, giveBack } from "../screens/file-slot.ts";
import { showChanged } from "./redraw.ts";
import type { Shelf, StoredFile } from "./shelf.ts";

/**
 * A stored file of the quiz with its bytes.
 * @param shelf - the quiz
 * @param entry - the file
 * @returns `null` when the device no longer has it, or cannot say
 */
export async function storedFile({ app, quizId }: Shelf, entry: MediaEntry): Promise<StoredFile | null> {
  const held = app.media.quizId === quizId ? app.media.blob(entry.id) : undefined;
  const blob = held ?? (await app.store.media(quizId).catch((error: unknown) => {
    console.error("Quizmage: a quiz's files could not be read", error);
    return new Map<string, Blob>();
  })).get(entry.id);
  return blob ? { entry, blob } : null;
}

/** A change of a question's file that can be taken back. */
export interface ClipChange {
  /** The question as it was. */
  readonly before: Question;
  readonly place: WantedPlace;
  /** The file the change put there; `null` when it left the place empty. */
  readonly now: string | null;
  /** What was done, for the toast. */
  readonly message: string;
}

/**
 * Keeps a change that can be taken back beyond its toast (an assistant's list of what was done, agent/undos.ts).
 * @param quizId - the quiz
 * @param change - what was done
 * @param old - the file the place had before, when it had one: its bytes stay on the device while the change is kept
 * @returns the way to forget it again: it was taken back
 */
export type UndoKeeper = (quizId: string, change: ClipChange, old: MediaEntry | undefined) => () => void;

/** What {@link offerClipUndo} may be given beside the change. */
export interface UndoOptions {
  /** Whoever draws the screen again after Undo; the one for files that come in by themselves when left out. */
  readonly keeper?: ScreenKeeper | undefined;
  /** Keeps the change beyond the toast. */
  readonly keep?: UndoKeeper | undefined;
}

/**
 * Takes a change back, while the place is as the change left it.
 * @param shelf - the quiz
 * @param change - what was done
 * @param old - the file the place had before, with its bytes; `null` when it had none
 * @returns `false` when a later choice stands there, or the quiz or the question is gone: nothing was changed
 */
export async function takeBack(shelf: Shelf, { before, place, now }: Pick<ClipChange, "before" | "place" | "now">, old: StoredFile | null): Promise<boolean> {
  if (old) await shelf.app.store.putMedia(shelf.quizId, old.entry.id, old.blob);
  return (await shelf.edit(giveBack(before, place, now), old ?? undefined)) !== null;
}

/** The file a question had at a place, as the quiz describes it now; `undefined` when it had none, or it is not described any more. */
async function fileBefore(shelf: Shelf, { before, place }: ClipChange): Promise<{ readonly id: string | undefined; readonly entry: MediaEntry | undefined }> {
  const id = before[SLOTS[place].field]?.id;
  if (id === undefined) return { id, entry: undefined };
  const stored = await shelf.read().catch((error: unknown) => {
    console.error("Quizmage: a quiz could not be read", error);
    return null;
  });
  return { id, entry: stored?.media.find((one) => one.id === id) };
}

/**
 * Shows the toast that says what was done, with Undo — unless the file the place had cannot be read any more: an Undo
 * that would point the question at nothing is not offered. An Undo that finds nothing to take back says so.
 * @param shelf - the quiz
 * @param change - what was done
 * @param options - who draws the screen again, and who keeps the change beyond the toast
 * @returns what an assistant's answer may say of it: `isFinal` when no Undo was offered
 */
export async function offerClipUndo(shelf: Shelf, change: ClipChange, options: UndoOptions = {}): Promise<TakenBack> {
  const { app, quizId } = shelf;
  const { id, entry } = await fileBefore(shelf, change);
  // Held from now on: a file is a handle, and by the time Undo is pressed the device may have let the stored one go.
  const old = entry ? await storedFile(shelf, entry) : null;
  if (app.signal.aborted) return { isFinal: true };
  const toast: App["context"]["shell"]["toast"] = (message, more) => { app.context.shell.toast(message, more); };
  if (id !== undefined && old === null) {
    toast(change.message);
    return { isFinal: true };
  }
  const forget = options.keep?.(quizId, change, entry);
  const run = async (): Promise<void> => {
    if (app.signal.aborted) return;
    if (!(await takeBack(shelf, change, old))) {
      toast(WANTED_WORDS[app.lang].notUndone);
      return;
    }
    forget?.();
    await showChanged(app, quizId, options.keeper);
    toast(app.t("undone"));
  };
  toast(change.message, {
    action: { label: app.t("undo"), run: () => { void run().catch(() => { toast(app.t("media.failed"), { tone: "error" }); }); } },
  });
  return {};
}
