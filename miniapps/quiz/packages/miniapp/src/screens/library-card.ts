// A quiz's card in the library: its name and what is in it — the whole head opens the quiz —, then Play, Edit and "…"
// (rename, duplicate, delete: library-moves.ts, loaded with the first press). A library of one quiz shows that quiz's
// first slide on its card (library-slide.ts, loaded after the screen is drawn).
import { QUIZ_NAME_MAX, renameQuiz } from "@simeonts/quizzard-quiz-core";
import { loadLibrary } from "../app/library-load.ts";
import type { App } from "../app/state.ts";
import { iconButton, labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { changedText } from "../format.ts";
import type { QuizSummary } from "../storage/store.ts";
import type * as Moves from "./library-moves.ts";
import { quizNameOf, quizSizeText } from "./library-words.ts";

/** Runs a card's action once its code is there; says so when it cannot be loaded. */
function withMoves(app: App, run: (moves: typeof Moves) => void): void {
  void import("./library-moves.ts").then((moves) => { if (!app.signal.aborted) run(moves); }).catch(() => {
    if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" });
  });
}

async function rename(app: App, id: string, name: string): Promise<void> {
  app.view.renaming = null;
  const loaded = await app.store.get(id);
  const cleaned = name.trim();
  if (loaded.ok && cleaned !== "" && cleaned !== loaded.quiz.name) await app.store.put(renameQuiz(loaded.quiz, cleaned), loaded.media);
  await loadLibrary(app, `[data-focus="quiz:${id}"]`);
}

function renameForm(app: App, line: QuizSummary): HTMLElement {
  const { t } = app;
  const field = h("input", { type: "text", class: "quiz-input", maxlength: String(QUIZ_NAME_MAX), autocomplete: "off", enterkeyhint: "done", "aria-label": t("library.nameLabel"), "data-focus": `rename:${line.id}` });
  field.value = line.name;
  // Quiet: the screen's one filled button stays "New quiz".
  const done = h("button", { type: "submit", class: "button" }, t("done"));
  const form = h("form", { class: "quiz-card-rename" }, field, done);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void rename(app, line.id, field.value);
  });
  field.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    app.view.renaming = null;
    app.draw(`[data-focus="quiz:${line.id}"]`);
  });
  return form;
}

/** The words of a card: its name, what is in it and when it changed — or why it cannot be opened. */
function words(app: App, line: QuizSummary): HTMLElement[] {
  const shown = quizNameOf(app, line);
  // Clamped to five lines with an ellipsis (styles/library-card.css); the whole name is its tooltip.
  const name = h("span", { class: "quiz-card-name", title: shown }, shown);
  const size = h("span", { class: "quiz-card-size" }, quizSizeText(app, line));
  if (line.problem !== undefined) return [name, size];
  return [name, size, h("span", { class: "quiz-card-changed" }, app.t("library.changed", { when: changedText(line.updatedAt, app.lang) }))];
}

/** Play, Edit and "…" of a quiz; only "…" of one that cannot be read. */
function actions(app: App, line: QuizSummary): HTMLElement {
  const { t } = app;
  const name = quizNameOf(app, line);
  const more = iconButton("more", t("round.more", { name }), { class: "quiz-card-more", "data-quiz-menu": "", "aria-haspopup": "dialog" });
  more.addEventListener("click", () => { withMoves(app, (moves) => { moves.openQuizMenu(app, line); }); });
  const row = h("div", { class: "quiz-card-actions" });
  if (line.problem === undefined) {
    const play = labelButton("play", t("quiz.play"), { "aria-label": `${t("quiz.play")}: ${name}`, "data-card-play": "" });
    play.addEventListener("click", () => { withMoves(app, (moves) => { void moves.playFromCard(app, line.id); }); });
    const edit = labelButton("pencil", t("library.edit"), { "aria-label": `${t("library.edit")}: ${name}`, "data-card-edit": "" });
    edit.addEventListener("click", () => { openQuiz(app, line.id); });
    row.append(play, edit);
  }
  row.append(more);
  return row;
}

function openQuiz(app: App, quizId: string): void {
  app.open({ screen: "quiz", quiz: quizId });
}

/**
 * The place of the quiz's first slide, for the pointer another way into the quiz. Its size is kept from the start; the
 * slide is drawn once the place is on show (a narrow screen has none), and the place goes when it cannot be.
 */
function slidePlace(app: App, quizId: string): HTMLElement {
  const place = h("div", { class: "quiz-card-slide", "aria-hidden": "true", "data-first-slide": "" });
  place.addEventListener("click", () => { openQuiz(app, quizId); });
  const giveUp = (): void => { place.hidden = true; };
  // A document without layout (the unit tests' jsdom) has no place to show it in.
  if (typeof ResizeObserver === "undefined") return place;
  const shown = new ResizeObserver(() => {
    if (place.clientWidth === 0) return;
    shown.disconnect();
    void import("./library-slide.ts").then(({ drawFirstSlide }) => drawFirstSlide(app, place, quizId)).then((isDrawn) => { if (!isDrawn) giveUp(); }).catch(giveUp);
  });
  shown.observe(place);
  return place;
}

/**
 * Draws a quiz's card.
 * @param app - the mounted creator
 * @param line - the quiz's line
 * @param isAlone - the library's only quiz: its card takes the room of the row and shows its first slide
 */
export function quizCard(app: App, line: QuizSummary, isAlone: boolean): HTMLElement {
  const showsSlide = isAlone && line.problem === undefined && line.questions > 0;
  const card = h("li", { class: "quiz-card", "data-quiz": line.id, ...(showsSlide ? { "data-alone": "" } : {}) });
  if (app.view.renaming === line.id) card.append(renameForm(app, line));
  else if (line.problem === undefined) {
    const open = h("button", { type: "button", class: "quiz-card-open", "data-focus": `quiz:${line.id}` }, ...words(app, line));
    open.addEventListener("click", () => { openQuiz(app, line.id); });
    card.append(open);
  } else card.append(h("div", { class: "quiz-card-open", tabindex: "-1", "data-focus": `quiz:${line.id}` }, ...words(app, line)));
  card.append(actions(app, line));
  if (showsSlide) card.append(slidePlace(app, line.id));
  return card;
}
