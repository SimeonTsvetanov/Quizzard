// What's new: the changelog's lines in a dialog, once after an update and from the menu. The lines are loaded when
// the dialog opens (a chunk of their own, with the code that reads their Markdown: changelog-line.ts): they grow with
// every release and Home's first load never needs them.
import { app } from "../config.ts";
import { prefs } from "../storage/index.ts";
import { h } from "./dom.ts";
import { openDialog } from "./dialog.ts";
import { getLanguage, t } from "../i18n/index.ts";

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

/** Shown once automatically after an update (not on the very first visit). */
export function maybeShowWhatsNew(): void {
  const seen = prefs.get<string | null>("last-seen-version", null);
  if (seen === null) { prefs.set("last-seen-version", app.version); return; }
  if (seen !== app.version) void openWhatsNew();
}
