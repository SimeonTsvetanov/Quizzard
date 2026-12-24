// The editor's own picker on a question that waits for a part of a file (agents media SPEC §7): the picked file is filled
// in as from the sheet — the part cut out with no window — and a toast can undo it.
import type { App } from "../app/state.ts";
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
