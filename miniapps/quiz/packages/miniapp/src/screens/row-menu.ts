// The "⋯" of a round or a question — on its card or row in the phone's steps and in the workspace's outline alike:
// everything that can be done with it, in one list (card-menu.ts, loaded with the first press).
import type { App } from "../app/state.ts";
import { openMore } from "./card-actions.ts";
import { isOnDesk } from "./common.ts";
import { duplicate, enterQuestion, moveTo, moveToRound, placeOf, playFrom, preview, remove } from "./question-moves.ts";
import { copyRound, liveRound, moveRoundTo, playFromRound, previewRound, removeRound } from "./round-moves.ts";

/** Where the focus goes after a move, inside the thing moved: its row in the outline, its handle on a card. */
function moved(app: App): string {
  return isOnDesk(app) ? "[data-focus]" : "[data-drag]";
}

/** Copies a question. In the workspace the copy is selected; a card's list shows it in its place. */
function copyQuestion(app: App, id: string): void {
  const at = placeOf(app, id)?.index ?? 0;
  const made = duplicate(app, id);
  if (made === undefined) return;
  const focus = `[data-focus="question:${made}"]`;
  if (!isOnDesk(app)) {
    app.draw(focus);
    return;
  }
  enterQuestion(app, made, "replace", focus);
  app.context.shell.toast(app.t("desk.duplicated", { n: at + 2 }));
}

/**
 * Opens the list of a question.
 * @param app - the mounted creator
 * @param id - the question
 * @param anchor - the button pressed: on a wide window the list opens beside it
 */
export function questionMore(app: App, id: string, anchor: HTMLElement): void {
  openMore(app, ({ openQuestionMenu }) => {
    const now = placeOf(app, id);
    if (!now) return;
    openQuestionMenu(app, {
      ...now, isCompact: true, anchor,
      move: (to) => { moveTo(app, id, to, moved(app)); },
      moveToRound: (roundId) => { moveToRound(app, id, roundId); },
      duplicate: () => { copyQuestion(app, id); },
      remove: () => { remove(app, id); },
      preview: () => { preview(app, id); },
      playFrom: () => { playFrom(app, id); },
    });
  });
}

/**
 * Opens the list of a round, or of the tiebreak.
 * @param app - the mounted creator
 * @param id - the round
 * @param anchor - the button pressed: on a wide window the list opens beside it
 */
export function roundMore(app: App, id: string, anchor: HTMLElement): void {
  openMore(app, ({ openRoundMenu }) => {
    const now = liveRound(app, id);
    if (!now) return;
    const hasQuestions = now.round.questions.length > 0;
    openRoundMenu(app, {
      ...now, isCompact: true, anchor,
      move: (to) => { moveRoundTo(app, id, to, moved(app)); },
      duplicate: () => { copyRound(app, id); },
      remove: () => { void removeRound(app, id); },
      preview: hasQuestions ? () => { previewRound(app, now.round); } : null,
      playFrom: hasQuestions ? () => { playFromRound(app, id); } : null,
    });
  });
}
