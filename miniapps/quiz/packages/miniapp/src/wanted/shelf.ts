// A quiz whose files are changed from outside its own screens (agents media SPEC §6): by the queue of free clips and by an
// assistant. It may be open or only stored, and that may change while a clip is on its way, so every change is an edit of
// the quiz as it is at that moment: in the screen's state when it is open, in the store when it is not. Never over a game.
import { type MediaEntry, type Question, type Quiz, findQuestion, mediaUses, usedMediaBytes, usedMediaIds, withMedia } from "@simeonts/quizzard-quiz-core";
import type { WantedPlace } from "@simeonts/quizzard-quiz-core/wanted";
import { inTurn } from "../app/in-turn.ts";
import type { App } from "../app/state.ts";
import type { RefusalReason } from "../media/import.ts";
import { SLOTS, askToKeep } from "../screens/file-slot.ts";
import { hasRoomFor } from "../storage/space.ts";
import type { StoredQuiz } from "../storage/store.ts";
import { afterGame } from "./calm.ts";

/** A media file and its bytes. */
export interface StoredFile {
  readonly entry: MediaEntry;
  readonly blob: Blob;
}

/** One quiz of the library, open or not. */
export interface Shelf {
  readonly app: App;
  readonly quizId: string;
  /**
   * The quiz as it is now; `null` when it is gone.
   * @throws when the device's storage could not be read: that says nothing of whether the quiz is there
   */
  read(): Promise<StoredQuiz | null>;
  /**
   * Changes it, after the game on the stage has ended.
   * @param change - the edit; it may run twice on two states of the quiz, and gives the same quiz when it has nothing to do
   * @param file - a file the quiz has after it
   * @returns the quiz just before; `null` when nothing was changed
   */
  edit(change: (quiz: Quiz) => Quiz, file?: StoredFile): Promise<Quiz | null>;
}

/** The quiz when it is the open one; a sample being played is not one of the person's quizzes. */
function openHere(app: App, quizId: string): StoredQuiz | null {
  return app.route.screen !== "sample" && app.current?.quiz.id === quizId ? app.current : null;
}

/** Changes the open quiz, in one step with the reading. */
function changeHere(app: App, now: StoredQuiz, change: (quiz: Quiz) => Quiz, file: StoredFile | undefined): Quiz | null {
  const next = change(now.quiz);
  if (next === now.quiz) return null;
  if (file) app.media.add(file.entry.id, file.blob);
  app.change(next, file && withMedia(now.media, file.entry));
  return now.quiz;
}

/** Reads the quiz from the screen or, when it is not open, from the store. */
async function read(app: App, quizId: string): Promise<StoredQuiz | null> {
  const here = openHere(app, quizId);
  if (here) return here;
  await app.saver.flush().catch(() => undefined); // because one closed a moment ago may still wait to be written
  // Not caught: a store that cannot be read is no quiz that was deleted, and whoever asked must not take it for one.
  const loaded = await app.store.get(quizId);
  return openHere(app, quizId) ?? (loaded.ok ? { quiz: loaded.quiz, media: loaded.media } : null);
}

/** Changes the quiz where it is: {@link Shelf.edit}. */
async function edit({ app, quizId }: Pick<Shelf, "app" | "quizId">, change: (quiz: Quiz) => Quiz, file: StoredFile | undefined): Promise<Quiz | null> {
  if (!(await afterGame(app))) return null;
  await app.shown(); // a move to another screen lands first: then it is known which quiz is open
  const here = openHere(app, quizId);
  if (here) return changeHere(app, here, change, file);
  return inTurn(app, async () => {
    const stored = await read(app, quizId);
    const now = openHere(app, quizId);
    if (now) return changeHere(app, now, change, file);
    const next = stored && change(stored.quiz);
    if (!stored || !next || next === stored.quiz) return null;
    await app.store.put(next, file ? withMedia(stored.media, file.entry) : stored.media);
    app.context.storage.notifySaved();
    await app.shown();
    // Opened in the moment of the write: the screen has the quiz from before it, and would save that one over this.
    const opened = openHere(app, quizId);
    if (opened) changeHere(app, opened, change, file);
    return stored.quiz;
  });
}

/**
 * A quiz of the library to change from outside its screens.
 * @param app - the mounted creator
 * @param quizId - the quiz
 */
export function shelfOf(app: App, quizId: string): Shelf {
  return { app, quizId, read: () => read(app, quizId), edit: (change, file) => edit({ app, quizId }, change, file) };
}

