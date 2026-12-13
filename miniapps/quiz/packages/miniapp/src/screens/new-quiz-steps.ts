// The two steps of the "New quiz" window (new-quiz-window.ts), one question each, asked by the wizard
// (guide-heading.ts): 1 — the quiz's name, and under it its language; 2 — the kind of its first round, the same list as
// "Add round" (round-chooser.ts) with the standard round marked as the usual one.
import "../styles/sheet.css";
import "../styles/new-quiz.css";
import { QUIZ_NAME_MAX, type QuizLang } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { sheetLine } from "../dom/sheet.ts";
import type { RoundKindUi } from "../round-kinds-ui.ts";
import { guideHeading } from "./guide-heading.ts";
import { quizLanguageSelect } from "./quiz-language.ts";
import { kindItems } from "./round-chooser.ts";

/** The id of the step's heading (one step is on show at a time): the step's group is labelled by it. */
const HEADING_ID = "quiz-new-quiz-step";

/** A step as drawn: its heading (beside the window's ✕) and its content. */
export interface StepView {
  readonly heading: HTMLElement;
  readonly body: HTMLElement;
  /** Where the focus goes when the step shows. */
  readonly focus: HTMLElement;
}

/** The first step's controls the window reads and listens to. */
export interface NameStep extends StepView {
  readonly form: HTMLFormElement;
  readonly name: HTMLInputElement;
  readonly language: HTMLSelectElement;
  readonly primary: HTMLButtonElement;
  readonly cancel: HTMLButtonElement | null;
}

/** A label above its control. */
function field(label: string, control: HTMLElement, extra = ""): HTMLElement {
  return h("label", { class: `quiz-new-quiz-field ${extra}`.trim() }, h("span", { class: "quiz-new-quiz-label" }, label), control);
}

/** What the first step starts with. */
export interface NameStepInput {
  readonly name: string;
  readonly language: QuizLang;
  /** The quiz exists already (the step again, after Back): "Next" keeps the changes, and there is nothing to cancel. */
  readonly isCreated: boolean;
}

/**
 * Draws step 1, "What is your quiz called?": the name (Enter = the main button) and, smaller, the quiz's language.
 * @param app - the mounted creator
 * @param input - the name and language shown, and whether the quiz exists
 */
export function nameStep(app: App, input: NameStepInput): NameStep {
  const { t } = app;
  const name = h("input", { type: "text", class: "quiz-input", maxlength: String(QUIZ_NAME_MAX), autocomplete: "off", enterkeyhint: "next", "data-new-quiz-name": "" });
  name.value = input.name;
  const language = quizLanguageSelect(input.language, { class: "quiz-input quiz-new-quiz-select", "data-new-quiz-language": "" });
  const primary = h("button", { type: "submit", class: "button button--primary", "data-new-quiz-create": "" }, t(input.isCreated ? "guide.next" : "library.create"));
  const cancel = input.isCreated ? null : h("button", { type: "button", class: "button", "data-new-quiz-cancel": "" }, t("cancel"));
  const fields = h("div", { class: "quiz-new-quiz-fields", role: "group", "aria-labelledby": HEADING_ID }, field(t("library.nameLabel"), name), field(t("library.language"), language, "quiz-new-quiz-field--small"));
  const form = h("form", { class: "quiz-new-quiz-form", novalidate: "", "data-new-quiz-step": "name" }, fields, h("div", { class: "quiz-sheet-actions" }, ...(cancel ? [cancel] : []), primary));
  return { heading: guideHeading({ text: t("guide.name"), id: HEADING_ID }), body: form, focus: name, form, name, language, primary, cancel };
}

/** What the second step does. */
export interface KindStepInput {
  /** A kind was chosen. */
  readonly pick: (kind: RoundKindUi) => void;
  /** "Back": step 1 again, with the name and the language as they were. */
  readonly back: () => void;
}

/** ↓ and ↑ move along the kinds, from the step's heading too (the focus starts there). */
function arrowKeys(heading: HTMLElement, list: HTMLElement): void {
  const kinds = (): HTMLElement[] => [...list.querySelectorAll<HTMLElement>("button")];
  const move = (event: KeyboardEvent): void => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const all = kinds();
    const at = all.findIndex((kind) => kind === document.activeElement); // -1 on the heading: ↓ is the first kind
    const next = event.key === "ArrowDown" ? all[Math.min(at + 1, all.length - 1)] : all[Math.max(at - 1, 0)];
    event.preventDefault();
    next?.focus();
  };
  heading.addEventListener("keydown", move);
  list.addEventListener("keydown", move);
}

/**
 * Draws step 2, "What kind is the first round?": one hint line, the kinds (a tap chooses and goes on) and a weak "Back".
 * The focus starts on the question, not on a kind: a key still held from step 1 chooses nothing unseen.
 * @param app - the mounted creator
 * @param input - what a choice and "Back" do
 */
export function kindStep(app: App, input: KindStepInput): StepView {
  const { t } = app;
  let isPicked = false;
  const items = kindItems(app, (kind) => {
    if (isPicked) return; // a second tap on the way out
    isPicked = true;
    input.pick(kind);
  }, true);
  const list = h("ul", { class: "quiz-sheet-list" }, ...items.map((item) => sheetLine(item, () => undefined)));
  const back = h("button", { type: "button", class: "button", "data-new-quiz-back": "" }, t("guide.back"));
  back.addEventListener("click", input.back);
  const body = h("div", { class: "quiz-new-quiz-kinds", role: "group", "aria-labelledby": HEADING_ID, "data-new-quiz-step": "kind" },
    h("p", { class: "quiz-sheet-text" }, t("guide.kindHint")), list, h("div", { class: "quiz-sheet-actions quiz-new-quiz-back" }, back));
  const heading = guideHeading({ text: t("guide.kind"), id: HEADING_ID });
  const question = heading.querySelector<HTMLElement>(`#${HEADING_ID}`) ?? heading;
  arrowKeys(question, list);
  return { heading, body, focus: question };
}
