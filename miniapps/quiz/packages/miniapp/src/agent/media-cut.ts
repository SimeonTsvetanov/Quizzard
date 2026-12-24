// An assistant's cut of the clip a question has (agents media SPEC §5a, §6): the stored file is cut as the picked ones are
// (wanted/part.ts) and the piece takes its place, with what it is a part of, its credit and an Undo. No window, and never
// over a game; the file itself stays on the device (media PLAN fence 4).
import { changeQuestion, clockText } from "@simeonts/quizzard-quiz-core";
import type { MediaCutOutcome, MediaSpot, WorkspaceMedia } from "@simeonts/quizzard-quiz-agent-tools";
import { updateHold } from "../dom/update-hold.ts";
import { withinSource } from "../media/cut/made.ts";
import type { RefusalReason } from "../media/import.ts";
import { SLOTS } from "../screens/file-slot.ts";
import { offerClipUndo, storedFile } from "../wanted/clip-undo.ts";
import type { PartFailure } from "../wanted/part.ts";
import { showChanged } from "../wanted/redraw.ts";
import { shelfOf, takeClip } from "../wanted/shelf.ts";
import { type Desk, refuse, startWait } from "./desk.ts";
import { type Found, GONE, foundAt, isClosed } from "./media-spot.ts";

type CutRefusal = Extract<MediaCutOutcome, { readonly ok: false }>;
/** The part to keep, in seconds of the clip. */
type Part = Parameters<WorkspaceMedia["cut"]>[1];

/** What a part that could not be made means for the tool. */
const AFTER_PART: Readonly<Record<PartFailure, CutRefusal["reason"]>> = { "too-short": "too-short", "too-big": "too-big", failed: "failed", stopped: "busy" };
/** What a refusal of the usual check means for the tool. */
const AFTER_CHECK: Readonly<Record<RefusalReason, CutRefusal["reason"]>> = { "too-big": "too-big", "quiz-full": "space", "no-space": "space", format: "failed", unplayable: "failed" };

const notCut = (reason: CutRefusal["reason"]): CutRefusal => ({ ok: false, reason });

/** Cuts the clip and puts the piece in its place, while the question still has that clip. */
async function cutClip(desk: Desk, spot: MediaSpot, { entry }: Found, part: Part): Promise<MediaCutOutcome> {
  const { app } = desk;
  const { quizId, questionId, place } = spot;
  const shelf = shelfOf(app, quizId);
  if (!entry || entry.type === "image") return GONE;
  const file = await storedFile(shelf, entry);
  if (!file) return notCut("failed");
  const signal = AbortSignal.any([app.signal, desk.signal]);
  const { cutPart } = await import("../wanted/part.ts");
  const made = await cutPart({ file: new File([file.blob], entry.name, { type: entry.mime }), type: entry.type, signal, ...part });
  if (!made.ok) return notCut(AFTER_PART[made.reason]);
  if (made.note === "whole") return notCut("cannot-cut");
  if (!made.source) return { ok: true, state: "cut", entry }; // the part is all there is of the clip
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
  await offerClipUndo(shelf, { before: taken.before, place, now: taken.entry.id, message }, desk.keeper);
  return { ok: true, state: "cut", entry: taken.entry };
}

/** The cut with the app's updates held off, however long it takes; whatever breaks is an answer. */
async function heldCut(desk: Desk, spot: MediaSpot, found: Found, part: Part): Promise<MediaCutOutcome> {
  const release = updateHold(desk.app.context)();
  try {
    return await cutClip(desk, spot, found, part);
  } catch (error) {
    // Kept for the reports from phones: the answer alone does not say what broke.
    console.error("Quizmage: an assistant's cut failed", error);
    return notCut("failed");
  } finally {
    release();
  }
}

/**
 * `WorkspaceMedia.cut`: a cut that takes long goes on under the session's signal after its call was answered.
 * @param desk - the workspace
 * @param spot - the place of the clip
 * @param part - the part to keep, in seconds of the clip
 */
export async function cut(desk: Desk, spot: MediaSpot, part: Part): Promise<MediaCutOutcome> {
  if (isClosed(desk)) return refuse(desk);
  const found = await foundAt(desk, spot);
  if (!found) return GONE;
  const wait = startWait(desk, desk.waits.cut);
  const work = heldCut(desk, spot, found, part);
  const outcome = await Promise.race([work, wait.aborted.then(() => null)]);
  wait.end();
  if (outcome === null && !desk.isStopped()) {
    // Nobody waits for this answer any more: the person is told when the cut they never saw asked for did not work.
    void work.then((late) => {
      if (!late.ok && late.reason !== "busy" && late.reason !== "changed" && !desk.app.signal.aborted) desk.app.context.shell.toast(desk.app.t("cut.failed"), { tone: "error" });
    });
    return { ok: true, state: "late" };
  }
  if (outcome === null || (!outcome.ok && outcome.reason === "busy")) return refuse(desk);
  if (outcome.ok) desk.act = "cut";
  return outcome;
}
