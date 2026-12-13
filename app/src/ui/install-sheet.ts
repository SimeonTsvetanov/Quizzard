// The install sheet's content (loaded on the first tap of Install, install.ts): the app's icon and name, what installing
// gives, an Install button while the browser's own prompt is kept, and — always — this browser's own steps, so a tap
// never ends in nothing (Moni 2026-12-13, DECISIONS 2026-12-13).
import { app } from "../config.ts";
import { getLanguage, t } from "../i18n/index.ts";
import { h } from "./dom.ts";
import { hasPrompt, onPromptArrived } from "./install-prompt.ts";
import { installSheetTexts } from "./install-sheet-texts.ts";
import { installBrowser } from "./install-steps.ts";

/** What the sheet's Install button does. */
export interface InstallSheetParts {
  /** Asks the browser's kept prompt (install.ts); false when none is kept any more. */
  readonly install: () => boolean;
}

/**
 * Builds the install sheet's body in the language on show.
 * @remarks The Install button shows only while a prompt is kept and comes back when the browser hands over a new one.
 */
export function installSheetBody({ install }: InstallSheetParts): Node[] {
  const words = installSheetTexts[getLanguage()];
  const button = h("button", { class: "button button--primary install-sheet-button", type: "button" }, t("shell.install.action"));
  button.hidden = !hasPrompt();
  button.addEventListener("click", () => {
    install();
    button.hidden = true; // its prompt is used; a new one shows the button again
  });
  const stop = onPromptArrived(() => {
    if (!button.isConnected) {
      stop(); // the sheet is gone
      return;
    }
    button.hidden = false;
  });
  const browser = installBrowser({ userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints });
  return [
    h("div", { class: "install-sheet-app" },
      h("img", { class: "install-sheet-icon", src: `${import.meta.env.BASE_URL}pwa-96x96.png`, alt: "", width: "48", height: "48" }),
      h("div", {}, h("p", { class: "install-sheet-name" }, app.name), h("p", { class: "hint" }, words.gain))),
    button,
    h("h3", {}, words.stepsTitle),
    h("ol", { class: "install-sheet-steps", "data-install-steps": browser }, ...words.steps[browser].map((step) => h("li", {}, step))),
  ];
}
