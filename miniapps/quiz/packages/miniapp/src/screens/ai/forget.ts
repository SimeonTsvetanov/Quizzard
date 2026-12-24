// "Forget answers from earlier AI quizzes" under the form of an AI window (window.ts): empties the answers kept for the
// assistant to avoid (storage/ai-avoid.ts) and nothing else — "Clear" next to Quizzes in Settings would delete every quiz
// too. A list of hints is cheap to lose and Undo brings it back, so it happens at once with an Undo toast (ui-patterns §4).
import "./texts.ts";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { countAvoid, forgetAnswers } from "../../storage/ai-avoid.ts";

/**
 * Builds the quiet button that forgets the kept answers; hidden while none are kept, it shows how many there are.
 * @param app - the mounted creator
 * @param next - the heading of the next step: it takes the focus once the pressed button hides, so the focus is never
 * lost and the window does not jump; Undo shows the button again and gives it the focus back
 */
export function forgetButton(app: App, next: HTMLElement): HTMLButtonElement {
  const { t } = app;
  const { prefs } = app.context.storage;
  const button = h("button", { type: "button", class: "button quiz-ai-forget", "data-ai-forget": "" });
  const show = (): void => {
    const count = countAvoid(prefs);
    button.hidden = count === 0;
    button.textContent = t("ai.forget", { count });
  };
  button.addEventListener("click", () => {
    const count = countAvoid(prefs);
    const undo = forgetAnswers(prefs);
    app.context.shell.toast(t("ai.forgotten", { count }), {
      action: {
        label: t("undo"),
        run: () => {
          undo();
          show();
          // The toast gives the focus back before Undo runs, while the button is still hidden: it takes it here.
          button.focus();
        },
      },
    });
    show();
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: "nearest" });
  });
  show();
  return button;
}
