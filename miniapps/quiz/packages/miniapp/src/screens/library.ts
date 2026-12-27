// The library (SPEC F1, WORKSPACE.md §2): every quiz on this device in one grid. The ways to start stand first
// (library-start.ts), at the same place with no quiz or with thirty; then the quizzes (library-card.ts), or, where there
// is none yet, Quizmage's greeting; under them a few sample quizzes (samples-door.ts).
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import type { QuizSummary } from "../storage/store.ts";
import { emptyState } from "./common.ts";
import { quizCard } from "./library-card.ts";
import { SEARCH_FROM, placeSearch, searchField } from "./library-search.ts";
import { startTile, takeDrops } from "./library-start.ts";
import { samplesButton, samplesRow } from "./samples-door.ts";
import { tipBubble } from "./tips.ts";
import { trustLine } from "./trust-line.ts";

/**
 * How thick a round's deck of cards is drawn: 0 (one card) to 3, by its number of questions.
 * @param questions - questions in the round
 */
export function stackOf(questions: number): number {
  if (questions <= 0) return 0;
  if (questions <= 5) return 1;
  return questions <= 15 ? 2 : 3;
}

/**
 * A library without a quiz: Quizmage says what one is and offers a sample, in the place of the cards. On the first visit
 * he speaks once (Top 10 #7): his bubble stands where that line comes when it is closed, so nothing moves.
 */
function greeting(app: App): HTMLElement {
  const { t } = app;
  const sample = samplesButton(app, t("samples.open"), { mark: "play", class: "button quiz-tinted" });
  const box = emptyState({ hasWizard: true, title: t("library.emptyTitle"), text: t("library.emptyText"), action: sample });
  box.classList.add("quiz-greeting");
  box.append(trustLine(app));
  const text = box.querySelector(".quiz-empty-text");
  const tip = tipBubble(app, "library", { place: "below-wizard", focusAfter: () => sample, onClose: () => { if (text) sample.before(text); } });
  if (tip) text?.replaceWith(tip);
  return box;
}

/** The start tile and the quizzes in one grid, with the search field from {@link SEARCH_FROM} quizzes. */
function shelf(app: App, lines: readonly QuizSummary[], head: HTMLElement): HTMLElement {
  const tile = startTile(app);
  const grid = h("div", { class: "quiz-library-grid" }, tile);
  if (lines.length === 0) {
    grid.append(greeting(app));
    return grid;
  }
  // `role`: a list without its bullets is not read as one in Safari.
  const list = h("ul", { class: "quiz-cards", role: "list" }, ...lines.map((line) => quizCard(app, line, lines.length === 1)));
  grid.append(list);
  if (lines.length >= SEARCH_FROM) {
    const search = searchField(app, list);
    list.after(search.none);
    placeSearch(search.box, head, tile);
  }
  return grid;
}

/**
 * Draws the library.
 * @param app - the mounted creator; `app.library` holds the lines (`null` while they load)
 */
export function libraryScreen(app: App): HTMLElement {
  const { t, library } = app;
  const title = h("h1", { class: "quiz-title", id: "quiz-library-title", tabindex: "-1", "data-screen-title": "" }, t("library.title"));
  const head = h("div", { class: "quiz-library-head" }, title);
  const screen = h("section", { class: "quiz-screen quiz-library", "aria-labelledby": "quiz-library-title", "data-screen": "library" }, head);
  takeDrops(app, screen);
  if (library === null) {
    screen.setAttribute("aria-busy", "true");
    return screen;
  }
  if (library === "error") {
    screen.append(emptyState({ icon: "alert", title: t("library.errorTitle"), text: t("library.errorText") }));
    return screen;
  }
  if (library.length > 0) head.append(h("p", { class: "quiz-library-count" }, t("library.sub", { count: library.length })));
  screen.append(shelf(app, library, head), samplesRow(app, library.length));
  return screen;
}
