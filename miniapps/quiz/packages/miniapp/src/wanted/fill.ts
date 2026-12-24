// Filling the place of a file a quiz waits for (agents media SPEC §6; lazy, with the sheet that lists them): the picked
// file goes the editor's own way (screens/file-slot.ts) with one step before it — the part that was asked for is cut out
// of it (part.ts), with no window. Nothing is drawn here: who calls it shows the result, its words and its Undo.
import { MEDIA_RULES, type MediaEntry, type Question } from "@simeonts/quizzard-quiz-core";
import { type WaitedFile, type WantedPlace, fillWanted, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { App } from "../app/state.ts";
import { updateHold, whileHeld } from "../dom/update-hold.ts";
import { bytesText } from "../format.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import { canCut } from "../media/cut/can-cut.ts";
import { giveBack, takeFile } from "../screens/file-slot.ts";
import { type PartFailure, type PartNote, cutPart } from "./part.ts";

/** A file picked for a place that waits for one. */
export interface FillRequest {
  /** The mounted creator, with the quiz open. */
  readonly app: App;
  readonly questionId: string;
  readonly place: WantedPlace;
  readonly file: File;
  /** Stops the work; the creator's own signal does too. */
  readonly signal?: AbortSignal;
  /** How far an encoding is, from 0 to 1. */
  readonly onProgress?: (fraction: number) => void;
}

/** A place that was filled. */
export interface Filled {
  readonly ok: true;
  /** The new file; its `source` says which part of the picked one it is, and is absent when that was taken whole. */
  readonly entry: MediaEntry;
  /** What is not as it was asked: the picked file ends earlier (`shorter`), or could not be cut and plays whole (`whole`). */
  readonly note: PartNote | null;
  /** The note in words. */
  readonly text: string | null;
  readonly place: WantedPlace;
  /** The question just before, still waiting: what {@link undoFill} goes back to. */
  readonly before: Question;
}

/**
 * A place that was not filled, and still waits. `refused`: the usual check did not take the file; `changed`: the place
 * waits for another file than the one the picked file was cut for; `gone`: nothing waits there any more, or another quiz
 * is open. `text` says it to the person; `null` when there is nothing to say.
 */
export interface NotFilled {
  readonly ok: false;
  readonly reason: Exclude<PartFailure, "broken"> | "refused" | "changed" | "gone";
  readonly text: string | null;
}

/** What {@link fillSlot} did. */
export type FillResult = Filled | NotFilled;

/** The failures that a shorter part, a lower quality or another place in the file can put right. */
const FIXED_BY_A_CUT: readonly NotFilled["reason"][] = ["too-short", "too-big", "failed"];

/**
 * Whether the cut window can still make a file that fits of one that was not taken.
 * @param result - why it was not taken
 * @param type - what the place waits for
 */
export function canStillBeCut(result: NotFilled, type: "audio" | "video"): boolean {
  return canCut(type) && FIXED_BY_A_CUT.includes(result.reason);
}

const GONE: NotFilled = { ok: false, reason: "gone", text: null };

/** The words of a part that could not be made. */
function failureText(app: App, reason: PartFailure, type: "audio" | "video"): string | null {
  const texts: Readonly<Record<PartFailure, () => string | null>> = {
    "too-short": () => WANTED_WORDS[app.lang].shorter,
    "too-big": () => app.t("cut.stillTooBig", { limit: bytesText(MEDIA_RULES[type].maxBytes, app.lang) }),
    failed: () => app.t("cut.failed"),
    broken: () => app.t("cut.failed"),
    stopped: () => null,
  };
  return texts[reason]();
}

/**
 * What the open quiz waits for at a place right now.
 * @param app - the mounted creator
 * @param questionId - the question
 * @param place - its own file, or the one shown with its answer
 * @param quizId - when given: nothing while another quiz is open
 */
export function waitedAt(app: App, questionId: string, place: WantedPlace, quizId?: string): WaitedFile | undefined {
  const quiz = app.current?.quiz;
  if (!quiz || (quizId !== undefined && quiz.id !== quizId)) return undefined;
  return wantedFiles(quiz, app.env.registries).find((slot) => slot.questionId === questionId && slot.place === place)?.wanted;
}

/** The work of {@link fillSlot}, once updates are held off. */
async function fill({ app, questionId, place, file, signal: stop, onProgress }: FillRequest): Promise<FillResult> {
  const { registries } = app.env;
  const start = app.current?.quiz;
  const wanted = waitedAt(app, questionId, place);
  if (!start || !wanted) return GONE;
  const { type, from, to } = wanted;
  const signal = stop ? AbortSignal.any([app.signal, stop]) : app.signal;
  const part = await cutPart({ file, type, signal, ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }), ...(onProgress ? { onProgress } : {}) });
  // A cut that broke on a file that can be read is, for the person who picked it, a cut that failed: the cut window may still do it.
  if (!part.ok) return { ok: false, reason: part.reason === "broken" ? "failed" : part.reason, text: failureText(app, part.reason, type) };
  if (app.current?.quiz.id !== start.id) return GONE;
  const taken = await takeFile({
    app, questionId, slot: place, file: part.file, type, ...(part.source ? { known: { source: part.source } } : {}),
    // The clip is this request's part of the file: a place that asks for another by now — another song, a video — is left waiting.
    point: (quiz, mediaId) => (signal.aborted ? quiz : fillWanted(quiz, questionId, place, mediaId, registries, wanted)),
  });
  if (taken.ok) return { ok: true, entry: taken.entry, note: part.note, text: part.note && WANTED_WORDS[app.lang][part.note], place, before: taken.before };
  if (taken.refusal !== null) return { ok: false, reason: "refused", text: taken.refusal };
  // Still waiting there, and not for this clip: the person is told, where a place that stopped waiting needs no word.
  const isStillWaiting = !signal.aborted && waitedAt(app, questionId, place, start.id) !== undefined;
  return isStillWaiting ? { ok: false, reason: "changed", text: WANTED_WORDS[app.lang].asksAnother } : GONE;
}

