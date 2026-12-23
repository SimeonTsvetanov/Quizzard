// The changes of the assistant's workspace (workspace.ts): a tool's quiz put in the place of the one it read, a new
// quiz kept, a quiz deleted. The open quiz changes through `App.change` — the same saving a tap gets — and the
// screen follows (screen.ts); every other quiz is written to the store, always with the descriptions of its files.
// Pictures a tool names are fetched the way "Make a quiz with AI" fetches them and stored before the quiz that
// points at them; when one cannot be had, nothing is changed. A game on the stage is never touched.
import { type MediaEntry, type Quiz, findQuestion, isApart, usedMediaBytes, withMedia } from "@simeonts/quizzard-quiz-core";
import type { PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import type { StoredQuiz, WriteOutcome } from "@simeonts/quizzard-quiz-agent-tools";
import type { App } from "../app/state.ts";
import type { PictureOutcome } from "../screens/ai/pictures.ts";
import { offerUndo, toLibrary, withQuestion, withRound } from "../screens/common.ts";
import { shownRoundName } from "../screens/round-name.ts";
import { type Desk, openQuiz, refreshLibrary, refuse, seen, storedQuiz } from "./desk.ts";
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

/** The pictures of a change, fetched; none when it names none. A refusal is noted for the list. */
async function pictures(desk: Desk, list: readonly PendingPicture[], usedBytes: number): Promise<Pictures | Exclude<WriteOutcome, { readonly ok: true }>> {
  if (list.length === 0) return { ok: true, entries: [], files: new Map(), issues: [] };
  const got = fetchedOf(await desk.fetch(list, usedBytes, desk.app.signal, () => undefined));
  if (!got.ok && got.reason === "busy") desk.note = "busy";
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

function withEntries(media: readonly MediaEntry[], entries: readonly MediaEntry[]): readonly MediaEntry[] {
  return entries.reduce<readonly MediaEntry[]>(withMedia, media);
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
  const goneRounds = before.rounds.filter((round) => !after.rounds.some((one) => one.id === round.id));
  const [round] = goneRounds;
  if (round && goneRounds.length === 1 && after.rounds.length === before.rounds.length - 1) {
    const message = isApart(round, app.env.registries.rounds) ? app.t("tiebreak.removed") : app.t("round.deleted", { name: shownRoundName(app, before, round) });
    offerUndo(app, message, (later) => withRound(later, round, before.rounds.indexOf(round)), redraw);
    return;
  }
  const count = (quiz: Quiz): number => quiz.rounds.reduce((sum, one) => sum + one.questions.length, 0);
  const gone = before.rounds.flatMap((one) => one.questions.map((question, index) => ({ round: one, question, index }))).filter(({ question }) => !findQuestion(after, question.id));
  const [only] = gone;
  if (!only || goneRounds.length > 0 || gone.length !== 1 || count(after) !== count(before) - 1) return;
  offerUndo(app, app.t("question.deleted", { n: only.index + 1 }), (later) => withQuestion(later, only.round.id, only.question, only.index), redraw);
}

/** Puts a tool's quiz in the place of the open one: at once, in one step with the reading of what is there now. */
function changeOpen(desk: Desk, current: NonNullable<App["current"]>, next: Quiz, got: Pictures): WriteOutcome {
  const { app, keeper } = desk;
  if (keeper.isPlaying()) return refuse(desk);
  const merged = carryOver(desk.bases.get(next.id) ?? current.quiz, current.quiz, next);
  if (!merged) return refuse(desk);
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
  const media = withEntries(before.media, got.entries);
  let written: Quiz;
  try {
    written = await app.store.put(merged, media);
  } catch {
    return NO_SPACE;
  }
  // Opened in the moment of the write: the screen holds the quiz as it was read, so it takes the change too.
  const opened = openQuiz(desk);
  if (opened?.quiz.id === next.id && carryOver(before.quiz, opened.quiz, written) !== null) {
    app.change(written, media);
    desk.keeper.redraw();
  }
  desk.bases.set(next.id, seen(desk, written));
  await refreshLibrary(desk);
  return { ok: true };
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
  if (!(await keepFiles(app, quiz.id, got.files))) return NO_SPACE;
  if (desk.isStopped() || app.signal.aborted) return refuse(desk);
  // From here to the change of an open quiz nothing waits: the quiz that is read is the quiz that is replaced.
  const current = openQuiz(desk);
  if (current?.quiz.id === quiz.id) return changeOpen(desk, current, quiz, got);
  const latest = await storedQuiz(desk, quiz.id);
  if (!latest) return GONE;
  const opened = openQuiz(desk);
  if (opened?.quiz.id === quiz.id) return changeOpen(desk, opened, quiz, got);
  return changeStored(desk, latest, quiz, got);
}

/**
 * `Workspace.create`: a new quiz kept in the library (it is not opened).
 * @param desk - the workspace
 * @param quiz - the new quiz
 * @param list - pictures to fetch first
 */
export async function createQuiz(desk: Desk, quiz: Quiz, list: readonly PendingPicture[]): Promise<WriteOutcome> {
  const { app } = desk;
  if (desk.isStopped()) return refuse(desk);
  const got = await pictures(desk, list, 0);
  if (!got.ok) return got;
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
  await app.store.delete(quizId);
  await refreshLibrary(desk);
  const message = app.t("library.deleted", { name: before.ok ? before.quiz.name : (desk.names.get(quizId) ?? "") });
  const undo = (): void => {
    if (!before.ok || app.signal.aborted) return;
    game.putBack();
    void app.store.bring(before, files).then(() => refreshLibrary(desk));
  };
  if (before.ok) app.context.shell.toast(message, { action: { label: app.t("undo"), run: undo } });
  else app.context.shell.toast(message);
  return { ok: true };
}
