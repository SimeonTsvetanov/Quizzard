// A quiz without a round: the choice of its first round stands where its question will stand, drawn as the start and not as
// a dialog, with an assistant as the quiet second way. A quiz that kept its tiebreak alone starts here too.
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { icon } from "../../dom/icons.ts";
import { aiButton } from "../ai-door.ts";
import type { Desk } from "./desk.ts";
import type { Pane } from "./pane.ts";

/** The round kinds as cards; the first, the standard round, is the usual start. */
function kindCards(app: App, box: HTMLElement): void {
  void import("../round-chooser.ts").then(({ addRoundOf, choosableKinds }) => {
    if (app.signal.aborted) return;
    box.replaceChildren(...choosableKinds(app).map((kind, index) => {
      const card = h("button", { type: "button", class: `button quiz-start-kind ${index === 0 ? "button--primary" : ""}`.trim(), [`data-pick-${kind.id}`]: "" },
        icon(kind.icon, 22), h("span", { class: "quiz-start-words" }, h("span", { class: "quiz-start-name" }, app.t(kind.label)), h("span", { class: "quiz-start-text" }, app.t(kind.text))));
      card.addEventListener("click", () => { void addRoundOf(app, kind); });
      return h("li", {}, card);
    }));
  }).catch(() => { if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" }); });
}

/**
 * Draws the start of an empty quiz.
 * @param desk - what the workspace's parts share
 */
export function startPane({ app }: Desk): Pane {
  const { t } = app;
  const kinds = h("ul", { class: "quiz-start-kinds", "data-start-kinds": "" });
  const middle = h("section", { class: "quiz-desk-form quiz-desk-start", "aria-labelledby": "quiz-start-title" },
    h("div", { class: "quiz-desk-form-body", "data-scroller": "" },
      h("h2", { class: "quiz-start-title", id: "quiz-start-title", tabindex: "-1", "data-screen-title": "" }, t("desk.start")),
      h("p", { class: "quiz-hint" }, t("desk.startText")),
      kinds,
      h("div", { class: "quiz-desk-foot-ai" }, aiButton(app, "round"))));
  kindCards(app, kinds);
  return { middle, side: h("div"), update: () => undefined, follow: () => undefined, go: () => undefined, stop: () => undefined };
}
