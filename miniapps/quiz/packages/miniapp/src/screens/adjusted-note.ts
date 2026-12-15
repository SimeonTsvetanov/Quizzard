// What an assistant's answer lost or had changed on the way in, said on the quiz until the person closes the note or
// leaves the quiz (audit 2026-12-11, A-06): a toast of two seconds is gone at the next tap, and "1 tiebreak question
// left out" must be read. The words come from screens/ai/adjusted.ts when the answer is taken (ai/jobs.ts and the
// other jobs); this only draws them. A reload would drop it unread: updates wait until it is closed or the quiz is left
// (app/must-read.ts).
import type { Quiz } from "@simeonts/quizzard-quiz-core";
import { MUST_READ_ATTRIBUTE } from "../app/must-read.ts";
import type { App } from "../app/state.ts";
import { iconButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";

/**
 * Keeps what an answer had adjusted for the quiz it went into; nothing is kept when nothing was adjusted.
 * @param app - the mounted creator
 * @param quizId - the quiz the answer went into
 * @param text - the sentence of screens/ai/adjusted.ts (`""` = nothing adjusted)
 */
export function keepAdjusted(app: App, quizId: string, text: string): void {
  app.view.adjusted = text === "" ? null : { quiz: quizId, text };
}

/**
 * The note over the quiz's panes; `null` when the last answer taken into this quiz needed nothing adjusted.
 * @param app - the mounted creator
 * @param quiz - the quiz on show
 */
export function adjustedNote(app: App, quiz: Quiz): HTMLElement | null {
  const kept = app.view.adjusted;
  if (kept?.quiz !== quiz.id) return null;
  const close = iconButton("x", app.t("ai.adjustedClose"), { "data-adjusted-close": "" });
  const note = h("div", { class: "quiz-adjusted", role: "note", "data-adjusted": "", [MUST_READ_ATTRIBUTE]: "" }, icon("info", 20), h("p", {}, kept.text), close);
  close.addEventListener("click", () => {
    app.view.adjusted = null;
    // The note goes; the focus goes on to the screen's title, never to the page itself.
    note.remove();
    [...app.host.querySelectorAll<HTMLElement>("[data-screen-title]")].find((title) => title.getClientRects().length > 0)?.focus();
  });
  return note;
}
