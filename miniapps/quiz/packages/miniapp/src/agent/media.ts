// The app's side of `set_media` and `find_free_media` (agents media SPEC §5–6): a question asks for a file, has its free
// clip fetched or its clip taken off — at once and with Undo, in the open quiz or a stored one, never over a game; the cut
// is media-cut.ts. The free clips a new quiz names are fetched after its call was answered. The heavy parts (Mediabunny,
// the fetching) load with the first call that needs them; the search does not (free-lookup.ts): loaded by itself it would cut
// the quiz core in two chunks, and every first open would pay for that (media PLAN fence 1).
import { type MediaEntry, type Question, editQuestion, findQuestion, setQuestionKind } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, clearWanted, setWanted, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { MediaRefused, MediaSearchOutcome, MediaSetOutcome, MediaSpot, StoredQuiz, TakenBack, WorkspaceMedia, WriteOutcome } from "@simeonts/quizzard-quiz-agent-tools";
import { SourceUnreachable } from "../screens/ai/pictures/net.ts";
import { SLOTS } from "../screens/file-slot.ts";
import { tellChecklist } from "../wanted/lists.ts";
import { offerClipUndo } from "../wanted/clip-undo.ts";
import type { QueueResult } from "../wanted/queue.ts";
import { searchClips } from "../wanted/free-lookup.ts";
import { shelfOf } from "../wanted/shelf.ts";
import { type Desk, refuse, startWait, storedQuiz } from "./desk.ts";
import { cut } from "./media-cut.ts";
import { type Found, GONE, foundAt, isClosed } from "./media-spot.ts";
import { replaceQuiz } from "./write.ts";

/** What a write that did not happen means for a clip; no pictures are in it, so the reasons about them do not come up. */
function refusedAs(desk: Desk, reason: Extract<WriteOutcome, { readonly ok: false }>["reason"]): MediaRefused {
  return reason === "gone" || reason === "space" ? { ok: false, reason } : refuse(desk);
}

/** The free clips a quiz still waits for: named, and not found out to be the person's to add. */
const waitsForFree = (desk: Desk, { quiz }: StoredQuiz): boolean => wantedFiles(quiz, desk.app.env.registries).some(({ wanted }) => wanted.free && wanted.freeState === undefined);

/** After a change: the quiz's own list of files is told, and the free clips it names are fetched one after another. */
async function follow(desk: Desk, quizId: string): Promise<void> {
  const { app } = desk;
  const stored = await storedQuiz(desk, quizId);
  if (!stored || desk.isStopped()) return;
  tellChecklist(app, quizId);
  // As every drawing of the quiz does: a clip that could not be had a moment ago rests, and no assistant's change
  // makes the device download it again before its rest is over.
  if (waitsForFree(desk, stored)) (await import("../wanted/queue.ts")).queueOf(app).resume(stored.quiz, desk.signal);
}

/**
 * A quiz as a tool reads it, with how the free clips it names stand in this visit — what the quiz itself does not
 * hold: one that waits to be tried again, or for the person's yes, is not "being fetched".
 * @param desk - the workspace
 * @param stored - the quiz as it is now
 */
export async function withWaits(desk: Desk, stored: StoredQuiz): Promise<StoredQuiz> {
  const { app } = desk;
  const spots = wantedFiles(stored.quiz, app.env.registries).filter(({ wanted }) => wanted.free && wanted.freeState === undefined);
  if (spots.length === 0) return stored;
  try {
    const queue = (await import("../wanted/queue.ts")).queueOf(app);
    const waits = spots.flatMap(({ questionId, place }) => {
      const wait = queue.stateOf({ quizId: stored.quiz.id, questionId, place });
      return wait === null ? [] : [[`${questionId}:${place}`, wait] as const];
    });
    return waits.length === 0 ? stored : { ...stored, clipWaits: Object.fromEntries(waits) };
  } catch (error) {
    // A part of the app that cannot be loaded now, offline: nothing is fetched either.
    console.error("Quizmage: the free clips' queue could not be loaded", error);
    return { ...stored, clipWaits: Object.fromEntries(spots.map(({ questionId, place }) => [`${questionId}:${place}`, "offline"])) };
  }
}

/**
 * After a tool wrote a quiz: its free clips are fetched, and the call is answered without waiting for them (SPEC §5a).
 * @param desk - the workspace
 * @param quizId - the quiz
 * @param written - the write
 */
export async function fetchClips(desk: Desk, quizId: string, written: Promise<WriteOutcome>): Promise<WriteOutcome> {
  const outcome = await written;
  // A part of the app that cannot be loaded now, offline: the quiz waits for its clips and asks again when it is opened.
  if (outcome.ok) void follow(desk, quizId).catch((error: unknown) => { console.error("Quizmage: the free clips could not be fetched", error); });
  return outcome;
}

/**
 * What became of a free clip, in the tools' words. The question waits for it by now — that was written before the
 * fetch began — so whatever went wrong since, the answer is never that nothing was changed.
 */
async function setOutcome(desk: Desk, spot: MediaSpot, result: QueueResult): Promise<MediaSetOutcome> {
  if (result.ok) {
    const { entry, note, isFirstMinute, undo } = result;
    desk.act = "free";
    return { ok: true, state: "filled", entry, note, isFirstMinute, ...undo };
  }
  const { reason } = result;
  // Only a question that is no longer there waits for nothing.
  if (reason === "gone") return (await foundAt(desk, spot)) ? { ok: true, state: "missed", reason: "changed" } : GONE;
  return { ok: true, state: "missed", reason, ...("seconds" in result ? { seconds: result.seconds } : {}) };
}

