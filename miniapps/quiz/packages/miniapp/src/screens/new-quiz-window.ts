// The "New quiz" window (DECISIONS 2026-12-13): a sheet on a phone, a card in the middle of a wide screen, with the
// quiz's name (the free default name, selected so typing replaces it) and its language (the AI form's list). Create —
// or Enter in the name — makes the quiz and opens its page; ✕, Cancel, Escape, a tap outside and Back make nothing and
// give the focus back to "New quiz". Back closes it as a layer: the window has a history entry of the tool's own
// (the library again, one deeper) that Create replaces with the quiz's page, so Back from there is the library.
// The wizard's first tip of a quiz made by hand stands under the name (screens/tips.ts). Loaded with the first press.
import "../styles/sheet.css";
import "../styles/new-quiz.css";
import { QUIZ_NAME_MAX, quizLang } from "@simeonts/quizzard-quiz-core";
import { LIBRARY } from "../app/routes.ts";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { chosenName, createQuiz, freeName } from "./new-quiz.ts";
import { quizLanguageSelect } from "./quiz-language.ts";
import { windowTipBubble } from "./tips.ts";

/** How the window ended: still open, made a quiz, closed by Back (its entry is gone already) or closed another way. */
type Ending = "open" | "created" | "back" | "closed";

/** How long a step back over a closed window's entry may take to land before it is given up (ms), as the shell's steps. */
const STEP_WAIT_MS = 1000;

/**
 * The step back over a closed window's entry while it is on its way: a window opened again meanwhile waits for it, else
 * the step would land on the new window's entry and close it (the shell's layers do the same, app/src/router/steps.ts).
 */
let landing: { readonly done: Promise<void>; land(): void } | null = null;

/** Steps back over the window's own entry; {@link landing} settles when the step lands, or after {@link STEP_WAIT_MS}. */
function stepBack(app: App): void {
  let land = (): void => undefined;
  const done = new Promise<void>((resolve) => { land = resolve; });
  const step = { done, land: () => { if (landing === step) landing = null; land(); } };
  landing = step;
  setTimeout(step.land, STEP_WAIT_MS);
  app.nav.back();
}

/** A label above its control. */
function field(label: string, control: HTMLElement): HTMLElement {
  return h("label", { class: "quiz-new-quiz-field" }, h("span", { class: "quiz-new-quiz-label" }, label), control);
}

/** The window's parts. */
interface Parts {
  readonly dialog: HTMLDialogElement;
  readonly form: HTMLFormElement;
  readonly name: HTMLInputElement;
  readonly language: HTMLSelectElement;
  readonly create: HTMLButtonElement;
  readonly cancel: HTMLButtonElement;
  readonly closeButton: HTMLButtonElement;
}

/** Draws the window with its fields, the name tip under the name when it is due. */
function draw(app: App, defaultName: string): Parts {
  const { t } = app;
  const name = h("input", { type: "text", class: "quiz-input", maxlength: String(QUIZ_NAME_MAX), autocomplete: "off", enterkeyhint: "go", "data-new-quiz-name": "" });
  name.value = defaultName;
  const language = quizLanguageSelect(quizLang(app.lang), { class: "quiz-input quiz-new-quiz-select", "data-new-quiz-language": "" });
  const tip = windowTipBubble(app, "name", { focusAfter: () => name });
  // Typing the name is doing what the tip asks: it goes, as with its ✕, Escape or a tap anywhere else.
  if (tip) name.addEventListener("input", () => { tip.querySelector<HTMLButtonElement>("[data-tip-close]")?.click(); }, { once: true });
  const create = h("button", { type: "submit", class: "button button--primary", "data-new-quiz-create": "" }, t("library.create"));
  const cancel = h("button", { type: "button", class: "button", "data-new-quiz-cancel": "" }, t("cancel"));
  const fields = h("div", { class: "quiz-new-quiz-fields" }, field(t("library.nameLabel"), name), ...(tip ? [tip] : []), field(t("library.language"), language));
  const form = h("form", { class: "quiz-new-quiz-form", novalidate: "" }, fields, h("div", { class: "quiz-sheet-actions" }, cancel, create));
  const closeButton = h("button", { type: "button", class: "quiz-icon-button", "aria-label": t("menu.close"), title: t("menu.close"), "data-sheet-close": "" }, icon("x"));
  const heading = h("h2", { class: "quiz-sheet-title", id: "quiz-new-quiz-title" }, t("library.new"));
  const dialog = h("dialog", { class: "quiz-sheet quiz-sheet--form", "aria-labelledby": heading.id, "data-new-quiz-window": "" }, h("div", { class: "quiz-sheet-head" }, heading, closeButton), form);
  return { dialog, form, name, language, create, cancel, closeButton };
}

/** Create: the quiz is made and stored, then its page takes the window's history entry; the window stays if it failed. */
async function submit(app: App, parts: Parts, defaultName: string, end: (ending: Ending) => void): Promise<void> {
  parts.create.disabled = true;
  const made = await createQuiz(app, { name: chosenName(parts.name.value, defaultName), language: quizLang(parts.language.value) });
  if (app.signal.aborted) return;
  if (!made) {
    parts.create.disabled = false;
    return;
  }
  end("created");
  app.view.lastRound = made.roundId;
  app.go({ screen: "quiz", quiz: made.quiz.id }, "replace", `[data-focus="round:${made.roundId}"]`);
}

/**
 * Opens the "New quiz" window over the library.
 * @param app - the mounted creator, on its library
 */
export function openNewQuizWindow(app: App): void {
  if (landing !== null) {
    void landing.done.then(() => { if (!app.signal.aborted && app.route.screen === "library") openNewQuizWindow(app); });
    return;
  }
  if (app.host.querySelector("[data-new-quiz-window]") !== null) return; // a second press while it opens
  const lines = app.library === null || app.library === "error" ? [] : app.library;
  const defaultName = freeName(app.t("library.newName"), lines.map((line) => line.name));
  const parts = draw(app, defaultName);
  const { dialog } = parts;
  let ending: Ending = "open";
  const end = (how: Ending): void => {
    if (ending !== "open") return;
    ending = how;
    dialog.close();
  };
  parts.form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (ending === "open" && !parts.create.disabled) void submit(app, parts, defaultName, end);
  });
  for (const button of [parts.cancel, parts.closeButton]) button.addEventListener("click", () => { end("closed"); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) end("closed"); });
  // Escape (the dialog's own cancel) ends here too, still "open": the same as ✕.
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (ending === "open" || ending === "closed") {
      ending = "closed";
      stepBack(app); // over the window's own entry: its landing is taken below, the library stays as it is
    }
    if (ending !== "created" && (document.activeElement === document.body || document.activeElement === null)) app.host.querySelector<HTMLElement>("[data-new-quiz]")?.focus();
  });
  // Back closes the window and nothing else; the landing of the step back over its entry is taken the same way.
  app.view.holdTraverse = () => {
    app.view.holdTraverse = null;
    if (ending === "open") end("back");
    landing?.land();
    return true;
  };
  app.nav.push(LIBRARY);
  app.host.append(dialog);
  dialog.showModal();
  parts.name.focus();
  parts.name.select();
}
