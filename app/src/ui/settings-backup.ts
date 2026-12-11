// Settings' backup (settings.ts): Export my data saves one file of every tool's saved data and the app's own; Import
// reads such a file, checks all of it, then asks before it replaces anything.
import { app } from "../config.ts";
import { dataAreas } from "../miniapps/registry.ts";
import { planArea, readArea, type AreaImport } from "../storage/areas.ts";
import { exportAll, readImport, type ImportPlan } from "../storage/index.ts";
import { t } from "../i18n/index.ts";
import { formatBytes, h } from "./dom.ts";
import { confirmAction } from "./confirm.ts";
import { showToast } from "./toast.ts";

/** Import error code → message (codes come from storage `readImport`). */
function importErrorMessage(code: string): string {
  switch (code) {
    case "NOT_THIS_APP": return t("shell.settings.importWrongApp", { name: app.name });
    case "IMPORT_TOO_BIG": return t("shell.settings.importTooBig");
    default: return t("shell.settings.importFailed");
  }
}

/** Checks the picked file against the registry's areas; rejects with an import error code (storage `readImport`). */
function checkImport(picked: File): Promise<ImportPlan> {
  const areas = dataAreas();
  const planTool = (id: string, data: unknown): AreaImport | null => {
    const target = areas.find((candidate) => candidate.id === id && candidate.entry !== undefined);
    return target === undefined ? null : planArea(target.area, data);
  };
  return readImport(picked, planTool);
}

/**
 * Import button + its hidden file input. The file is read and checked first; only a file that can be imported asks
 * before it replaces the data (audit 2026-12-11 F-11) — a wrong or broken file is answered at once, nothing asked.
 * @returns the button, and the file input to place beside it
 */
export function importButton(): [HTMLButtonElement, HTMLInputElement] {
  const file = h("input", { type: "file", accept: "application/json,.json", hidden: "" });
  const button = h("button", { class: "button", type: "button" }, t("shell.settings.import"));
  button.addEventListener("click", () => { file.click(); });
  file.addEventListener("change", () => {
    const picked = file.files?.[0];
    file.value = "";
    if (!picked) return;
    checkImport(picked).then(async (plan) => {
      const confirmed = await confirmAction({
        title: t("shell.settings.importTitle"), message: t("app.data.importMessage", { name: app.name, file: picked.name }),
        confirm: t("shell.settings.importConfirm"),
      });
      if (!confirmed) return;
      // The open mini-app leaves first (it saves on its way out) and comes back with the imported data.
      document.dispatchEvent(new Event("app:data-clearing"));
      try {
        showToast({ message: t("shell.settings.imported", { count: plan.write() }) });
      } finally {
        document.dispatchEvent(new Event("app:data-cleared"));
      }
    }, (e: unknown) => {
      showToast({ message: importErrorMessage(e instanceof Error ? e.message : ""), tone: "error" });
    });
  });
  return [button, file];
}

/** Saves the export file and says so: its name and size (audit 2026-12-11 F-10). */
export function exportData(): void {
  const tools = Object.fromEntries(dataAreas().filter((item) => item.entry !== undefined).map((item) => [item.id, readArea(item.area)]));
  const blob = exportAll(tools);
  const name = `${app.id}-data-${new Date().toISOString().slice(0, 10)}.json`;
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); }, 1000);
  showToast({ message: t("app.data.exported", { file: name, size: formatBytes(blob.size) }) });
}