/** A clip on its way into a question's place. */
export interface ClipIn {
  readonly questionId: string;
  readonly place: WantedPlace;
  readonly file: File;
  readonly type: "audio" | "video";
  /** What is known of it besides itself: what it was cut from, whose it is. */
  readonly known: Pick<MediaEntry, "source" | "credit" | "attribution">;
  /** Points the question at the stored clip; the same quiz when it no longer should. */
  readonly point: (quiz: Quiz, mediaId: string) => Quiz;
}

/** Why a clip was not taken: the usual check's reasons, or the device's storage broke for another reason than being full. */
export type ClipRefusal = RefusalReason | "failed";

/** How it went: the new entry and the question just before; or why not — with no reason when the quiz or the question moved on. */
export type ClipTaken = { readonly ok: true; readonly entry: MediaEntry; readonly before: Question } | { readonly ok: false; readonly reason?: ClipRefusal };

const MOVED_ON: ClipTaken = { ok: false };

/** What a write that failed means: only the browser's own "quota exceeded" says that the device is full. */
function afterError(error: unknown): ClipTaken {
  if (error instanceof DOMException && error.name === "QuotaExceededError") return { ok: false, reason: "no-space" };
  // Kept for the reports from phones: anything else is not "no space", and nobody would learn what it was.
  console.error("Quizmage: a clip could not be stored", error);
  return { ok: false, reason: "failed" };
}

/** Whether a question of the quiz points at a file now; taken as "yes" when the device cannot say. */
async function isUsed(shelf: Shelf, id: string): Promise<boolean> {
  try {
    const now = await shelf.read();
    return now !== null && usedMediaIds(now.quiz).has(id);
  } catch {
    return true; // because a file somebody may point at is never deleted: the quiz's next opening clears what nobody uses
  }
}

/** The bytes the quiz's files take without the one that is replaced — unless another question plays it too. */
function bytesKept({ quiz, media }: StoredQuiz, { questionId, place }: ClipIn): number {
  const id = findQuestion(quiz, questionId)?.question[SLOTS[place].field]?.id;
  const old = media.find((entry) => entry.id === id);
  return usedMediaBytes(quiz, media) - (old && mediaUses(quiz, old.id) <= 1 ? old.bytes : 0);
}

/** Stores the clip and points the question at it; one nobody points at goes again. */
async function keep(shelf: Shelf, clip: ClipIn, file: StoredFile, asIs: Question): Promise<ClipTaken> {
  const { app, quizId } = shelf;
  const { entry, blob } = file;
  const wasOpen = openHere(app, quizId) !== null;
  const forget = (): Promise<void> => app.store.deleteMedia(quizId, [entry.id]).catch(() => undefined);
  try {
    await app.store.putMedia(quizId, entry.id, blob);
  } catch (error) {
    await forget();
    return afterError(error);
  }
  let before: Quiz | null;
  try {
    before = await shelf.edit((quiz) => clip.point(quiz, entry.id), file);
  } catch (error) {
    const refusal = afterError(error);
    // The write may have landed before it broke: a file the quiz points at by now stays, whatever went wrong after.
    if (await isUsed(shelf, entry.id)) return { ok: true, entry, before: asIs };
    await forget();
    return refusal;
  }
  const question = before && findQuestion(before, clip.questionId)?.question;
  if (!question) {
    await forget();
    return MOVED_ON;
  }
  // Opened while the clip went in: the opening may have cleared it away as a file no question used yet (app/open-quiz.ts).
  if (!wasOpen && openHere(app, quizId)) await app.store.putMedia(quizId, entry.id, blob).catch((error: unknown) => { console.error("Quizmage: a clip could not be stored again", error); });
  askToKeep(app);
  return { ok: true, entry, before: question };
}

/**
 * Takes a clip into a question of a quiz that may not be open: the checks of a picked file (media/import.ts), the room on
 * the device, the storing, and only then the question's pointer to it. Nothing is drawn; a refused clip leaves nothing behind.
 * `no-space` only when the browser itself says the device is full; any other failure of its storage is `failed`.
 * @param shelf - the quiz
 * @param clip - the clip, its place and how the question is pointed at it
 */
export async function takeClip(shelf: Shelf, clip: ClipIn): Promise<ClipTaken> {
  const { app } = shelf;
  const stored = await shelf.read();
  if (!stored) return MOVED_ON;
  const { importMedia } = await import("../media/import.ts");
  const made = await importMedia(clip.file, { type: clip.type, usedBytes: bytesKept(stored, clip), id: app.env.ids(), hasRoomFor });
  if (!made.ok) return { ok: false, reason: made.reason };
  const now = app.signal.aborted ? null : await shelf.read();
  const asIs = now && findQuestion(now.quiz, clip.questionId)?.question;
  if (!asIs) return MOVED_ON;
  return keep(shelf, clip, { entry: { ...made.entry, ...clip.known }, blob: made.blob }, asIs);
}
