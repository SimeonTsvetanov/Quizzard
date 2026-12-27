// Finding a quiz in a long library: a field that hides the cards whose names do not match, as it is typed in.
import { MAX_KEPT_CHARS, QUERY_KEY, keepInEntry, keepWhileTyping } from "../app/entry-keep.ts";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";

/** From this many quizzes the library has a search field. */
export const SEARCH_FROM = 6;

/** From this width the field stands in the title's row; on a narrower screen between the start tile and the cards. */
const IN_TITLE_ROW = "(width >= 700px)";

/**
 * Whether a quiz's name matches what was typed: every typed word is somewhere in it, whatever the case.
 * @param name - the quiz's name
 * @param query - the search text
 */
export function matches(name: string, query: string): boolean {
  const hay = name.toLocaleLowerCase();
  return query.toLocaleLowerCase().split(/\s+/).every((word) => hay.includes(word));
}

/** The search of a library. */
export interface LibrarySearch {
  readonly box: HTMLElement;
  /** Says when no name matches; stands where the cards would. */
  readonly none: HTMLElement;
}

/**
 * Draws the search field; its text survives a redraw.
 * @param app - the mounted creator
 * @param list - the cards
 */
export function searchField(app: App, list: HTMLElement): LibrarySearch {
  const { t } = app;
  const field = h("input", { type: "search", class: "quiz-input", autocomplete: "off", enterkeyhint: "search", "aria-label": t("library.search"), placeholder: t("library.searchHint"), "data-search": "", "data-focus": "search" });
  const none = h("p", { class: "quiz-search-none", role: "status", "data-search-none": "" });
  field.value = app.view.query;
  const apply = (): void => {
    app.view.query = field.value;
    const lines = app.library === null || app.library === "error" ? [] : app.library;
    let shown = 0;
    for (const item of list.querySelectorAll<HTMLElement>("[data-quiz]")) {
      const line = lines.find((one) => one.id === item.getAttribute("data-quiz"));
      item.hidden = line !== undefined && !matches(line.name, field.value.trim());
      if (!item.hidden) shown += 1;
    }
    none.textContent = shown === 0 ? t("library.searchNone", { text: field.value.trim() }) : "";
  };
  field.addEventListener("input", apply);
  keepWhileTyping(field, () => { keepInEntry(QUERY_KEY, field.value === "" ? null : field.value.slice(0, MAX_KEPT_CHARS)); }, app);
  apply();
  return { box: h("div", { class: "quiz-search" }, h("span", { class: "quiz-search-mark", "aria-hidden": "true" }, icon("search", 18)), field), none };
}

/**
 * Keeps the field where it is seen first and read in order: in the title's row on a wide screen, else after the start
 * tile, which so never moves. Follows the window while the field is on the page.
 * @param box - the search's box
 * @param head - the title's row
 * @param tile - the start tile
 */
export function placeSearch(box: HTMLElement, head: HTMLElement, tile: HTMLElement): void {
  const wide = window.matchMedia(IN_TITLE_ROW);
  const place = (): void => {
    if (wide.matches) head.append(box);
    else tile.after(box);
  };
  const follow = (): void => {
    if (box.isConnected) place();
    else wide.removeEventListener("change", follow); // because the library was drawn again or left
  };
  wide.addEventListener("change", follow);
  place();
}
