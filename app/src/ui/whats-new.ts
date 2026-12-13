// What's new: the changelog's lines in a dialog, from the menu and from the "Updated to …" note after an update. The lines are loaded when
// the dialog opens (a chunk of their own, with the code that reads their Markdown: changelog-line.ts): they grow with
// every release and Home's first load never needs them.
import { app } from "../config.ts";
import { prefs } from "../storage/index.ts";
import { h } from "./dom.ts";
import { openDialog } from "./dialog.ts";
import { getLanguage, t } from "../i18n/index.ts";
import { IDLE_EVENT, isBusy } from "../state.ts";
import { showToast } from "./toast.ts";

/**
 * Opens What's new once its lines are loaded; resolves with the dialog open. The changelog is written in English only:
 * its sections say so with `lang="en"` (WCAG 3.1.2), and in another language a line above them says it in words, as
 * the policy pages' note does (audit 2026-12-11 F-05).
 */
export async function openWhatsNew(): Promise<void> {
  prefs.set("last-seen-version", app.version);
  const [{ default: changelog }, { changelogLine }] = await Promise.all([import("../generated/changelog.json"), import("./changelog-line.ts")]);
  const note = getLanguage() === "en" ? [] : [h("p", { class: "policy-note" }, t("shell.whatsNew.inEnglish"))];
  openDialog("whats-new", t("shell.whatsNew.title"), [...note, ...changelog.map((v) =>
    h("section", { lang: "en" }, h("h3", {}, `${v.version}${v.date ? ` · ${v.date}` : ""}`), h("ul", { class: "whats-new-list" }, ...v.items.map(changelogLine))))]);
}

/**
 * After an update (never on the very first visit): a note "Updated to {{version}}" with What's new, at the first quiet
 * moment — the page visible, the launch splash over, nothing busy — on any screen; it waits behind an Undo (a background
 * note). What's new no longer opens by itself (Moni 2026-12-13, DECISIONS 2026-12-13): the note, the menu and the footer
 * version open it.
 */
export function noteUpdate(): void {
  const seen = prefs.get<string | null>("last-seen-version", null);
  if (seen === null) prefs.set("last-seen-version", app.version);
  if (seen === null || seen === app.version) return;
  whenQuiet(() => {
    prefs.set("last-seen-version", app.version);
    const action = { label: t("shell.menu.whatsNew"), run: () => { void openWhatsNew(); } };
    showToast({ message: t("shell.update.updated", { version: app.version }), action, background: true, overTools: true });
  });
}

/** Runs `run` once the page is visible, the splash is over and nothing is busy — at once if it is so now. */
function whenQuiet(run: () => void): void {
  const root = document.documentElement;
  const isQuiet = (): boolean => document.visibilityState === "visible" && !root.hasAttribute("data-splash") && !isBusy();
  if (isQuiet()) {
    run();
    return;
  }
  const splash = new MutationObserver(() => { check(); });
  const check = (): void => {
    if (!isQuiet()) return;
    splash.disconnect();
    document.removeEventListener("visibilitychange", check);
    document.removeEventListener(IDLE_EVENT, check);
    run();
  };
  splash.observe(root, { attributes: true, attributeFilter: ["data-splash"] });
  document.addEventListener("visibilitychange", check);
  document.addEventListener(IDLE_EVENT, check);
}
