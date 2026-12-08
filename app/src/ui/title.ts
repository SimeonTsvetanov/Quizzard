// The window title of each screen: Home's search title in the language on show, a tool's name, task progress.
import { app, pageTitle } from "../config.ts";
import { getLanguage, t } from "../i18n/index.ts";

/** Whether the app runs installed, where the window shows the bare name (set once by {@link initTitle}). */
let isInstalled = false;

/** Returns Home's title: the bare name in the installed app's window, else "{name} — …" in the language on show. */
function homeTitle(): string {
  return isInstalled ? app.name : pageTitle(app, getLanguage());
}

/**
 * Sets Home's title for the start: the installed app's window gets the bare name, the tab "{name} — …", the search
 * title the static HTML already carries. No title rotation (PLAN §2).
 */
export function initTitle(): void {
  isInstalled = matchMedia("(display-mode: standalone)").matches;
  document.title = homeTitle();
}

/**
 * Sets the title of the screen on show: Home's title in the language on show (also after a switch in place), or
 * `<part> — {name}` inside a mini-app (PLAN §1.1 item 6).
 * @param part - the mini-app's name or its own part (`context.shell.setTitle`); `null` = Home
 */
export function setScreenTitle(part: string | null): void {
  document.title = part === null ? homeTitle() : `${part} — ${app.name}`;
}

/** While a task runs: "45% · App"; when done in a background tab: "✓ Done · App". */
export function setTitleProgress(percent: number | "done"): void {
  if (percent === "done") document.title = document.hidden ? t("shell.progress.done", { name: app.name }) : app.name;
  else document.title = `${String(Math.round(percent))}% · ${app.name}`;
}
