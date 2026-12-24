// "Which question is “track07.mp3” for?" (agents media SPEC §7): one picked file at a time that fits no row by its name,
// with the rows it can go to as buttons, and a way to leave it out. Nothing is guessed: a wrong guess is worse than none.
import type { App } from "../app/state.ts";
import { labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import type { Checklist } from "./checklist.ts";
import { numbered } from "./row-view.ts";
import type { WantedRow } from "./rows.ts";
import { quoted } from "./texts.ts";

/** The question about one file. */
export interface AskView {
  readonly element: HTMLElement;
  /** Shows the next file to ask about, or hides the question; returns whether it asks. */
  update(): boolean;
  /** Puts the focus on the question, so that it is read. */
  focus(): void;
}

/** What {@link createAsk} works on. */
export interface AskOptions {
  readonly app: App;
  readonly list: Checklist;
  /** Told after an answer, with the row the file went to; `null` when it was left out. */
  readonly answered: (key: string | null) => void;
}

/**
 * Makes the question's place in the sheet.
 * @param options - the checklist and who is told of an answer
 */
export function createAsk({ app, list, answered }: AskOptions): AskView {
  const words = WANTED_WORDS[app.lang];
  const heading = h("h3", { class: "quiz-wanted-question", id: "quiz-wanted-question", tabindex: "-1" });
  const choices = h("ul", { class: "quiz-wanted-choices" });
  const skip = labelButton("x", words.skip, { "data-wanted-skip": "" });
  const element = h("section", { class: "quiz-wanted-ask", "aria-labelledby": heading.id, "data-wanted-ask": "" }, heading, choices, skip);
  let asked: File | undefined;
  let shown = "";

  const choice = (row: WantedRow, file: File): HTMLLIElement => {
    const button = h("button", { type: "button", class: "quiz-sheet-item", "data-wrap": "", "data-assign": row.key },
      h("span", { class: "quiz-sheet-words" }, h("span", {}, numbered(words, row)), h("span", { class: "quiz-sheet-detail" }, ...quoted(words.askedFor, words, row.slot.wanted.what))));
    button.addEventListener("click", () => {
      list.fill(row.key, file);
      answered(row.key);
    });
    return h("li", {}, button);
  };
  skip.addEventListener("click", () => {
    if (asked) list.skip(asked);
    answered(null);
  });
  return {
    element,
    update() {
      asked = list.unplaced().find((file) => list.rowsFor(file).length > 0);
      element.hidden = asked === undefined;
      if (asked === undefined) return false;
      const file = asked;
      const rows = list.rowsFor(file);
      // Left alone while nothing changed: a file that got in meanwhile must not take a button from under the finger.
      const now = JSON.stringify([list.unplaced().indexOf(file), list.unplaced().length, file.name, rows.map((row) => row.key)]);
      if (now === shown) return true;
      shown = now;
      const held = element.contains(document.activeElement) ? (document.activeElement?.getAttribute("data-assign") ?? "") : null;
      heading.textContent = words.ask(file.name);
      choices.replaceChildren(...rows.map((row) => choice(row, file)));
      if (held !== null && !element.contains(document.activeElement)) (choices.querySelector<HTMLElement>(`[data-assign="${CSS.escape(held)}"]`) ?? heading).focus();
      return true;
    },
    focus: () => { heading.focus(); },
  };
}
