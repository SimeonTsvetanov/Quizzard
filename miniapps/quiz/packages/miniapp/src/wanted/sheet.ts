// The sheet "Files to add" (agents media SPEC §7; lazy, opened from the quiz screen's line): every file the quiz waits
// for, one under the other, with one pick for all of them at the top. It only shows the checklist (checklist.ts) and
// passes the presses on; closing it stops nothing (after-close.ts).
import "../styles/sheet.css";
import "../styles/wanted.css";
import type { App } from "../app/state.ts";
import { iconButton, labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { openFilePicker, updateHold } from "../dom/update-hold.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import { followAfterClose } from "./after-close.ts";
import { type AskView, createAsk } from "./ask.ts";
import { type Checklist, checklistOf } from "./checklist.ts";
import { type Listening, createListening } from "./listen.ts";
import { type RowActions, type RowView, acceptOf, createRowView } from "./row-view.ts";
import type { WantedRow } from "./rows.ts";

/** The parts of the sheet that change. */
interface Parts {
  readonly dialog: HTMLDialogElement;
  readonly title: HTMLElement;
  /** "Choose all at once" with its hint. */
  readonly all: HTMLElement;
  readonly allButton: HTMLButtonElement;
  readonly unfit: HTMLElement;
  readonly ask: AskView;
  readonly rows: HTMLElement;
  readonly status: HTMLElement;
  readonly done: HTMLButtonElement;
}

/** Stops following the files of a sheet that was closed: open again, it shows them itself. */
const FOLLOWING = new WeakMap<Checklist, () => void>();

/** A hidden file field; `onFiles` is told of what was picked. */
function filePicker(app: App, hook: string, onFiles: (files: readonly File[]) => void): { readonly input: HTMLInputElement; open(): void } {
  const input = h("input", { type: "file", class: "visually-hidden", tabindex: "-1", "aria-hidden": "true", [hook]: "" });
  input.addEventListener("change", () => {
    const files = [...(input.files ?? [])];
    input.value = ""; // the same file can be picked again after it was not taken
    if (files.length > 0) onFiles(files);
  });
  return { input, open: () => { openFilePicker(input, updateHold(app.context)); } };
}

/** The sheet's elements, empty. */
function build(app: App, list: Checklist, answered: (key: string | null) => void): Parts {
  const words = WANTED_WORDS[app.lang];
  const title = h("h2", { class: "quiz-sheet-title", id: "quiz-wanted-title", tabindex: "-1" }, words.title);
  const allButton = labelButton("folder", words.all, { class: "button button--primary", "data-wanted-all": "" });
  const all = h("div", { class: "quiz-wanted-all" }, allButton, h("p", { class: "quiz-hint" }, words.allHint));
  const unfit = h("p", { class: "quiz-field-error", role: "status", "data-wanted-unfit": "" });
  const ask = createAsk({ app, list, answered });
  const rows = h("ol", { class: "quiz-wanted-rows" });
  const status = h("p", { class: "quiz-wanted-status", role: "status", "data-wanted-status": "" });
  const done = labelButton(null, app.t("done"), { "data-wanted-done": "" });
  const close = iconButton("x", app.t("menu.close"), { "data-sheet-close": "" });
  const dialog = h("dialog", { class: "quiz-sheet quiz-wanted-sheet", "aria-labelledby": title.id, "data-wanted-sheet": "" },
    h("div", { class: "quiz-sheet-head" }, title, close),
    h("div", { class: "quiz-wanted-body" }, all, unfit, ask.element, rows),
    h("div", { class: "quiz-sheet-actions quiz-wanted-foot" }, status, done));
  for (const button of [close, done]) button.addEventListener("click", () => { dialog.close(); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  return { dialog, title, all, allButton, unfit, ask, rows, status, done };
}

/** What the rows' buttons do. */
function rowActions(app: App, list: Checklist, listening: Listening, signal: AbortSignal, pick: (row: WantedRow) => void): RowActions {
  /** A clip that is about to change is not heard on. */
  const hush = ({ key }: WantedRow): void => { if (listening.key === key) listening.stop(); };
  return {
    listening,
    pick,
    canRecut: (row) => list.canRecut(row),
    cancel: ({ key }) => { list.cancel(key); },
    recut(row) {
      hush(row);
      void list.recut(row.key, signal).catch((error: unknown) => {
        // Kept for the reports from phones: the window could not be loaded or the clip not stored.
        console.error("Quizmage: the clip could not be cut", error);
        app.context.shell.toast(app.t("cut.failed"), { tone: "error" });
      });
    },
    takeOff(row) {
      hush(row);
      list.takeOff(row.key);
    },
  };
}

/** Draws the sheet as the checklist is now; `key` = only that row's cut went on. */
function createDrawing(app: App, list: Checklist, parts: Parts, actions: RowActions): (key: string | null) => void {
  const words = WANTED_WORDS[app.lang];
  const views = new Map<string, RowView>();
  const viewOf = (row: WantedRow): RowView => {
    const view = views.get(row.key) ?? createRowView(app, row, actions);
    views.set(row.key, view);
    return view;
  };
  const drawAround = (rows: readonly WantedRow[]): void => {
    const { all, allButton, done, unfit, ask, status } = parts;
    const filled = rows.filter(({ state }) => state.kind === "filled").length;
    const isAllIn = filled === rows.length;
    ask.update();
    unfit.textContent = list.unfit().length === 0 ? "" : words.unfit(list.unfit());
    const text = isAllIn ? words.allDone : words.progress(filled, rows.length);
    if (status.textContent !== text) status.textContent = text; // said once, not at every change
    done.classList.toggle("button--primary", isAllIn);
    const hadFocus = document.activeElement === allButton;
    all.hidden = isAllIn || rows.length < 2;
    if (all.hidden && hadFocus) done.focus();
  };
  return (key) => {
    const rows = list.rows();
    for (const row of rows) if (key === null || row.key === key) viewOf(row).update(row);
    if (key !== null) return;
    const elements = rows.map((row) => viewOf(row).element);
    // Put in again only when the rows themselves changed: a moved element loses the focus.
    if (elements.length !== parts.rows.children.length || elements.some((element, index) => parts.rows.children[index] !== element)) parts.rows.replaceChildren(...elements);
    drawAround(rows);
  };
}

/** Draws the screen under a closed sheet when something changed; the focus goes back to the line, or on to Play when it is gone. */
function drawScreen(app: App): void {
  app.draw('[data-focus="wanted-add"]');
  if (app.host.contains(document.activeElement)) return;
  app.host.querySelector<HTMLElement>('[data-focus="play"]')?.focus();
  if (!app.host.contains(document.activeElement)) app.host.querySelector<HTMLElement>("[data-screen-title]")?.focus();
}

/**
 * Wires the end of the sheet: closed by the person, or removed with the screen under it (Back). Updates of the app are
 * held off until then: a reload would close it and forget the files that are not assigned yet.
 */
function endWith(app: App, list: Checklist, dialog: HTMLDialogElement, stop: () => void): void {
  const release = updateHold(app.context)();
  const quizBefore = app.current?.quiz;
  const cleanupBefore = app.view.cleanup;
  let isOver = false;
  const end = (): void => {
    if (isOver) return;
    isOver = true;
    app.view.cleanup = cleanupBefore;
    stop();
    release();
    if (list.isBusy()) FOLLOWING.set(list, followAfterClose(app, list));
  };
  app.view.cleanup = () => {
    end();
    cleanupBefore?.();
  };
  dialog.addEventListener("close", () => {
    const wasOver = isOver;
    end();
    dialog.remove();
    if (!wasOver && !app.signal.aborted && app.current?.quiz !== quizBefore) drawScreen(app);
    else if (!wasOver) app.host.querySelector<HTMLElement>('[data-focus="wanted-add"]')?.focus();
  });
}

/**
 * Opens the sheet.
 * @param app - the mounted creator, with the quiz open
 * @param quizId - the quiz
 */
export function openWantedSheet(app: App, quizId: string): void {
  const list = checklistOf(app, quizId);
  FOLLOWING.get(list)?.();
  const over = new AbortController();
  let picked: WantedRow | null = null;
  const parts: Parts = build(app, list, (key) => {
    // After an answer: the next file, else the row the last one went to, else the sheet.
    if (!parts.ask.element.hidden) parts.ask.focus();
    else (key === null ? parts.title : (parts.rows.querySelector<HTMLElement>(`[data-wanted-row="${CSS.escape(key)}"] button`) ?? parts.title)).focus();
  });
  const many = filePicker(app, "data-wanted-files", (files) => {
    list.pickMany(files);
    if (!parts.ask.element.hidden) parts.ask.focus();
  });
  many.input.multiple = true;
  const one = filePicker(app, "data-wanted-one", ([file]) => { if (picked && file) list.fill(picked.key, file); });
  const listening = createListening((id) => app.media.url(id), () => { draw(null); });
  const actions = rowActions(app, list, listening, over.signal, (row) => {
    picked = row;
    one.input.accept = acceptOf([row.slot.wanted.type]);
    one.open();
  });
  const draw = createDrawing(app, list, parts, actions);
  parts.allButton.addEventListener("click", () => {
    many.input.accept = acceptOf([...new Set(list.rows().map(({ slot }) => slot.wanted.type))]);
    many.open();
  });
  parts.all.before(many.input, one.input);
  const unsubscribe = list.subscribe(draw);
  draw(null);
  endWith(app, list, parts.dialog, () => {
    unsubscribe();
    listening.stop();
    over.abort();
  });
  app.host.append(parts.dialog);
  parts.dialog.showModal();
  parts.title.focus();
}
