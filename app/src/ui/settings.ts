import { LANGUAGE_NAMES, app, languageChoiceName } from "../config.ts";
import { dataAreas, miniAppName, type DataArea } from "../miniapps/registry.ts";
import { areaSize, clearArea, clearDatabases, databasesSize, planArea, readArea, type AreaImport } from "../storage/areas.ts";
import { clearAll, estimate, exportAll, isPersisted, readImport, requestPersist, type ImportPlan } from "../storage/index.ts";
import { getLanguage, setLanguage, t } from "../i18n/index.ts";
import { formatBytes, h } from "./dom.ts";
import { openDialog, redrawDialog } from "./dialog.ts";
import { confirmAction } from "./confirm.ts";
import { applyTheme, getTheme, type Theme } from "./theme.ts";
import { applyBackdrop, getBackdrop, type Backdrop } from "./scene.ts";
import { showToast } from "./toast.ts";

/** iOS-style grouped section: small title above a card (design → ui-patterns §12). */
const group = (title: string, ...content: Node[]): HTMLElement =>
  h("section", { class: "group" }, h("h3", { class: "group-title" }, title), h("div", { class: "group-card" }, ...content));
/** Label left, value right; wraps under each other when narrow. */
const row = (label: string, value: HTMLElement): HTMLElement => h("div", { class: "row" }, h("span", { class: "row-label" }, label), value);

/** One option of a segmented control; `note` is a smaller line under the label ("(Beta)"). */
interface SegmentOption { readonly value: string; readonly label: string; readonly note?: string; readonly lang?: string }

function segmented(name: string, legend: string, options: readonly SegmentOption[], current: string, onPick: (v: string) => void): HTMLFieldSetElement {
  const set = h("fieldset", { class: "segmented" }, h("legend", { class: "visually-hidden" }, legend));
  for (const o of options) {
    const input = h("input", { type: "radio", name, value: o.value, id: `${name}-${o.value}` });
    input.checked = current === o.value;
    input.addEventListener("change", () => { onPick(o.value); });
    set.append(h("label", { for: `${name}-${o.value}`, ...(o.lang ? { lang: o.lang } : {}) }, input, o.label, ...(o.note ? [h("span", { class: "segmented-note" }, o.note)] : [])));
  }
  return set;
}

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
 */
function importButton(): [HTMLButtonElement, HTMLInputElement] {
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
function exportData(): void {
  const tools = Object.fromEntries(dataAreas().filter((item) => item.entry !== undefined).map((item) => [item.id, readArea(item.area)]));
  const blob = exportAll(tools);
  const name = `${app.id}-data-${new Date().toISOString().slice(0, 10)}.json`;
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); }, 1000);
  showToast({ message: t("app.data.exported", { file: name, size: formatBytes(blob.size) }) });
}

/** The row's name: the mini-app's, or "Quizmage settings" for the shell's own area. */
const areaName = (item: DataArea): string => (item.entry === undefined ? t("app.data.shell", { name: app.name }) : miniAppName(item.entry));

/**
 * Deletes saved data, always after a confirm: one mini-app's area, or everything when `only` is absent.
 * The open mini-app is unmounted around it (router/screen.ts), so it cannot save its old state again.
 */
function confirmClear(only?: DataArea): void {
  const texts = only === undefined
    ? { title: t("shell.settings.clearTitle"), message: t("app.data.clearAllMessage", { name: app.name }) }
    : { title: t("app.data.clearOneTitle", { tool: areaName(only) }), message: t("app.data.clearOneMessage", { tool: areaName(only) }) };
  void confirmAction({ ...texts, confirm: t("shell.settings.clearConfirm") }).then(async (confirmed) => {
    if (!confirmed) return;
    document.dispatchEvent(new Event("app:data-clearing"));
    try {
      const cleared = (only === undefined ? dataAreas() : [only]).filter((item) => item.entry !== undefined);
      for (const item of cleared) clearArea(item.area);
      await Promise.all(cleared.map((item) => clearDatabases(item.area)));
      if (only === undefined) await clearAll();
      showToast({ message: only === undefined ? t("shell.settings.cleared") : t("app.data.clearedOne", { tool: areaName(only) }) });
    } catch {
      showToast({ message: t("shell.settings.clearFailed") }); // e.g. storage blocked by the browser
    } finally {
      document.dispatchEvent(new Event("app:data-cleared"));
    }
    // The sizes changed: show the sheet again when it is still the one on screen.
    if (document.querySelector('dialog[data-dialog="settings"][open]')) openSettings();
  });
}

/** Shows a row's size and — for a mini-app with saved data — its own Clear. */
function fillRow(line: HTMLElement, value: HTMLElement, item: DataArea, size: number): void {
  value.textContent = size === 0 ? t("app.data.empty") : formatBytes(size);
  if (item.entry === undefined || size === 0 || line.querySelector(".row-button") !== null) return;
  const clear = h("button", { class: "row-button", type: "button", "aria-label": t("app.data.clearOneLabel", { tool: areaName(item) }) }, t("app.data.clearOne"));
  clear.addEventListener("click", () => { confirmClear(item); });
  line.append(clear);
}

