// "Print answers" (lazy: loaded with the first press): the host's sheet for the table — every round
// with its questions, answers, explanations, host notes and points, black on white, a round to a
// page; the tiebreak questions after them, under their own heading. The sheet is drawn into the tool's element, shown only to the printer (styles/print.css and
// the shell's `data-print-sheet` rule), handed to the browser's print dialog and removed afterwards.
import "../styles/print.css";
import { type Question, type Quiz, type Round, effectivePoints, effectiveSeconds, isApart } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { slideLabels } from "../format.ts";
import { pointsText } from "../render/slide.ts";

/** One labelled line of a question: nothing when there is no text. */
function line(label: string, text: string, hook: string): HTMLElement | null {
  return text.trim() === "" ? null : h("p", { class: "quiz-print-line", [hook]: "" }, h("b", {}, `${label}: `), text);
}

function questionBlock(app: App, round: Round, question: Question, index: number): HTMLElement {
  const { t, env } = app;
  const labels = slideLabels(t, app.lang);
  const kind = env.registries.kinds.get(question.kind);
  const answer = env.registries.answers.get(question.answer.type)?.revealText(question.answer, labels) ?? "";
  const prompt = question.prompt.trim() === "" ? (kind?.summary(question) ?? "") : question.prompt;
  // A tiebreak question plays for no points: its time alone.
  const seconds = labels.seconds(effectiveSeconds(round, question));
  const facts = isApart(round, env.registries.rounds) ? seconds : `${pointsText(effectivePoints(round, question), labels)} · ${seconds}`;
  const parts = [
    h("p", { class: "quiz-print-question" }, h("b", {}, `${String(index + 1)}. `), prompt === "" ? t("print.noText") : prompt, h("span", { class: "quiz-print-facts" }, ` (${facts})`)),
    line(t("print.answer"), answer === "" ? t("print.noAnswer") : answer, "data-print-answer"),
    line(t("print.explanation"), question.explanation ?? "", "data-print-explanation"),
    line(t("print.note"), question.note ?? "", "data-print-note"),
  ];
  return h("li", { class: "quiz-print-item", "data-print-question": question.id }, ...parts.filter((part) => part !== null));
}

/** A played round: "Round 2/5 · History", its questions, time and points. */
function roundBlock(app: App, round: Round, index: number, total: number): HTMLElement {
  const { t } = app;
  const labels = slideLabels(t, app.lang);
  return questionsBlock(app, round,
    // A round without a name is its number alone (A-09), never "Round 2/5 · ".
    h("h2", {}, [`${t("round.number", { n: index + 1 })}/${String(total)}`, round.name.trim()].filter((part) => part !== "").join(" · ")),
    `${t("count.questions", { count: round.questions.length })} · ${labels.seconds(round.defaults.seconds)} · ${pointsText(round.defaults.points, labels)}`);
}

/** The tiebreak questions: "Tiebreak questions · Tiebreak", no number and no points (TIEBREAK-PLAN §2). */
function tiebreakBlock(app: App, round: Round): HTMLElement {
  const { t } = app;
  const block = questionsBlock(app, round,
    h("h2", {}, [t("tiebreak.section"), round.name.trim()].filter((part) => part !== "").join(" · ")),
    `${t("count.questions", { count: round.questions.length })} · ${slideLabels(t, app.lang).seconds(round.defaults.seconds)}`);
  block.setAttribute("data-print-tiebreak", "");
  return block;
}

/** A round's section: its heading, the line under it, its rules and its questions. */
function questionsBlock(app: App, round: Round, heading: HTMLElement, meta: string): HTMLElement {
  const { t } = app;
  const block = h("section", { class: "quiz-print-round", "data-print-round": round.id }, heading, h("p", { class: "quiz-print-meta" }, meta));
  if ((round.rules ?? "").trim() !== "") block.append(h("p", { class: "quiz-print-line" }, h("b", {}, `${t("print.rules")}: `), round.rules ?? ""));
  block.append(h("ol", { class: "quiz-print-list" }, ...round.questions.map((question, at) => questionBlock(app, round, question, at))));
  return block;
}

/**
 * Builds the host's sheet of a quiz.
 * @param app - the mounted creator
 * @param quiz - the quiz to print
 */
export function hostSheet(app: App, quiz: Quiz): HTMLElement {
  const kinds = app.env.registries.rounds;
  const rounds = quiz.rounds.filter((round) => round.questions.length > 0 && !isApart(round, kinds));
  const apart = quiz.rounds.filter((round) => round.questions.length > 0 && isApart(round, kinds));
  return h("article", { class: "quiz-print", "data-print-sheet": "", lang: app.lang },
    h("h1", {}, quiz.name.trim() === "" ? app.t("quiz.unnamed") : quiz.name),
    h("p", { class: "quiz-print-meta" }, app.t("print.title")),
    ...rounds.map((round, index) => roundBlock(app, round, index, rounds.length)),
    ...apart.map((round) => tiebreakBlock(app, round)));
}

/**
 * Prints the host's sheet of the open quiz.
 * @param app - the mounted creator
 * @param quiz - the quiz
 */
export function printAnswers(app: App, quiz: Quiz): void {
  app.host.querySelector("[data-print-sheet]")?.remove();
  const sheet = hostSheet(app, quiz);
  app.host.prepend(sheet); // first: the print stylesheet hides what follows it
  const done = (): void => { sheet.remove(); };
  window.addEventListener("afterprint", done, { once: true });
  app.signal.addEventListener("abort", done, { once: true });
  window.print();
}
