// What a quiz's card in the library does (lazy: loaded with the first press on a card's Play or "…"): play the quiz
// — or say why it cannot be played yet and lead to it — and the list behind "…": rename, duplicate, delete (asks when
// the quiz has something in it, then offers Undo).
import { canPlay } from "@simeonts/quizzard-quiz-core";
import { loadLibrary } from "../app/library-load.ts";
import type { App } from "../app/state.ts";
import { type SheetItem, openSheet } from "../dom/sheet.ts";
import { bytesText } from "../format.ts";
import { allowClips, askBeforeClips, waitsForTap } from "../storage/clip-consent.ts";
import { takeGame } from "../storage/game.ts";
import type { QuizSummary } from "../storage/store.ts";
import { checkUnfinished } from "./launch.ts";
import { quizNameOf, quizSizeText } from "./library-words.ts";
import { withUndoTip } from "./tips.ts";

/**
 * Plays a quiz from its card, as Play on the quiz's own page does: at once when it is finished, after a question while
 * some of it is not. A quiz with nothing to play yet says so and opens where that can be changed.
 * @param app - the mounted creator, on the library
 * @param quizId - the quiz
 */
export async function playFromCard(app: App, quizId: string): Promise<void> {
  const loaded = await app.store.get(quizId).catch(() => ({ ok: false as const }));
  if (app.signal.aborted || app.route.screen !== "library") return;
  if (loaded.ok && canPlay(loaded.quiz, app.env.registries)) {
    checkUnfinished(app, "play", () => { app.open({ screen: "play", quiz: quizId }); }, loaded.quiz);
    return;
  }
  if (loaded.ok) app.context.shell.toast(app.t("quiz.playHint"));
  // A quiz that cannot be read opens too: its screen says that it is gone.
  app.open({ screen: "quiz", quiz: quizId }, "push", "[data-play-hint]");
}

/**
 * Copies a quiz under a new name. A quiz that came from a file and still waits for the person's tap before its free clips
 * are downloaded hands that wait on to its copy: the copy names the same clips, and nobody asked for them here either.
 * @param app - the mounted creator
 * @param line - the quiz's line
 */
export async function duplicate(app: App, line: QuizSummary): Promise<void> {
  const { prefs } = app.context.storage;
  const copy = await app.store.duplicate(line.id, app.t("library.copyName", { name: quizNameOf(app, line) }));
  if (copy && waitsForTap(prefs, line.id)) askBeforeClips(prefs, copy.id);
  await loadLibrary(app, copy ? `[data-focus="quiz:${copy.id}"]` : undefined);
  if (copy) app.context.shell.toast(app.t("library.duplicated", { name: copy.name }));
}

/**
 * Deletes a quiz and what this device keeps about it — the game that was being played with it, its wait for the tap
 * before free clips, and the changes an assistant made to it that could still be taken back (agent/agent-kept.ts):
 * asks first when it has rounds; Undo writes all of it back exactly as it was.
 * @param app - the mounted creator
 * @param line - the quiz's line
 */
export async function remove(app: App, line: QuizSummary): Promise<void> {
  const { t } = app;
  const { prefs } = app.context.storage;
  const name = quizNameOf(app, line);
  if (line.rounds > 0 || line.problem !== undefined) {
    const isConfirmed = await app.context.shell.confirm({ title: t("library.deleteTitle", { name }), text: t("library.deleteText"), confirm: t("library.deleteConfirm"), cancel: t("cancel"), danger: true });
    if (!isConfirmed || app.signal.aborted) return;
  }
  const before = await app.store.get(line.id);
  // The quiz's media files are held as handles until the Undo offer is gone: Undo puts them back too.
  const files = await app.store.media(line.id).catch(() => new Map<string, Blob>());
  const game = takeGame(prefs, line.id);
  const waits = waitsForTap(prefs, line.id);
  allowClips(prefs, line.id);
  // Asked for only on a device that keeps such a change (the key of storage/agent-switch.ts `AGENT_UNDOS_KEY`, written
  // out: importing that module here cuts it out of the first open's chunks into one the service worker does not keep,
  // and the creator would not open offline — scripts/size-check.ts). Without a connection the next opening drops them.
  const changes = prefs.get<unknown>("agent.undos", null) === null ? null : await import("../agent/agent.ts").then((kept) => kept.takeQuizUndos(app, line.id), () => null);
  await app.store.delete(line.id);
  await loadLibrary(app, "[data-new-quiz]");
  const undo = (): void => {
    if (!before.ok) return;
    game.putBack();
    if (waits) askBeforeClips(prefs, line.id);
    changes?.();
    void app.store.bring(before, files).then(() => loadLibrary(app, `[data-focus="quiz:${line.id}"]`));
  };
  const message = t("library.deleted", { name });
  // The Undo tip rides on the first toast that has an Undo (shown once per device).
  if (before.ok) app.context.shell.toast(withUndoTip(app, message), { action: { label: t("undo"), run: undo } });
  else app.context.shell.toast(message);
}

/** Turns the card's name into a field, its text selected. */
function startRename(app: App, quizId: string): void {
  app.view.renaming = quizId;
  app.draw(`[data-focus="rename:${quizId}"]`);
  app.host.querySelector<HTMLInputElement>(`[data-focus="rename:${quizId}"]`)?.select();
}

/**
 * Opens the list behind a card's "…". A quiz that cannot be read has one line: Delete.
 * @param app - the mounted creator
 * @param line - the quiz's line
 */
export function openQuizMenu(app: App, line: QuizSummary): void {
  const { t } = app;
  // The list is closed first: the focus is back on "…" before the action asks a question or draws the library again.
  const item = (look: Pick<SheetItem, "label" | "icon" | "hook" | "isDanger">, action: () => void): SheetItem => ({ ...look, run: () => { sheet.close(); action(); return "stay"; } });
  const edits = line.problem === undefined ? [
    item({ label: t("library.rename"), icon: "pencil", hook: "data-rename" }, () => { startRename(app, line.id); }),
    item({ label: t("menu.duplicate"), icon: "copy", hook: "data-duplicate" }, () => { void duplicate(app, line); }),
  ] : [];
  const items = [...edits, item({ label: t("menu.delete"), icon: "trash", hook: "data-delete", isDanger: true }, () => { void remove(app, line); })];
  const sheet = openSheet({ host: app.host, title: quizNameOf(app, line), text: `${quizSizeText(app, line)} · ${bytesText(line.bytes, app.lang)}`, items, closeLabel: t("menu.close") });
}
