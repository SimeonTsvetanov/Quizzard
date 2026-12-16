// A screen of several questions on the phone (PLAN ON-06c; SPEC O3, §4b; mock-ups P4f, P4f-kb): the Golden pyramid's four
// on one screen as the stage shows them — each with its number on the round's gold, its words and the player's field
// under them, each field opening its own entry window and saving itself (pyramid.ts) — and one save line for the screen
// pinned to the bottom bar, which says „Записано“ only while no answer of the screen is on its way (states.ts).
import type { AnswerFault, Given, PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { h } from "../dom.ts";
import { type PadView, screenStatusOf } from "../states.ts";
import type { Say } from "../views/frame.ts";
import { pyramidRow } from "./pyramid.ts";
import { statusLine } from "./status.ts";

/** What a screen of several questions is made with. */
export interface ScreenPadContext {
  readonly say: Say;
  /** The first question on show (the show's `q`). */
  readonly first: PhoneQuestion;
  /** The questions on show in their order, the first one too. */
  readonly questions: readonly PhoneQuestion[];
  /** Gives an answer to one of them (`null` clears it); the reason when it was not sent. */
  readonly give: (question: PhoneQuestion, given: Given | null) => AnswerFault | null;
  /** Whether the room is out of reach now. */
  readonly isAway: () => boolean;
}

/** A screen of several questions: its parts, and how it is drawn from each question's pad view. */
export interface ScreenPad {
  readonly body: readonly Node[];
  readonly actions: readonly Node[];
  /** The questions' entry windows, over the screen (see `Pad.layers`). */
  readonly layers: readonly Node[];
  /** Draws every question from its pad view, in the show's order, and the screen's one save line. */
  readonly update: (views: readonly PadView[]) => void;
  readonly dispose: () => void;
}

/**
 * Creates the pyramid's screen of several questions: a hint, the questions with their fields, one save line.
 * @param context - the page's words, the questions on show and the `give` action
 */
export function pyramidScreen(context: ScreenPadContext): ScreenPad {
  const { say, questions, give, isAway } = context;
  const rows = questions.map((question, place) => {
    const words = h("h2", { class: "join-pyramid-text" }, question.text);
    return pyramidRow({ say, question, words, place, isAway, give: (given) => give(question, given) });
  });
  const status = statusLine({ say, question: context.first, change: "pad.changeMany" });
  return {
    body: [h("p", { class: "join-text" }, say("pad.listHintMany")), h("ol", { class: "join-pyramid" }, ...rows.map(({ row }) => row))],
    layers: rows.map(({ dialog }) => dialog),
    actions: [status.element],
    update: (views) => {
      rows.forEach((row, index) => {
        const view = views[index];
        if (view !== undefined) row.update(view);
      });
      status.show(screenStatusOf(views));
    },
    dispose: () => { for (const row of rows) row.dispose(); },
  };
}
