// The changes of the assistant's workspace (workspace.ts): a tool's quiz put in the place of the one it read, a new
// quiz kept, a quiz deleted. The open quiz changes through `App.change` — the same saving a tap gets — and the
// screen follows (screen.ts); every other quiz is written to the store, always with the descriptions of its files.
// Pictures a tool names are fetched the way "Make a quiz with AI" fetches them and stored before the quiz that
// points at them; when one cannot be had, nothing is changed. A game on the stage is never touched.
import { type MediaEntry, type Quiz, findQuestion, isApart, usedMediaBytes, withMedia } from "@simeonts/quizzard-quiz-core";
import type { PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import type { StoredQuiz, WriteOutcome } from "@simeonts/quizzard-quiz-agent-tools";
import { inTurn } from "../app/in-turn.ts";
import type { App } from "../app/state.ts";
import type { PictureOutcome } from "../screens/ai/pictures.ts";
import { offerUndo, toLibrary, withQuestion, withRound } from "../screens/common.ts";
import { shownRoundName } from "../screens/round-name.ts";
import { type Desk, openQuiz, refreshLibrary, refuse, seen, startWait, storedQuiz } from "./desk.ts";
import { takeQuizUndos } from "./agent-kept.ts";
import { carryOver } from "./merge.ts";

/** How long the screen is waited for after a move to the library was asked of the history, in ms. */
const MOVE_WAIT_MS = 3_000;

const GONE: WriteOutcome = { ok: false, reason: "gone" };
const NO_SPACE: WriteOutcome = { ok: false, reason: "space" };

/** Fetched pictures. */
type Pictures = Extract<PictureOutcome, { readonly ok: true }>;

/** What became of fetching pictures, in the tools' words. */
export function fetchedOf(outcome: PictureOutcome): Pictures | Exclude<WriteOutcome, { readonly ok: true }> {
  // A source that answers "too many requests" and a fetch that was stopped are both "try again": busy.
  if (!outcome.ok) return { ok: false, reason: outcome.reason === "offline" || outcome.reason === "space" ? outcome.reason : "busy" };
  return outcome.issues.length > 0 ? { ok: false, reason: "pictures", issues: outcome.issues } : outcome;
}

/**
 * The pictures of a change, fetched; none when it names none. The fetch ends with the session, the creator and the
 * caller's own signal, and never lasts longer than the workspace's wait. A refusal is noted for the list.
 */
async function pictures(desk: Desk, list: readonly PendingPicture[], usedBytes: number): Promise<Pictures | Exclude<WriteOutcome, { readonly ok: true }>> {
  if (list.length === 0) return { ok: true, entries: [], files: new Map(), issues: [] };
  const wait = startWait(desk, desk.waits.pictures);
  const stopped: PictureOutcome = { ok: false, reason: "stopped" };
  // Raced with the wait: a fetch that does not end on its signal must not keep the call.
  const outcome = await Promise.race([desk.fetch(list, usedBytes, wait.signal, () => undefined).catch(() => stopped), wait.aborted.then(() => stopped)]);
  wait.end();
  const got = fetchedOf(outcome);
  if (got.ok) return got;
  if (got.reason === "busy" && wait.isLate()) return { ok: false, reason: "slow" };
  if (got.reason === "busy") desk.note = "busy";
  return got;
}

/** Stores fetched files of a quiz; `false` when the browser refused one. */
async function keepFiles(app: App, quizId: string, files: ReadonlyMap<string, Blob>): Promise<boolean> {
  try {
    for (const [id, blob] of files) await app.store.putMedia(quizId, id, blob);
    return true;
  } catch {
    return false;
  }
}

/** Takes the files of a change that was not kept out of the store again: no quiz points at them. */
async function dropFiles(app: App, quizId: string, files: ReadonlyMap<string, Blob>): Promise<void> {
  if (files.size > 0) await app.store.deleteMedia(quizId, [...files.keys()]).catch(() => undefined);
}

function withEntries(media: readonly MediaEntry[], entries: readonly MediaEntry[]): readonly MediaEntry[] {
  return entries.reduce<readonly MediaEntry[]>(withMedia, media);
}

/** One removed question or round: what the toast says, and how it is put back into the quiz as it is by then. */
interface Removal {
  readonly message: string;
  restore(quiz: Quiz): Quiz;
}

/** What a change removed, when that is exactly one round or one question — what a tap's Undo covers; `null` otherwise. */
function removalOf(app: App, before: Quiz, after: Quiz): Removal | null {
  const goneRounds = before.rounds.filter((round) => !after.rounds.some((one) => one.id === round.id));
  const [round] = goneRounds;
  if (round && goneRounds.length === 1 && after.rounds.length === before.rounds.length - 1) {
    const message = isApart(round, app.env.registries.rounds) ? app.t("tiebreak.removed") : app.t("round.deleted", { name: shownRoundName(app, before, round) });
    return { message, restore: (later) => withRound(later, round, before.rounds.indexOf(round)) };
  }
  const count = (quiz: Quiz): number => quiz.rounds.reduce((sum, one) => sum + one.questions.length, 0);
  const gone = before.rounds.flatMap((one) => one.questions.map((question, index) => ({ round: one, question, index }))).filter(({ question }) => !findQuestion(after, question.id));
  const [only] = gone;
  if (!only || goneRounds.length > 0 || gone.length !== 1 || count(after) !== count(before) - 1) return null;
  return { message: app.t("question.deleted", { n: only.index + 1 }), restore: (later) => withQuestion(later, only.round.id, only.question, only.index) };
}

/**
 * After a tool removed one question or one round of the open quiz: the Undo a tap would get (screens/question-moves.ts,
 * round-moves.ts).
 * @param app - the mounted creator
 * @param before - the quiz before the change
 * @param after - the quiz after it
 * @param redraw - shows the quiz again once the removed thing is back
 */
export function offerRemovalUndo(app: App, before: Quiz, after: Quiz, redraw: () => void): void {
  const removal = removalOf(app, before, after);
  if (removal) offerUndo(app, removal.message, (quiz) => removal.restore(quiz), redraw);
}

/** Puts a removed question or round back into a quiz that was not open when it went: on the screen when the quiz is open by now, in the store otherwise. */
async function putBack(desk: Desk, quizId: string, removal: Removal): Promise<void> {
  const { app, keeper } = desk;
  if (app.signal.aborted) return;
  const now = await storedQuiz(desk, quizId);
  await app.shown();
  if (!now) return;
  const open = openQuiz(desk);
  if (open?.quiz.id === quizId) {
    if (keeper.isPlaying()) return;
    app.change(removal.restore(open.quiz));
    keeper.redraw();
  } else {
    try {
      await app.store.put(removal.restore(now.quiz), now.media);
    } catch {
      return;
    }
    app.context.storage.notifySaved();
    await refreshLibrary(desk);
  }
  app.context.shell.toast(app.t("undone"));
}

/**
 * After a tool removed one question or one round of a quiz that is NOT open: the same Undo (SPEC R2 — what a person
 * can undo, the assistant does at once). The quiz is read again when Undo is pressed, so nothing done since is lost.
 * @param desk - the workspace
 * @param before - the stored quiz before the change
 * @param after - the stored quiz after it
 */
export function offerStoredUndo(desk: Desk, before: Quiz, after: Quiz): void {
  const { app } = desk;
  const removal = removalOf(app, before, after);
  if (removal) app.context.shell.toast(removal.message, { action: { label: app.t("undo"), run: () => { void putBack(desk, before.id, removal); } } });
}

/**
 * Whether the person's cursor is in the editor of a question the change would rewrite: the editor's fields hold the
 * question as it was, and the next key would write that back over the tool's change.
 */
function isTypedOver(desk: Desk, current: Quiz, merged: Quiz): boolean {
  const { route } = desk.app;
  if (route.screen !== "editor" || !desk.keeper.isInField()) return false;
  const question = (quiz: Quiz): string => JSON.stringify(findQuestion(quiz, route.question)?.question ?? null);
  return question(current) !== question(merged);
}

/** Puts a tool's quiz in the place of the open one: at once, in one step with the reading of what is there now. */
function changeOpen(desk: Desk, current: NonNullable<App["current"]>, next: Quiz, got: Pictures, base: Quiz = desk.bases.get(next.id) ?? current.quiz): WriteOutcome {
  const { app, keeper } = desk;
  if (keeper.isPlaying()) return refuse(desk);
  const merged = carryOver(base, current.quiz, next);
  if (!merged || isTypedOver(desk, current.quiz, merged)) return refuse(desk);
  if (app.media.quizId === next.id) for (const [id, blob] of got.files) app.media.add(id, blob);
  app.change(merged, got.entries.length > 0 ? withEntries(current.media, got.entries) : undefined);
  const after = app.current?.quiz ?? merged;
  desk.bases.set(next.id, seen(desk, after));
  app.context.shell.setTitle(after.name.trim() === "" ? null : after.name);
  offerRemovalUndo(app, current.quiz, after, () => { keeper.redraw(); });
  keeper.redraw();
  return { ok: true };
}

/** Writes a tool's quiz over one that is not open. */
async function changeStored(desk: Desk, before: StoredQuiz, next: Quiz, got: Pictures): Promise<WriteOutcome> {
  const { app } = desk;
  const merged = carryOver(desk.bases.get(next.id) ?? before.quiz, before.quiz, next);
  if (!merged) return refuse(desk);
  let written: Quiz;
  try {
    written = await app.store.put(merged, withEntries(before.media, got.entries));
  } catch {
    return NO_SPACE;
  }
  await app.shown();
  // Opened in the moment of the write: the screen holds the quiz as the person has it, so the change goes into that
  // one — merged, with the screen's own files. Where the two cannot be put together the store gets the screen's quiz
  // back: nothing was changed.
  const opened = openQuiz(desk);
  if (opened?.quiz.id === next.id) {
    const outcome = changeOpen(desk, opened, written, got, before.quiz);
    if (!outcome.ok) await app.store.restore({ quiz: opened.quiz, media: opened.media }).catch(() => undefined);
    await refreshLibrary(desk);
    return outcome;
  }
  desk.bases.set(next.id, seen(desk, written));
  app.context.storage.notifySaved();
  offerStoredUndo(desk, before.quiz, written);
  await refreshLibrary(desk);
  return { ok: true };
}

/** The change itself, once the pictures are stored: on the screen when the quiz is open, in the store otherwise. */
async function put(desk: Desk, quiz: Quiz, got: Pictures): Promise<WriteOutcome> {
  const { app } = desk;
  // A move to another screen that is on its way lands first: then it is known which quiz is open.
  await app.shown();
  if (desk.isStopped() || app.signal.aborted) return refuse(desk);
  // From here to the change of an open quiz nothing waits: the quiz that is read is the quiz that is replaced.
  const current = openQuiz(desk);
  if (current?.quiz.id === quiz.id) return changeOpen(desk, current, quiz, got);
  // In turn with the free clips that come into the same stored quiz by themselves (wanted/shelf.ts): neither writes over the other.
  return inTurn(app, async () => {
    const latest = await storedQuiz(desk, quiz.id);
    if (!latest) return GONE;
    const opened = openQuiz(desk);
    if (opened?.quiz.id === quiz.id) return changeOpen(desk, opened, quiz, got);
    return changeStored(desk, latest, quiz, got);
  });
}

/**
 * `Workspace.replace`: a changed quiz in the place of the one with its id.
 * @param desk - the workspace
 * @param quiz - the whole quiz after the tool's change
 * @param list - pictures to fetch first
 */
export async function replaceQuiz(desk: Desk, quiz: Quiz, list: readonly PendingPicture[]): Promise<WriteOutcome> {
  const { app, keeper } = desk;
  if (desk.isStopped() || (openQuiz(desk)?.quiz.id === quiz.id && keeper.isPlaying())) return refuse(desk);
  const before = await storedQuiz(desk, quiz.id);
  if (!before) return GONE;
  const got = await pictures(desk, list, usedMediaBytes(before.quiz, before.media));
  if (!got.ok) return got;
  // The quiz may have been deleted while its pictures were fetched: files are stored only for a quiz that is there.
  if (got.files.size > 0 && !(await storedQuiz(desk, quiz.id))) return GONE;
  const outcome = (await keepFiles(app, quiz.id, got.files)) ? await put(desk, quiz, got) : NO_SPACE;
  // Not kept after all: the files stored for it go again.
  if (!outcome.ok) await dropFiles(app, quiz.id, got.files);
  return outcome;
}

/**
 * Keeps a new quiz in the library (it is not opened) with pictures that are fetched already.
 * @param desk - the workspace
 * @param quiz - the new quiz
 * @param got - its pictures: their descriptions and files
 */
export async function keepNewQuiz(desk: Desk, quiz: Quiz, got: Pick<Pictures, "entries" | "files">): Promise<WriteOutcome> {
  const { app } = desk;
  if (desk.isStopped() || app.signal.aborted) return refuse(desk);
  // A name no other quiz has, as "Make a quiz with AI" names its quiz: from the library as it is now.
  app.library = await app.store.list().catch(() => "error" as const);
  const named = { ...quiz, name: desk.services.freeName(app, quiz.name) };
  try {
    if (got.entries.length > 0) await app.store.bring({ quiz: named, media: got.entries }, got.files);
    else await app.store.put(named, []);
  } catch {
    return NO_SPACE;
  }
  app.context.storage.notifySaved();
  seen(desk, named);
  await refreshLibrary(desk);
  return { ok: true };
}

/**
 * `Workspace.create`: a new quiz kept in the library, its pictures fetched first.
 * @param desk - the workspace
 * @param quiz - the new quiz
 * @param list - pictures to fetch first
 */
export async function createQuiz(desk: Desk, quiz: Quiz, list: readonly PendingPicture[]): Promise<WriteOutcome> {
  if (desk.isStopped()) return refuse(desk);
  const got = await pictures(desk, list, 0);
  return got.ok ? keepNewQuiz(desk, quiz, got) : got;
}

/** Leaves the open quiz for the library, as the quiz's own way up does; `false` when the screen did not follow. */
async function leaveForLibrary(app: App): Promise<boolean> {
  await app.saver.flush().catch(() => undefined);
  toLibrary(app);
  const until = Date.now() + MOVE_WAIT_MS;
  while (app.route.screen !== "library" && Date.now() < until && !app.signal.aborted) await new Promise((resolve) => { setTimeout(resolve, 20); });
  await app.shown();
  return app.route.screen === "library" && app.current === null;
}

/**
 * `Workspace.remove`: deletes a quiz with its files, as the library's own delete does — the game played with it
 * goes too, and Undo brings everything back. The person has said yes before (`Workspace.confirm`).
 * @param desk - the workspace
 * @param quizId - the quiz
 */
export async function removeQuiz(desk: Desk, quizId: string): Promise<WriteOutcome> {
  const { app, keeper } = desk;
  if (desk.isStopped()) return refuse(desk);
  if (openQuiz(desk)?.quiz.id === quizId && (keeper.isPlaying() || !keeper.canMove() || !(await leaveForLibrary(app)))) return refuse(desk);
  const before = await app.store.get(quizId).catch(() => ({ ok: false as const, reason: "missing" as const }));
  if (!before.ok && before.reason === "missing") return GONE;
  // The quiz's files are held as handles until the Undo offer is gone: Undo puts them back too.
  const files = await app.store.media(quizId).catch(() => new Map<string, Blob>());
  const game = desk.services.takeGame(app.context.storage.prefs, quizId);
  // The changes to its files that could still be taken back go with it, and come back with it.
  const changes = await takeQuizUndos(app, quizId);
  await app.store.delete(quizId);
  await refreshLibrary(desk);
  const message = app.t("library.deleted", { name: before.ok ? before.quiz.name : (desk.names.get(quizId) ?? "") });
  const undo = (): void => {
    if (!before.ok || app.signal.aborted) return;
    game.putBack();
    changes();
    void app.store.bring(before, files).then(() => refreshLibrary(desk));
  };
  if (before.ok) app.context.shell.toast(message, { action: { label: app.t("undo"), run: undo } });
  else app.context.shell.toast(message);
  return { ok: true };
}