/**
 * One row per storage area: name, size and its own Clear. An area with IndexedDB databases (the quiz
 * creator) is measured asynchronously: its row shows "…" until the size is known.
 */
function dataRows(): HTMLElement[] {
  return dataAreas().map((item) => {
    const size = areaSize(item.area);
    const value = h("span", { class: "row-value" });
    const line = h("div", { class: "row row--action", "data-area": item.id }, h("span", { class: "row-label" }, areaName(item)), value);
    if ((item.area.databases ?? []).length === 0) {
      fillRow(line, value, item, size);
      return line;
    }
    value.textContent = "…";
    void databasesSize(item.area).then((bytes) => { fillRow(line, value, item, size + bytes); });
    return line;
  });
}

/** "Delete all data" — quiet style (never the loudest button), always confirmed. */
function clearButton(): HTMLButtonElement {
  const button = h("button", { class: "button button--destructive", type: "button" }, t("shell.settings.clear"));
  button.addEventListener("click", () => { confirmClear(); });
  return button;
}

/**
 * The language choice. Each by its own name, never translated, marked "(Beta)" while app.config `betaLanguages` lists
 * it (languages PLAN G-06). The sheet is redrawn in place once the switch settled — in the new language, or in the old
 * one with the failure announced — unless it was closed meanwhile (a language's words may arrive after Escape).
 */
function languageChoice(): HTMLFieldSetElement {
  const choice = segmented("lang", t("shell.language.label"),
    // The name, and " (Beta)" — what languageChoiceName adds — on a line of its own (settings.css).
    app.languages.map((l) => ({ value: l, label: LANGUAGE_NAMES[l], note: languageChoiceName(app, l).slice(LANGUAGE_NAMES[l].length), lang: l })),
    getLanguage(), (v) => {
      void setLanguage(v as (typeof app.languages)[number]).then((outcome) => {
        const sheet = choice.closest<HTMLDialogElement>("dialog[open]");
        if ((outcome !== "shown" && outcome !== "failed") || sheet === null) return;
        redrawDialog(sheet, t("shell.settings.title"), settingsBody());
        sheet.querySelector<HTMLElement>(`#lang-${getLanguage()}`)?.focus(); // the choice replaced the focused one
      });
    });
  return choice;
}

/** Opens the Settings sheet: theme, language, saved data per tool, storage (usage, keep, export/import) and delete-all. */
export function openSettings(): void {
  openDialog("settings", t("shell.settings.title"), settingsBody());
}

/** The Settings sheet's content in the language on show. */
function settingsBody(): Node[] {
  const theme = segmented("theme", t("shell.theme.label"),
    (["system", "light", "dark"] as const satisfies readonly Theme[]).map((v) => ({ value: v, label: t(`shell.theme.${v}`) })),
    getTheme(), (v) => { applyTheme(v as Theme, true); });
  const backdrop = segmented("backdrop", t("shell.backdrop.label"),
    (["scene", "simple"] as const satisfies readonly Backdrop[]).map((v) => ({ value: v, label: t(`shell.backdrop.${v}`) })),
    getBackdrop(), (v) => { applyBackdrop(v as Backdrop, true); });
  // Language picker only when the app ships more than one language (app-shell rule 9).
  const language = languageChoice();

  const used = h("span", { class: "row-value" }, "…");
  const kept = h("span", { class: "row-value" }, "…");
  void estimate().then((e) => { used.textContent = e ? formatBytes(e.usage) : t("shell.settings.usedNA"); });
  void isPersisted().then((ok) => { kept.textContent = ok ? t("shell.settings.keptYes") : t("shell.settings.keptNo"); });

  const keep = h("button", { class: "button", type: "button" }, t("shell.settings.keep"));
  keep.addEventListener("click", () => {
    void requestPersist().then((ok) => {
      kept.textContent = ok ? t("shell.settings.keptYes") : t("shell.settings.keptNo");
      if (!ok) showToast({ message: t("shell.settings.keptDenied") });
    });
  });
  const exportBtn = h("button", { class: "button", type: "button" }, t("shell.settings.export"));
  exportBtn.addEventListener("click", exportData);
  const [importBtn, file] = importButton();
  const clear = clearButton();

  return [
    group(t("shell.theme.label"), theme),
    group(t("shell.backdrop.label"), backdrop),
    ...(app.languages.length > 1 ? [group(t("shell.language.label"), language)] : []),
    group(t("app.data.title"), ...dataRows()),
    h("p", { class: "group-note" }, t("app.data.note")),
    group(t("shell.settings.storage"),
      row(t("shell.settings.usedLabel"), used),
      row(t("shell.settings.keptLabel"), kept),
      h("div", { class: "button-stack" }, keep, exportBtn, importBtn), file),
    h("p", { class: "group-note" }, t("app.data.exportNote")),
    group(t("shell.settings.danger"), h("div", { class: "button-stack" }, clear)),
  ];
}
