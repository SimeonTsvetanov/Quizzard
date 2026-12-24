// A quiz whose files are changed from outside its own screens (agents media SPEC §6): by the queue of free clips and by an
// assistant. It may be open or only stored, and that may change while a clip is on its way, so every change is an edit of
// the quiz as it is at that moment: in the screen's state when it is open, in the store when it is not. Never over a game.
import { type MediaEntry, type Question, type Quiz, findQuestion, mediaUses, usedMediaBytes, withMedia } from "@simeonts/quizzard-quiz-core";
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
  /** The quiz as it is now; `null` when it is gone. */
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
  const loaded = await app.store.get(quizId).catch(() => ({ ok: false as const }));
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
  readonly known: Pick<MediaEntry, "source" | "credit">;
  /** Points the question at the stored clip; the same quiz when it no longer should. */
  readonly point: (quiz: Quiz, mediaId: string) => Quiz;
}

/** How it went: the new entry and the question just before; or why not — with no reason when the quiz or the question moved on. */
export type ClipTaken = { readonly ok: true; readonly entry: MediaEntry; readonly before: Question } | { readonly ok: false; readonly reason?: RefusalReason };

const MOVED_ON: ClipTaken = { ok: false };
const NO_SPACE: ClipTaken = { ok: false, reason: "no-space" };

/** The bytes the quiz's files take without the one that is replaced — unless another question plays it too. */
function bytesKept({ quiz, media }: StoredQuiz, { questionId, place }: ClipIn): number {
  const id = findQuestion(quiz, questionId)?.question[SLOTS[place].field]?.id;
  const old = media.find((entry) => entry.id === id);
  return usedMediaBytes(quiz, media) - (old && mediaUses(quiz, old.id) <= 1 ? old.bytes : 0);
}

/** Stores the clip and points the question at it; one nobody points at goes again. */
async function keep(shelf: Shelf, clip: ClipIn, file: StoredFile): Promise<ClipTaken> {
  const { app, quizId } = shelf;
  const { entry, blob } = file;
  const wasOpen = openHere(app, quizId) !== null;
  try {
    await app.store.putMedia(quizId, entry.id, blob);
    const before = await shelf.edit((quiz) => clip.point(quiz, entry.id), file);
    const question = before && findQuestion(before, clip.questionId)?.question;
    if (question) {
      // Opened while the clip went in: the opening may have cleared it away as a file no question used yet (app/open-quiz.ts).
      if (!wasOpen && openHere(app, quizId)) await app.store.putMedia(quizId, entry.id, blob);
      askToKeep(app);
      return { ok: true, entry, before: question };
    }
  } catch {
    await app.store.deleteMedia(quizId, [entry.id]).catch(() => undefined);
    return NO_SPACE;
  }
  await app.store.deleteMedia(quizId, [entry.id]).catch(() => undefined);
  return MOVED_ON;
}

/**
 * Takes a clip into a question of a quiz that may not be open: the checks of a picked file (media/import.ts), the room on
 * the device, the storing, and only then the question's pointer to it. Nothing is drawn; a refused clip leaves nothing behind.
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
  if (!now || !findQuestion(now.quiz, clip.questionId)) return MOVED_ON;
  return keep(shelf, clip, { entry: { ...made.entry, ...clip.known }, blob: made.blob });
}
