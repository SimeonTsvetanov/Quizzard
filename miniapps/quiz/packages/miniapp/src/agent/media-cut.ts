// An assistant's cut of the clip a question has (agents media SPEC §5a, §6): the stored file is cut as the picked ones are
// (wanted/part.ts) and the piece takes its place, with what it is a part of, its credit and an Undo. No window, and never
// over a game; the file itself stays on the device (media PLAN fence 4). One cut at a time in a creator — a second is
// refused, so no assistant can pile encodes up on the person's device — and none lasts longer than {@link CUT_MAX_MS}.
import { changeQuestion, clockText } from "@simeonts/quizzard-quiz-core";
import { type MediaCutOutcome, type MediaSpot, type WorkspaceMedia, lateCutText } from "@simeonts/quizzard-quiz-agent-tools";
import type { App } from "../app/state.ts";
import { updateHold } from "../dom/update-hold.ts";
import { withinSource } from "../media/cut/made.ts";
import { SLOTS } from "../screens/file-slot.ts";
import { offerClipUndo, storedFile } from "../wanted/clip-undo.ts";
import type { PartFailure } from "../wanted/part.ts";
import { showChanged } from "../wanted/redraw.ts";
import { type ClipRefusal, shelfOf, takeClip } from "../wanted/shelf.ts";
import { type Desk, refuse, startWait } from "./desk.ts";
import { type Found, GONE, foundAt, isClosed } from "./media-spot.ts";

/** The longest a cut may run, in ms; then it is ended, whatever it was doing. */
export const CUT_MAX_MS = 5 * 60_000;

type CutRefusal = Extract<MediaCutOutcome, { readonly ok: false }>;
/** The part to keep, in seconds of the clip. */
type Part = Parameters<WorkspaceMedia["cut"]>[1];

/** What a part that could not be made means for the tool. */
const AFTER_PART: Readonly<Record<PartFailure, CutRefusal["reason"]>> = { "too-short": "too-short", "too-big": "too-big", failed: "failed", broken: "failed", stopped: "busy" };
/** What a refusal of the usual check means for the tool. */
const AFTER_CHECK: Readonly<Record<ClipRefusal, CutRefusal["reason"]>> = { "too-big": "too-big", "quiz-full": "space", "no-space": "space", format: "failed", unplayable: "failed", failed: "failed" };

/** The creators in which an assistant's cut runs. */
const CUTTING = new WeakSet<App>();

const notCut = (reason: CutRefusal["reason"]): CutRefusal => ({ ok: false, reason });

/** Cuts the clip and puts the piece in its place, while the question still has that clip. */
async function cutClip(desk: Desk, spot: MediaSpot, { entry }: Found, part: Part, signal: AbortSignal): Promise<MediaCutOutcome> {
  const { app } = desk;
  const { quizId, questionId, place } = spot;
  const shelf = shelfOf(app, quizId);
  if (!entry || entry.type === "image") return GONE;
  const file = await storedFile(shelf, entry);
  if (!file) return notCut("failed");
  const { cutPart } = await import("../wanted/part.ts");
  const made = await cutPart({ file: new File([file.blob], entry.name, { type: entry.mime }), type: entry.type, signal, ...part });
  if (!made.ok) return notCut(AFTER_PART[made.reason]);
  if (made.note === "whole") return notCut("cannot-cut");
  // The part is all there is of the clip: nothing was cut, and the answer does not say that something was.
  if (!made.source) return notCut("nothing-to-cut");
  const { field } = SLOTS[place];
  const taken = await takeClip(shelf, {
    questionId, place, file: made.file, type: entry.type,
    known: { source: withinSource(made.source, entry.source), ...(entry.credit === undefined ? {} : { credit: entry.credit }) },
    point: (quiz, id) => (signal.aborted ? quiz : changeQuestion(quiz, questionId, (now) => (now[field]?.id === entry.id ? { ...now, [field]: { id } } : now))),
  });
  if (signal.aborted && !taken.ok) return notCut("busy");
  if (!taken.ok) return notCut(taken.reason === undefined ? "changed" : AFTER_CHECK[taken.reason]);
  await showChanged(app, quizId, desk.keeper);
  const { from = 0, to = entry.seconds ?? from + (taken.entry.seconds ?? 0) } = part;
  const message = desk.words().clipCut.replace("{{from}}", () => clockText(from)).replace("{{to}}", () => clockText(to));
  const undo = await offerClipUndo(shelf, { before: taken.before, place, now: taken.entry.id, message }, { keeper: desk.keeper, keep: desk.keepUndo });
  return { ok: true, state: "cut", entry: taken.entry, ...undo };
}

/**
 * The cut with the app's updates held off, however long it takes — but never longer than {@link CUT_MAX_MS}, and not
 * beyond the session, the creator or the caller's own wish; whatever breaks is an answer.
 */
async function heldCut(desk: Desk, spot: MediaSpot, found: Found, part: Part): Promise<MediaCutOutcome> {
  const release = updateHold(desk.app.context)();
  const clock = new AbortController();
  const timer = setTimeout(() => { clock.abort(); }, CUT_MAX_MS);
  const signal = AbortSignal.any([desk.app.signal, desk.signal, clock.signal, ...(desk.callSignal ? [desk.callSignal] : [])]);
  try {
    const outcome = await cutClip(desk, spot, found, part, signal);
    if (!clock.signal.aborted || outcome.ok) return outcome;
    console.error("Quizmage: an assistant's cut took too long and was ended");
    return notCut("failed");
  } catch (error) {
    // Kept for the reports from phones: the answer alone does not say what broke.
    console.error("Quizmage: an assistant's cut failed", error);
    return notCut("failed");
  } finally {
    clearTimeout(timer);
    release();
  }
}

/** Nobody waits for a cut's answer any more: when it did not work, the person is told, and so is the assistant's next call about the quiz. */
function followLate(desk: Desk, { quizId }: MediaSpot, work: Promise<MediaCutOutcome>): void {
  const { app } = desk;
  void work.then((late) => {
    // Ended with the session or the creator: nobody is there to tell.
    if (late.ok || app.signal.aborted || desk.isStopped()) return;
    desk.late.set(quizId, lateCutText(late.reason));
    app.context.shell.toast(late.reason === "changed" ? desk.words().clipCutLate : app.t("cut.failed"), { tone: "error" });
  });
}

/**
 * `WorkspaceMedia.cut`: a cut that takes long goes on under the session's signal after its call was answered.
 * @param desk - the workspace
 * @param spot - the place of the clip
 * @param part - the part to keep, in seconds of the clip
 */
export async function cut(desk: Desk, spot: MediaSpot, part: Part): Promise<MediaCutOutcome> {
  const { app } = desk;
  if (isClosed(desk)) return refuse(desk);
  const found = await foundAt(desk, spot);
  if (!found) return GONE;
  if (CUTTING.has(app)) return notCut("cutting");
  CUTTING.add(app);
  const wait = startWait(desk, desk.waits.cut);
  const work = heldCut(desk, spot, found, part).finally(() => { CUTTING.delete(app); });
  const outcome = await Promise.race([work, wait.aborted.then(() => null)]);
  wait.end();
  if (outcome === null && wait.isLate() && !desk.isStopped()) {
    followLate(desk, spot, work);
    return { ok: true, state: "late" };
  }
  // The session ended or the caller gave the call up: the cut ends with it (its signal), and nothing was changed.
  if (outcome === null || (!outcome.ok && outcome.reason === "busy")) return refuse(desk);
  if (outcome.ok) desk.act = "cut";
  return outcome;
}
