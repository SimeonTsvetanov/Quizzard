// What's new: the changelog's lines in a dialog, once after an update and from the menu. The lines are loaded when
// the dialog opens (a chunk of their own, with the code that reads their Markdown: changelog-line.ts): they grow with
// every release and Home's first load never needs them.
import { app } from "../config.ts";
import { prefs } from "../storage/index.ts";
import { h } from "./dom.ts";
import { openDialog } from "./dialog.ts";
import { t } from "../i18n/index.ts";

/** Opens What's new once its lines are loaded; resolves with the dialog open. */
export async function openWhatsNew(): Promise<void> {
  prefs.set("last-seen-version", app.version);
  const [{ default: changelog }, { changelogLine }] = await Promise.all([import("../generated/changelog.json"), import("./changelog-line.ts")]);
  openDialog("whats-new", t("shell.whatsNew.title"), changelog.map((v) =>
    h("section", {}, h("h3", {}, `${v.version}${v.date ? ` · ${v.date}` : ""}`), h("ul", { class: "whats-new-list" }, ...v.items.map(changelogLine)))));
}

/** Shown once automatically after an update (not on the very first visit). */
export function maybeShowWhatsNew(): void {
  const seen = prefs.get<string | null>("last-seen-version", null);
  if (seen === null) { prefs.set("last-seen-version", app.version); return; }
  if (seen !== app.version) void openWhatsNew();
}
