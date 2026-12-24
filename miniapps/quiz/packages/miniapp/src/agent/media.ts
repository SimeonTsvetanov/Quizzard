// The app's side of `set_media` and `find_free_media` (agents media SPEC §5–6): a question asks for a file, has its free
// clip fetched or its clip taken off — at once and with Undo, in the open quiz or a stored one, never over a game; the cut
// is media-cut.ts. The free clips a new quiz names are fetched after its call was answered. The heavy parts (Mediabunny,
// the fetching) load with the first call that needs them; the search does not (free-lookup.ts): loaded by itself it would cut
// the quiz core in two chunks, and every first open would pay for that (media PLAN fence 1).
import { type Question, editQuestion, findQuestion, setQuestionKind } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, clearWanted, setWanted, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { MediaRefused, MediaSearchOutcome, MediaSetOutcome, MediaSpot, StoredQuiz, WorkspaceMedia, WriteOutcome } from "@simeonts/quizzard-quiz-agent-tools";
import { SourceUnreachable } from "../screens/ai/pictures/net.ts";
import { SLOTS } from "../screens/file-slot.ts";
import { tellChecklist } from "../wanted/lists.ts";
import { offerClipUndo } from "../wanted/clip-undo.ts";
import type { FreeResult } from "../wanted/free.ts";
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
  if (waitsForFree(desk, stored)) (await import("../wanted/queue.ts")).queueOf(app).fetchAll(stored.quiz, desk.signal);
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

/** What became of a free clip, in the tools' words. */
async function setOutcome(desk: Desk, spot: MediaSpot, result: FreeResult): Promise<MediaSetOutcome> {
  if (result.ok) {
    const { entry, note, isFirstMinute } = result;
    desk.act = "free";
    return { ok: true, state: "filled", entry, note, isFirstMinute };
  }
  const { reason } = result;
  if (reason === "gone" && !(await foundAt(desk, spot))) return GONE;
  // The person filled the place or asked for something else meanwhile, or the session ended.
  if (reason === "gone" || reason === "changed" || reason === "stopped") return refuse(desk);
  return { ok: true, state: "missed", reason };
}

/** Fetches the clip a place just began to wait for; a slow one goes on after the call (SPEC §5a). */
async function fetchNow(desk: Desk, spot: MediaSpot, before: Question): Promise<MediaSetOutcome> {
  const { queueOf } = await import("../wanted/queue.ts");
  const wait = startWait(desk, desk.waits.pictures);
  const result = await Promise.race([queueOf(desk.app).fetchNext(spot, desk.signal, before), wait.aborted.then(() => null)]);
  wait.end();
  if (result !== null) return setOutcome(desk, spot, result);
  return wait.isLate() ? { ok: true, state: "missed", reason: "slow" } : refuse(desk);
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
  await offerLostUndo(desk, spot, found);
  return wanted.free ? fetchNow(desk, spot, found.question) : { ok: true, state: "asked" };
}

/** A question that now asks for a clip shows its picture, or its film, no longer: Undo gives it back. */
async function offerLostUndo(desk: Desk, spot: MediaSpot, { question, entry }: Found): Promise<void> {
  const { app } = desk;
  const now = await storedQuiz(desk, spot.quizId);
  const stays = now && findQuestion(now.quiz, spot.questionId)?.question[SLOTS[spot.place].field] !== undefined;
  if (!entry || stays !== false) return;
  await offerClipUndo(shelfOf(app, spot.quizId), { before: question, place: spot.place, now: null, message: app.t(`media.removed.${entry.type}`) }, desk.keeper);
}

/** `WorkspaceMedia.remove`: a question that lost its own clip is a text question again. */
async function remove(desk: Desk, spot: MediaSpot): Promise<{ readonly ok: true } | MediaRefused> {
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
  await offerClipUndo(shelfOf(app, quizId), { before: found.question, place, now: null, message }, desk.keeper);
  return { ok: true };
}

/** `WorkspaceMedia.search`: one request to Wikimedia Commons, and to nobody else (media PLAN fence 5). */
async function search(desk: Desk, query: string, type: "audio" | "video"): Promise<MediaSearchOutcome> {
  const wait = startWait(desk, desk.waits.pictures);
  try {
    return { ok: true, files: await searchClips(query, type, wait.signal) };
  } catch (error) {
    return { ok: false, reason: error instanceof SourceUnreachable ? error.reason : "busy" };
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
