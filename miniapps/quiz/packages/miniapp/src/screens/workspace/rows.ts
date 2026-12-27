// The rows of the right column, under the slide: what is rarely set, one line each. A line holds its control (the time,
// the points) or says its value and opens in place ("Music · None ›"); one is open at a time, and the same one stays open
// while the person goes from question to question, so ten explanations are ten texts and ten presses, not twenty.
import { h } from "../../dom/h.ts";
import { icon, type IconName } from "../../dom/icons.ts";
import type { Desk } from "./desk.ts";

/** The name of a row. */
interface RowFace {
  readonly mark: IconName;
  readonly label: string;
}

/** The place of a mark on a line that belongs to the one above it. */
const noMark = (): HTMLElement => h("span", { class: "quiz-row-blank", "aria-hidden": "true" });

/**
 * A row that holds its control.
 * @param face - its mark and its name; without a mark the line belongs to the one above it
 * @param controls - what stands at its end: where the value comes from, and the control
 * @param under - the line under it, empty until a limit or a reason must be said
 */
export function lineRow({ mark, label }: Partial<RowFace> & Pick<RowFace, "label">, controls: readonly HTMLElement[], under: HTMLElement | null): HTMLElement {
  return h("div", { class: "quiz-row" }, h("div", { class: "quiz-row-line" }, mark === undefined ? noMark() : icon(mark, 18), h("span", { class: "quiz-row-name", "aria-hidden": "true" }, label), ...controls), ...(under ? [under] : []));
}

/** Inputs of {@link foldRow}. */
export interface FoldRowOptions extends RowFace {
  /** Its name among the rows, kept as the open one; also its hook (`data-row`). */
  readonly id: string;
  /** What the closed row says at its end; `""` = the word for "none". */
  readonly value: () => string;
  readonly none: string;
  readonly body: readonly HTMLElement[];
}

/** A row that opens, and how it follows an edit and the other rows. */
export interface FoldRow {
  readonly id: string;
  readonly element: HTMLElement;
  readonly button: HTMLButtonElement;
  /** Opens or closes it. */
  readonly show: (isOpen: boolean) => void;
  /** Says its value as it is now. */
  readonly update: () => void;
}

/**
 * A row that says its value and opens in place; {@link rowList} opens it.
 * @param options - its name, its value and what it opens
 */
export function foldRow({ id, mark, label, value, none, body }: FoldRowOptions): FoldRow {
  const words = h("span", { class: "quiz-row-value" });
  const button = h("button", { type: "button", class: "quiz-row-line quiz-row-button", "data-row": id }, icon(mark, 18), h("span", { class: "quiz-row-name" }, label), words, icon("right", 16));
  const box = h("div", { class: "quiz-row-body" }, ...body);
  const update = (): void => {
    const now = value();
    words.textContent = now === "" ? none : now;
    words.toggleAttribute("data-empty", now === "");
  };
  update();
  return {
    id, button, update,
    element: h("div", { class: "quiz-row", "data-row-box": id }, button, box),
    show(isOpen) {
      box.hidden = !isOpen;
      button.setAttribute("aria-expanded", String(isOpen));
    },
  };
}

/** The first text field of an opened row: opening it is asking to write there. */
const TEXT = 'textarea, input[type="text"]';

/**
 * The card of the rows; at most one is open, the one the person opened last ({@link Desk.openRow}).
 * @param desk - remembers which row is open
 * @param lines - the rows that hold their control
 * @param folds - the rows that open, under them
 * @param due - the row that waits for something and is open until the person opens another one
 */
export function rowList(desk: Desk, lines: readonly HTMLElement[], folds: readonly FoldRow[], due: string | null = null): HTMLElement {
  let open = desk.openRow ?? due;
  const show = (): void => { for (const row of folds) row.show(row.id === open); };
  for (const row of folds) {
    row.button.addEventListener("click", () => {
      open = open === row.id ? null : row.id;
      desk.openRow = open;
      show();
      if (open !== row.id) return;
      row.element.querySelector<HTMLElement>(TEXT)?.focus({ preventScroll: true });
      row.element.scrollIntoView({ block: "nearest" }); // the last rows open below the edge of the column
    });
  }
  show();
  return h("div", { class: "quiz-rows" }, ...lines, ...folds.map((row) => row.element));
}
