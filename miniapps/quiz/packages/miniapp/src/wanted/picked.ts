// The editor's own picker on a question that waits for a part of a file (agents media SPEC §7): the picked file is filled
// in as from the sheet — the part cut out with no window — and a toast can undo it. And the toast after the editor ended
// a wait another way: its words are these files' own.
import type { MediaEntry, Question } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { giveBack } from "../screens/file-slot.ts";
import { waitedFor } from "../screens/waiting.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import type { PickRefusal } from "../ui-registry.ts";
import { canStillBeCut, fillSlot, offerFillUndo } from "./fill.ts";

/** A file picked in the editor for a place that waits for one. */
export interface EditorPick {
  readonly app: App;
  readonly questionId: string;
  readonly place: "question" | "answer";
  readonly file: File;
  /** What the place waits for. */
  readonly type: "audio" | "video";
  /** Told how far a cut is, in words. */
  readonly say: (text: string) => void;
  /** Draws the editor once the file is in, or was taken back. */
  readonly redraw: () => void;
}

/**
 * Fills the place with the file.
 * @param pick - the file and its place in the open quiz
 * @returns why it is not in, or `null`
 */
export async function fillPicked({ app, questionId, place, file, type, say, redraw }: EditorPick): Promise<PickRefusal | null> {
  const onProgress = (share: number): void => { say(WANTED_WORDS[app.lang].cutting(Math.round(share * 100))); };
  const result = await fillSlot({ app, questionId, place, file, onProgress });
  if (!result.ok) return { text: result.text ?? app.t("media.failed"), canBeCut: canStillBeCut(result, type) };
  redraw();
  offerFillUndo(app, result, redraw);
  return null;
}

/** A wait for a file that the editor ended, with no file lost that an Undo of its own would bring back. */
export interface EndedWait {
  readonly app: App;
  /** The question as it was, still waiting. */
  readonly before: Question;
  readonly slot: "question" | "answer";
  /** The file that was put there instead; none when the place was left empty. */
  readonly entry: MediaEntry | undefined;
  /** Draws what shows the place again, once it was undone. */
  readonly after: () => void;
}

/**
 * Says that the question no longer waits, with Undo: the question waits again and has its kind back; a file that was put
 * there goes. Only while the place is as that edit left it: a file picked since is a later choice, and stays.
 * @param wait - what ended, and how
 */
export function offerWaitUndo({ app, before, slot, entry, after }: EndedWait): void {
  const words = WANTED_WORDS[app.lang];
  const wanted = waitedFor(before, slot, app.env.registries);
  const quizId = app.current?.quiz.id;
  // The file that was asked for, by its type at least: it was added. Anything else only ended the wait.
  const message = wanted && entry?.type === wanted.type ? words.filled[wanted.type] : words.noLongerWanted;
  app.context.shell.toast(message, {
    action: {
      label: app.t("undo"),
      run: () => {
        const now = app.current?.quiz;
        if (app.signal.aborted || !now || now.id !== quizId || !app.change(giveBack(before, slot, entry?.id ?? null)(now))) return;
        after();
        app.context.shell.toast(app.t("undone"));
      },
    },
  });
}