/**
 * Puts a picked file where the quiz waits for one: cut to the part that was asked for where this device can, else whole,
 * and the question stops waiting in the same change. Several files are filled one after another, never side by side: each
 * is weighed against what the quiz holds by then. The app's updates are held off meanwhile.
 * @param request - the file and its place in the open quiz
 * @returns what was done or why not, with the words for the person; a file that did not get in leaves nothing behind
 */
export async function fillSlot(request: FillRequest): Promise<FillResult> {
  return whileHeld(updateHold(request.app.context), () => fill(request));
}

/**
 * Takes a filled place back: the question has the file it had before — none, or the clip the new one replaced — and waits
 * again for the one it waited for. Edits made since stay. Only while the place still has the file it was filled with:
 * one put there since is a later choice, and is not this Undo's to remove.
 * @returns `false` when nothing was changed: the place has another file or none by now, or its quiz is no longer the open one
 */
export function undoFill(app: App, { before, place, entry }: Pick<Filled, "before" | "place" | "entry">): boolean {
  const now = app.current?.quiz;
  return now !== undefined && app.change(giveBack(before, place, entry.id)(now));
}

/**
 * Shows the toast with the Undo of one filled place. For several at once a list with {@link undoFill} on each row says
 * more: a toast stands for the last one alone. What is not as it was asked ({@link Filled.text}) is said with it.
 * @param app - the mounted creator
 * @param filled - what {@link fillSlot} did
 * @param after - draws what shows the place again, once it was undone; not called when Undo had nothing to take back
 */
export function offerFillUndo(app: App, filled: Filled, after: () => void = () => undefined): void {
  const { entry, before, place } = filled;
  const type = entry.type === "video" ? "video" : "audio";
  const hadFile = (place === "question" ? before.media : before.answerMedia) !== undefined;
  const message = hadFile ? app.t(`media.replaced.${type}`) : WANTED_WORDS[app.lang].filled[type];
  const quizId = app.current?.quiz.id;
  app.context.shell.toast(filled.text === null ? message : `${message}. ${filled.text}`, {
    action: {
      label: app.t("undo"),
      run: () => {
        if (app.signal.aborted || app.current?.quiz.id !== quizId || !undoFill(app, filled)) return;
        after();
        app.context.shell.toast(app.t("undone"));
      },
    },
  });
}
