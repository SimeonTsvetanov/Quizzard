// Undo of a clip that was changed with nobody pressing for it (agents media SPEC §5–7): cut, taken off or replaced for an
// assistant. The quiz may be open or only stored, by now or when Undo is pressed, so the question gets its old clip back
// through the shelf (shelf.ts) — and the clip its bytes, for opening a quiz clears away what no question uses.
import type { MediaEntry, Question } from "@simeonts/quizzard-quiz-core";
import type { WantedPlace } from "@simeonts/quizzard-quiz-core/wanted";
import type { ScreenKeeper } from "../agent/screen.ts";
import { SLOTS, giveBack } from "../screens/file-slot.ts";
import { showChanged } from "./redraw.ts";
import type { Shelf, StoredFile } from "./shelf.ts";

/**
 * A stored file of the quiz with its bytes.
 * @param shelf - the quiz
 * @param entry - the file
 * @returns `null` when the device no longer has it
 */
export async function storedFile({ app, quizId }: Shelf, entry: MediaEntry): Promise<StoredFile | null> {
  const held = app.media.quizId === quizId ? app.media.blob(entry.id) : undefined;
  const blob = held ?? (await app.store.media(quizId).catch(() => new Map<string, Blob>())).get(entry.id);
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

/** Takes the change back, while the place is as the change left it; `false` when a later choice stands there. */
async function takeBack(shelf: Shelf, { before, place, now }: ClipChange, old: StoredFile | null): Promise<boolean> {
  if (old) await shelf.app.store.putMedia(shelf.quizId, old.entry.id, old.blob);
  return (await shelf.edit(giveBack(before, place, now), old ?? undefined)) !== null;
}

/**
 * Shows the toast that says what was done, with Undo.
 * @param shelf - the quiz
 * @param change - what was done
 * @param keeper - whoever draws the screen again after Undo; the one for files that come in by themselves when left out
 */
export async function offerClipUndo(shelf: Shelf, change: ClipChange, keeper?: ScreenKeeper): Promise<void> {
  const { app, quizId } = shelf;
  const id = change.before[SLOTS[change.place].field]?.id;
  const entry = (await shelf.read())?.media.find((one) => one.id === id);
  // Held from now on: a file is a handle, and by the time Undo is pressed the device may have let the stored one go.
  const old = entry ? await storedFile(shelf, entry) : null;
  if (app.signal.aborted) return;
  const run = async (): Promise<void> => {
    if (app.signal.aborted || !(await takeBack(shelf, change, old))) return;
    await showChanged(app, quizId, keeper);
    app.context.shell.toast(app.t("undone"));
  };
  app.context.shell.toast(change.message, {
    action: { label: app.t("undo"), run: () => { void run().catch(() => { app.context.shell.toast(app.t("media.failed"), { tone: "error" }); }); } },
  });
}
