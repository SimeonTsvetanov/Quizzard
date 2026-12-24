// Where the files a quiz waits for show on its own screens (agents media SPEC §7): the quiz's one loud line over its
// rounds, and the editor's "Wanted: …" over the picker. Only the places are made here, and only where something is
// waited for; what stands in them, words included, is lazy (wanted/index.ts), so everybody else's quiz loads none of it.
import type { Question, Quiz } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import type * as Lines from "../wanted/index.ts";
import { waitedFor, waitsForFiles } from "./waiting.ts";

/** The lazy part once it is here: a screen drawn again then has its line at once, and with it the button the focus returns to. */
let lines: typeof Lines | null = null;

function fill(app: App, place: HTMLElement, show: (part: typeof Lines) => void): void {
  if (lines !== null) {
    show(lines);
    return;
  }
  void import("../wanted/index.ts").then((part) => {
    lines = part;
    if (!app.signal.aborted) show(part);
  }).catch(() => {
    // Offline before the app was ever cached: said, never an empty place.
    place.remove();
    if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" });
  });
}

/**
 * The line that asks for the files; `null` when the quiz waits for none.
 * @param app - the mounted creator
 * @param quiz - the quiz on show
 */
export function wantedLine(app: App, quiz: Quiz): HTMLElement | null {
  if (!waitsForFiles(quiz, app.env.registries)) return null;
  const place = h("div", { class: "quiz-wanted", "data-wanted-line": "" });
  fill(app, place, ({ showLine }) => { showLine(app, quiz.id, place); });
  return place;
}

/**
 * What a question waits for, over the picker that takes it; `null` when it waits for nothing there.
 * @param app - the mounted creator
 * @param question - the question in the editor
 * @param slot - its own file, or the one shown with its answer
 */
export function wantedNote(app: App, question: Question, slot: "question" | "answer"): HTMLElement | null {
  const wanted = waitedFor(question, slot, app.env.registries);
  if (!wanted) return null;
  const note = h("p", { class: "quiz-wanted-note", "data-wanted-note": slot });
  fill(app, note, ({ noteText }) => { note.textContent = noteText(app.lang, wanted); });
  return note;
}
