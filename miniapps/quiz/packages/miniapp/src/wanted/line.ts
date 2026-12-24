// What the quiz's own screens say about the files it waits for (agents media SPEC §7; lazy, screens/wanted-lines.ts makes
// the place): the quiz screen's one loud line with "Add files", which counts down while files go in, and the words over
// the editor's picker.
import type { WantedFile } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import type { Lang } from "../contract.ts";
import { labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import { checklistOf } from "./checklist.ts";
import { isOnItsWay } from "./rows.ts";
import { wantedText } from "./texts.ts";

/** Stops the line drawn before from following its checklist: only one is on show. */
let stopLast = (): void => undefined;

/**
 * Fills the place of the quiz screen's line, and goes on with the files that were left on their way.
 * @param app - the mounted creator, with the quiz open
 * @param quizId - the quiz
 * @param place - the line's own empty element
 */
export function showLine(app: App, quizId: string, place: HTMLElement): void {
  const words = WANTED_WORDS[app.lang];
  const list = checklistOf(app, quizId);
  const text = h("p", { class: "quiz-wanted-text", "data-wanted-text": "" });
  const work = h("p", { class: "quiz-wanted-work", role: "status", "data-wanted-work": "" });
  const add = labelButton("plus", words.add, { "data-wanted-add": "", "data-focus": "wanted-add" });
  add.addEventListener("click", () => {
    void import("./sheet.ts").then(({ openWantedSheet }) => { if (place.isConnected) openWantedSheet(app, quizId); }).catch(() => {
      if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" });
    });
  });
  const update = (): void => {
    const rows = list.rows();
    const missing = rows.filter(({ state }) => state.kind !== "filled").length;
    const coming = rows.filter(isOnItsWay).length;
    // All in while the sheet is closed: the screen is drawn without the line in a moment (after-close.ts).
    text.textContent = missing === 0 ? words.allDone : words.line(missing);
    work.textContent = coming === 0 ? "" : words.adding(coming);
  };
  place.replaceChildren(text, add, work);
  stopLast();
  stopLast = list.subscribe((key) => { if (key === null) update(); });
  update();
  list.resume();
}

/**
 * The words over the editor's picker: what is wanted there and which part of it.
 * @param lang - the language on show
 * @param wanted - the wanted file
 */
export function noteText(lang: Lang, wanted: WantedFile): string {
  return wantedText(WANTED_WORDS[lang], wanted);
}
