// Closing a window of the bar's menu (windows.ts) from the workspace, which does not load the windows for it.
import type { App } from "../../app/state.ts";

/**
 * Closes the open window of the bar's menu, if there is one.
 * @param app - the mounted creator
 */
export function closeQuizWindow(app: App): void {
  app.host.querySelector("[data-quiz-window]")?.closest("dialog")?.close();
}
