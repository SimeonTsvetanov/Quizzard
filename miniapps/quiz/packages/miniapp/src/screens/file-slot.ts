// A question's places for a file and the one way a file gets into them (SPEC F7, §3.5): the checks and the preparation
// (media/import.ts, loaded with the first file), the room on the device, the storing, and only then the question's
// pointer to it — a refused file leaves nothing behind (AC5), and neither does one whose question moved on while it was
// read. The editor's pickers (editor-files.ts) and the files a quiz waits for (wanted/fill.ts) both go through here.
import { type MediaEntry, type MediaType, type Question, type Quiz, changeQuestion, editQuestion, findQuestion, mediaUses, usedMediaBytes, withMedia, without } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import type { RefusalReason } from "../media/import.ts";
import { refusalText } from "../media/refusal-text.ts";
import { hasRoomFor, keepOnDevice } from "../storage/space.ts";

/** Which of a question's files: its own (what the kind shows), the file shown with its answer, or the music under it. */
export type FileSlot = "question" | "answer" | "music";

/** Where each slot keeps its file on the question, and the form part that gets the focus after a change. */
export const SLOTS = {
  question: { field: "media", focus: '[data-focus="media"]' },
  answer: { field: "answerMedia", focus: '[data-focus="answer-media"]' },
  music: { field: "music", focus: '[data-focus="music-media"]' },
} as const;

/** A file on its way into a slot. */
export interface Taking {
  readonly app: App;
  readonly questionId: string;
  readonly slot: FileSlot;
  readonly file: File;
  readonly type: MediaType;
  /** What is known of the file besides itself: what it was cut from, whose it is. */
  readonly known?: Pick<MediaEntry, "source" | "credit" | "attribution">;
  /** Points the question at the stored file, in the quiz as it is by then; the same quiz when it no longer should. */
  readonly point: (quiz: Quiz, mediaId: string) => Quiz;
}

/** How it went: the new entry and the question as it was just before; or why not, in words and, when the file itself is why, by its reason — `null` when the quiz or the question moved on meanwhile. */
export type Taken =
  | { readonly ok: true; readonly entry: MediaEntry; readonly before: Question }
  | { readonly ok: false; readonly refusal: string | null; readonly reason?: RefusalReason };

/**
 * With the first media file the browser is asked, once, to keep this site's storage (SPEC §3.5).
 * @param app - the mounted creator
 */
export function askToKeep(app: App): void {
  if (app.view.hasAskedToKeep) return;
  app.view.hasAskedToKeep = true;
  app.context.storage.notifySaved();
  void keepOnDevice();
}

/** The question a file is on its way to, while the creator is on and its quiz is the open one. */
function target({ app, questionId }: Taking, quizId: string): Question | undefined {
  const now = app.current;
  return !app.signal.aborted && now?.quiz.id === quizId ? findQuestion(now.quiz, questionId)?.question : undefined;
}

/** Points the question at a file just stored; the question as it was, or `null` when nothing was changed. */
function attach(taking: Taking, quizId: string, entry: MediaEntry, blob: Blob): Question | null {
  const { app, point } = taking;
  const now = app.current;
  const before = target(taking, quizId);
  if (!now || !before) return null;
  const next = point(now.quiz, entry.id);
  if (next === now.quiz) return null;
  app.media.add(entry.id, blob);
  askToKeep(app);
  app.change(next, withMedia(now.media, entry));
  return before;
}

/** The bytes of media the quiz would keep: the file being replaced no longer counts — unless another question shows it too. */
function bytesKept(app: App, { questionId, slot }: Taking): number {
  const now = app.current;
  if (!now) return 0;
  const id = findQuestion(now.quiz, questionId)?.question[SLOTS[slot].field]?.id;
  const old = now.media.find((entry) => entry.id === id);
  return usedMediaBytes(now.quiz, now.media) - (old && mediaUses(now.quiz, old.id) <= 1 ? old.bytes : 0);
}

/**
 * Checks a file, prepares it, stores it and points the question at it. Nothing is drawn: that is the caller's.
 * @param taking - the file, its place, and how the question is pointed at it
 */
export async function takeFile(taking: Taking): Promise<Taken> {
  const { app, file, type, known } = taking;
  const quizId = app.current?.quiz.id;
  if (quizId === undefined) return { ok: false, refusal: app.t("media.failed") };
  const usedBytes = bytesKept(app, taking);
  const { importMedia } = await import("../media/import.ts");
  const result = await importMedia(file, { type, usedBytes, id: app.env.ids(), hasRoomFor });
  if (!result.ok) return { ok: false, refusal: refusalText(app.t, app.lang, result, usedBytes), reason: result.reason };
  const entry: MediaEntry = { ...result.entry, ...known };
  // Stopped, the question deleted or another quiz opened while the file was read: nothing is put on the device.
  if (!target(taking, quizId)) return { ok: false, refusal: null };
  try {
    await app.store.putMedia(quizId, entry.id, result.blob);
  } catch {
    return { ok: false, refusal: refusalText(app.t, app.lang, { reason: "no-space", type, name: file.name, bytes: result.blob.size, mime: entry.mime }, usedBytes), reason: "no-space" };
  }
  const before = attach(taking, quizId, entry, result.blob);
  if (before) return { ok: true, entry, before };
  // Nobody points at the stored file: it is taken off the device again (left over at worst: the quiz's next open sweeps unused files).
  await app.store.deleteMedia(quizId, [entry.id]).catch(() => undefined);
  return { ok: false, refusal: null };
}

/**
 * Undo of a change to one slot: gives the question the file it had there — or none — and the file it still waited for in
 * that place. The question's own slot gives its kind back too; every other edit made since stays.
 * @param before - the question as it was
 * @param slot - the slot that was changed
 * @param only - the id of the file the change put there, `null` when it left the slot empty: with it, the edit is made
 *   only while the slot is still as that change left it — whatever was put there since is a later choice, and stays
 * @returns the edit, for the quiz as it is by then; the same quiz when it changes nothing
 */
export function giveBack(before: Question, slot: FileSlot, only?: string | null): (quiz: Quiz) => Quiz {
  // The answer's file and the music are fields of their own: the question's kind and its own file are left as they are now.
  const restore: Readonly<Record<FileSlot, (quiz: Quiz) => Quiz>> = {
    question: (quiz) => changeQuestion(quiz, before.id, (question) => ({
      ...without(without(without(question, "media"), "data"), "wanted"),
      kind: before.kind,
      ...(before.media ? { media: before.media } : {}),
      ...(before.wanted ? { wanted: before.wanted } : {}),
      ...(before.data === undefined ? {} : { data: before.data }),
    })),
    answer: (quiz) => changeQuestion(quiz, before.id, (question) => ({
      ...without(without(question, "answerMedia"), "answerWanted"),
      ...(before.answerMedia ? { answerMedia: before.answerMedia } : {}),
      ...(before.answerWanted ? { answerWanted: before.answerWanted } : {}),
    })),
    music: (quiz) => editQuestion(quiz, before.id, { music: before.music ?? null }),
  };
  if (only === undefined) return restore[slot];
  return (quiz) => {
    const now = findQuestion(quiz, before.id)?.question;
    return now && (now[SLOTS[slot].field]?.id ?? null) === only ? restore[slot](quiz) : quiz;
  };
}