/** Fetches the clip a place just began to wait for; a slow one goes on after the call (SPEC §5a). */
async function fetchNow(desk: Desk, spot: MediaSpot, before: Question): Promise<MediaSetOutcome> {
  const wait = startWait(desk, desk.waits.pictures);
  try {
    const { queueOf } = await import("../wanted/queue.ts");
    const result = await Promise.race([queueOf(desk.app).fetchNext(spot, desk.signal, before, desk.keepUndo), wait.aborted.then(() => null)]);
    if (result !== null) return await setOutcome(desk, spot, result);
    // The session ended or the caller gave the call up: the question waits all the same.
    return { ok: true, state: "missed", reason: wait.isLate() ? "slow" : "stopped" };
  } catch (error) {
    // Kept for the reports from phones: a part of the app that could not be loaded, a storage that could not be read.
    console.error("Quizmage: a free clip could not be fetched for an assistant", error);
    return { ok: true, state: "missed", reason: "failed" };
  } finally {
    wait.end();
  }
}

/** `WorkspaceMedia.set`. */
async function set(desk: Desk, spot: MediaSpot, wanted: WantedFile): Promise<MediaSetOutcome> {
  if (isClosed(desk)) return refuse(desk);
  const found = await foundAt(desk, spot);
  if (!found) return GONE;
  const { quizId, questionId, place } = spot;
  const next = setWanted(found.stored.quiz, questionId, place, wanted, desk.app.env);
  if (next === found.stored.quiz) return refuse(desk);
  const written = await replaceQuiz(desk, next, []);
  if (!written.ok) return refusedAs(desk, written.reason);
  desk.act = "asked";
  tellChecklist(desk.app, quizId);
  // From here on the question waits: nothing below may answer that nothing was changed.
  const lost = await offerLostUndo(desk, spot, found).catch((error: unknown) => {
    console.error("Quizmage: the Undo of a file that was taken off could not be offered", error);
    return {};
  });
  const outcome: MediaSetOutcome = wanted.free ? await fetchNow(desk, spot, found.question) : { ok: true, state: "asked" };
  return outcome.ok && outcome.state !== "filled" ? { ...outcome, ...lost } : outcome;
}

/**
 * A question that now asks for a clip shows its picture, or its film, no longer: Undo gives it back.
 * @returns what was taken off and whether it can come back, for the answer; empty when nothing was
 */
async function offerLostUndo(desk: Desk, spot: MediaSpot, { question, entry }: Found): Promise<{ readonly lost?: MediaEntry["type"] } & TakenBack> {
  const { app } = desk;
  const now = await storedQuiz(desk, spot.quizId);
  const stays = now && findQuestion(now.quiz, spot.questionId)?.question[SLOTS[spot.place].field] !== undefined;
  if (!entry || stays !== false) return {};
  const undo = await offerClipUndo(shelfOf(app, spot.quizId), { before: question, place: spot.place, now: null, message: app.t(`media.removed.${entry.type}`) }, { keeper: desk.keeper, keep: desk.keepUndo });
  return { lost: entry.type, ...undo };
}

/** `WorkspaceMedia.remove`: a question that lost its own clip is a text question again. */
async function remove(desk: Desk, spot: MediaSpot): Promise<({ readonly ok: true } & TakenBack) | MediaRefused> {
  if (isClosed(desk)) return refuse(desk);
  const found = await foundAt(desk, spot);
  if (!found) return GONE;
  const { app } = desk;
  const { quizId, questionId, place } = spot;
  const bare = clearWanted(editQuestion(found.stored.quiz, questionId, place === "answer" ? { answerMedia: null } : { media: null }), questionId, place);
  const written = await replaceQuiz(desk, place === "answer" ? bare : setQuestionKind(bare, questionId, "text", app.env), []);
  if (!written.ok) return refusedAs(desk, written.reason);
  if (found.entry) desk.act = "off";
  tellChecklist(app, quizId);
  const message = found.entry ? app.t(`media.removed.${found.entry.type}`) : (await import("../i18n/wanted.ts")).WANTED_WORDS[app.lang].noLongerWanted;
  const undo = await offerClipUndo(shelfOf(app, quizId), { before: found.question, place, now: null, message }, { keeper: desk.keeper, keep: desk.keepUndo });
  return { ok: true, ...undo };
}

/** `WorkspaceMedia.search`: one request to Wikimedia Commons, and to nobody else (media PLAN fence 5). */
async function search(desk: Desk, query: string, type: "audio" | "video"): Promise<MediaSearchOutcome> {
  const wait = startWait(desk, desk.waits.pictures);
  try {
    return { ok: true, files: await searchClips(query, type, wait.signal) };
  } catch (error) {
    if (error instanceof SourceUnreachable) return { ok: false, reason: error.reason };
    // The call's own time ran out, or it was given up: not Wikimedia's word.
    if (wait.signal.aborted) return { ok: false, reason: wait.isLate() ? "slow" : "failed" };
    // Kept for the reports: an answer of a shape nobody foresaw, a part of the app that broke.
    console.error("Quizmage: a search for free clips failed", error);
    return { ok: false, reason: "failed" };
  } finally {
    wait.end();
  }
}

/**
 * The media side of a session's workspace.
 * @param desk - the workspace
 */
export function mediaOf(desk: Desk): WorkspaceMedia {
  return {
    set: (spot, wanted) => set(desk, spot, wanted),
    cut: (spot, part) => cut(desk, spot, part),
    remove: (spot) => remove(desk, spot),
    search: (query, type) => search(desk, query, type),
  };
}
