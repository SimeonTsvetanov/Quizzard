// The line over the columns for the two things the whole quiz has to say, each until it is closed or done: what an
// assistant's answer had adjusted, and the files the quiz still waits for. Empty, it takes no room. A tip of the wizard
// floats under the bar instead (workspace.css): it goes at the first press, and nothing may move under that press.
import { canPlay } from "@simeonts/quizzard-quiz-core";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { adjustedNote } from "../adjusted-note.ts";
import { tipBubble } from "../tips.ts";
import { waitedFor } from "../waiting.ts";
import { wantedLine } from "../wanted-lines.ts";
import type { DeskPart } from "./desk.ts";
import { focusHook } from "./focus-hook.ts";

/** One tip a visit, about what the bar holds: first how to play on a TV, at the next visit what Export makes. */
function barTip(app: App): HTMLElement | null {
  const { headerActions } = app.context.slots;
  const at = (hook: string) => () => headerActions.querySelector<HTMLElement>(hook);
  return tipBubble(app, "tv", { focusAfter: at("[data-play-quiz]") }) ?? tipBubble(app, "export", { focusAfter: at("[data-quiz-more]"), words: "desk.exportTip" });
}

/** The files the quiz waits for, as one string: another one means another line. */
function waiting(app: App): string {
  const { registries } = app.env;
  const questions = app.current?.quiz.rounds.flatMap((round) => round.questions) ?? [];
  return questions.filter((question) => waitedFor(question, "question", registries) ?? waitedFor(question, "answer", registries)).map((question) => question.id).join(" ");
}

/**
 * Draws the line and, once a visit, a tip.
 * @param app - the mounted creator
 */
export function deskNotes(app: App): DeskPart {
  const lines = h("div", { class: "quiz-desk-lines" });
  const element = h("div", { class: "quiz-desk-notes" }, lines);
  let shown = "";
  let hasTipped = false;
  const update = (): void => {
    const quiz = app.current?.quiz;
    if (!quiz) return;
    // Drawn anew only when it says something else, so its buttons keep the focus.
    const now = `${waiting(app)}|${app.view.adjusted?.text ?? ""}`;
    if (now !== shown) {
      const focus = focusHook(lines);
      lines.replaceChildren(...[adjustedNote(app, quiz), wantedLine(app, quiz)].filter((line) => line !== null));
      if (focus !== null) lines.querySelector<HTMLElement>(focus)?.focus();
    }
    shown = now;
    if (hasTipped || app.view.guided !== null || !canPlay(quiz, app.env.registries)) return;
    hasTipped = true;
    const tip = barTip(app);
    if (tip) element.append(tip);
  };
  update();
  return { element, update };
}
