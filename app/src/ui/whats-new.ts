// What's new: the changelog's lines in a dialog, once after an update and from the menu. The lines are loaded when
// the dialog opens (a chunk of their own): they grow with every release and Home's first load never needs them.
import { app } from "../config.ts";
import { prefs } from "../storage/index.ts";
import { h } from "./dom.ts";
import { openDialog } from "./dialog.ts";
import { t } from "../i18n/index.ts";

/** A changelog line: what stands between two `**` is strong, the rest is plain text. */
function line(text: string): HTMLElement {
  return h("li", {}, ...text.split("**").map((part, index) => (index % 2 === 1 ? h("strong", {}, part) : part)));
}

/** Opens What's new once its lines are loaded; resolves with the dialog open. */
export async function openWhatsNew(): Promise<void> {
  prefs.set("last-seen-version", app.version);
  const { default: changelog } = await import("../generated/changelog.json");
  openDialog("whats-new", t("shell.whatsNew.title"), changelog.map((v) =>
    h("section", {}, h("h3", {}, `${v.version}${v.date ? ` · ${v.date}` : ""}`), h("ul", {}, ...v.items.map(line)))));
}

/** Shown once automatically after an update (not on the very first visit). */
export function maybeShowWhatsNew(): void {
  const seen = prefs.get<string | null>("last-seen-version", null);
  if (seen === null) { prefs.set("last-seen-version", app.version); return; }
  if (seen !== app.version) void openWhatsNew();
}
