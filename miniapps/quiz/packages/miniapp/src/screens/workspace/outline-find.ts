// "Find a question" over the whole quiz (from 13 questions): a number or words from it. While something is typed the outline
// shows only what was found, in its rounds; emptied, or with Escape, it is whole again. What was typed is kept in the
// history entry (app/entry-keep.ts), as a round's own field of the phone's steps does.
import { type Quiz, type Round, totals } from "@simeonts/quizzard-quiz-core";
import { FOUND_KEY, MAX_KEPT_CHARS, keepInEntry, keepWhileTyping } from "../../app/entry-keep.ts";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { FIND_FROM, matchingQuestions } from "../question-find.ts";
import type { DeskPart } from "./desk.ts";
import { selectQuestion } from "./selection.ts";

/** The field and what it found. */
export interface OutlineFind extends DeskPart {
  /** The questions of a round that match what is typed; `null` = nothing is searched. */
  found(round: Round): ReadonlySet<string> | null;
}

/** The questions of a round that match the text. */
function matches(app: App, round: Round, text: string): ReadonlySet<string> {
  return matchingQuestions(text, round.questions.map((question, index) => ({ id: question.id, number: index + 1, text: app.env.registries.kinds.get(question.kind)?.summary(question) ?? "" })));
}

/** The first question found, in play order. */
function firstFound(app: App, quiz: Quiz, text: string): string | undefined {
  return quiz.rounds.flatMap((round) => [...matches(app, round, text)])[0];
}

/**
 * Draws the field.
 * @param app - the mounted creator
 * @param onChange - brings the outline up to date with what was found
 */
export function outlineFind(app: App, onChange: () => void): OutlineFind {
  const { t, view } = app;
  const quizId = app.current?.quiz.id ?? "";
  const input = h("input", { type: "search", class: "quiz-input", autocomplete: "off", enterkeyhint: "go", "aria-label": t("round.find"), placeholder: t("round.find"), title: t("round.findPlaceholder"), "data-find-question": "" });
  input.value = view.found?.round === quizId ? view.found.text : "";
  const none = h("p", { class: "quiz-hint", role: "status", "data-find-none": "" });
  const element = h("div", { class: "quiz-find quiz-desk-find" }, input, none);
  const set = (text: string): void => {
    view.found = { round: quizId, text };
    onChange();
  };
  input.addEventListener("input", () => { set(input.value); });
  keepWhileTyping(input, () => { keepInEntry(FOUND_KEY, input.value === "" ? null : { round: quizId, text: input.value.slice(0, MAX_KEPT_CHARS) }); }, app);
  input.addEventListener("keydown", (event) => {
    const quiz = app.current?.quiz;
    if (event.key === "Escape" && input.value !== "") {
      event.preventDefault();
      input.value = "";
      set("");
    }
    const first = event.key === "Enter" && quiz ? firstFound(app, quiz, input.value) : undefined;
    if (first === undefined) return;
    event.preventDefault();
    selectQuestion(app, first, `[data-focus="question:${first}"]`);
  });
  const isOn = (): boolean => !element.hidden && input.value.trim() !== "";
  return {
    element,
    found: (round) => (isOn() ? matches(app, round, input.value) : null),
    update() {
      const quiz = app.current?.quiz;
      if (!quiz) return;
      element.hidden = totals(quiz).questions < FIND_FROM && input.value === "";
      none.textContent = isOn() && firstFound(app, quiz, input.value) === undefined ? t("round.findNone") : "";
    },
  };
}
