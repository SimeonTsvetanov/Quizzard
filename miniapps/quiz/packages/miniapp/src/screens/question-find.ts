// "Find a question" over a long round (audit 2026-12-11, B-06): a number goes to that question, words keep the
// questions whose text has them. Shown once a round has more questions than a phone shows at a glance; it hides the
// cards or rows that do not match (nothing is rebuilt), keeps what was typed over a redraw of the same round and over a
// reload of its entry (app/entry-keep.ts), and Enter opens the first match. Reordering waits while the list is filtered: a drag over hidden questions would land
// somewhere the person cannot see.
import type { Round } from "@simeonts/quizzard-quiz-core";
import { FOUND_KEY, MAX_KEPT_CHARS, keepInEntry, keepWhileTyping } from "../app/entry-keep.ts";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { QUESTION_ATTRIBUTE, edit } from "./question-moves.ts";

/** From this many questions a round gets the field: about what one phone screen of list rows shows. */
export const FIND_FROM = 13;

/** One question as the field reads it. */
export interface FindItem {
  readonly id: string;
  /** Its place in the round, counted from 1. */
  readonly number: number;
  /** Its text as the list shows it. */
  readonly text: string;
}

/** Lower case without accents, so "Ä" finds "a" and "Й" finds "и" as a person typing in a hurry expects. */
function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
}

/**
 * Returns the ids of the questions that match what was typed: all of them for an empty query; for a number, the
 * question of that number and the ones whose text holds it; for words, the ones whose text holds every word.
 * @param query - what was typed
 * @param items - the round's questions in order
 */
export function matchingQuestions(query: string, items: readonly FindItem[]): ReadonlySet<string> {
  const words = plain(query).split(/\s+/u).filter((word) => word !== "");
  if (words.length === 0) return new Set(items.map((item) => item.id));
  const number = words.length === 1 && /^\d+$/u.test(words[0] ?? "") ? Number(words[0]) : null;
  return new Set(items.filter((item) => item.number === number || words.every((word) => plain(item.text).includes(word))).map((item) => item.id));
}

/** Shows only the matching cards or rows, says when none does, and holds reordering while the list is filtered. */
function apply(list: HTMLElement, none: HTMLElement, query: string, items: readonly FindItem[]): void {
  const found = matchingQuestions(query, items);
  for (const element of list.querySelectorAll<HTMLElement>(`[${QUESTION_ATTRIBUTE}]`)) element.hidden = !found.has(element.getAttribute(QUESTION_ATTRIBUTE) ?? "");
  list.toggleAttribute("data-filtered", found.size < items.length);
  none.hidden = found.size > 0;
}

/**
 * Builds "Find a question" for a round's list, or nothing while the round is short.
 * @param app - the mounted creator
 * @param round - the open round
 * @param list - its cards or rows (each carries {@link QUESTION_ATTRIBUTE})
 */
export function findField(app: App, round: Round, list: HTMLElement): HTMLElement | null {
  if (round.questions.length < FIND_FROM) return null;
  const { t, view } = app;
  const items: FindItem[] = round.questions.map((question, index) => ({ id: question.id, number: index + 1, text: app.env.registries.kinds.get(question.kind)?.summary(question) ?? "" }));
  const input = h("input", { type: "search", class: "quiz-input", autocomplete: "off", enterkeyhint: "go", placeholder: t("round.findPlaceholder"), "data-find-question": "" });
  input.value = view.found?.round === round.id ? view.found.text : "";
  const none = h("p", { class: "quiz-hint", role: "status", "data-find-none": "" }, t("round.findNone"));
  const run = (): void => {
    view.found = { round: round.id, text: input.value };
    apply(list, none, input.value, items);
  };
  input.addEventListener("input", run);
  keepWhileTyping(input, () => { keepInEntry(FOUND_KEY, input.value === "" ? null : { round: round.id, text: input.value.slice(0, MAX_KEPT_CHARS) }); }, app);
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const first = items.find((item) => matchingQuestions(input.value, items).has(item.id));
    if (first) edit(app, first.id);
  });
  apply(list, none, input.value, items);
  return h("div", { class: "quiz-find" }, h("label", { class: "quiz-field" }, h("span", { class: "quiz-label" }, t("round.find")), input), none);
}
