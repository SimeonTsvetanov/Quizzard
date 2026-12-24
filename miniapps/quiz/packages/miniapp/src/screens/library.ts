// The library (SPEC F1): every quiz on this device as a card — a little deck that is thicker the
// more questions it holds — with "New quiz" on top (its window asks for a name and a language: new-quiz-window.ts).
// Open, rename in place, duplicate, delete (asks when the quiz has something in it, then offers Undo). The
// first visit is an empty state, not a blank page: its main button plays a sample quiz (screens/samples.ts),
// which stays one quiet button away below the cards.
import { QUIZ_FILE_EXTENSION, QUIZ_FILE_MIME, QUIZ_NAME_MAX, renameQuiz } from "@simeonts/quizzard-quiz-core";
import { MAX_KEPT_CHARS, QUERY_KEY, keepInEntry, keepWhileTyping } from "../app/entry-keep.ts";
import { loadLibrary } from "../app/library-load.ts";
import type { App } from "../app/state.ts";
import { openFilePicker, updateHold, whileHeld } from "../dom/update-hold.ts";
import { iconButton, labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { bytesText, changedText, wholeMinutes } from "../format.ts";
import { allowClips, askBeforeClips, waitsForTap } from "../storage/clip-consent.ts";
import { takeGame } from "../storage/game.ts";
import type { QuizSummary } from "../storage/store.ts";
import { aiButton } from "./ai-door.ts";
import { addButton, emptyState } from "./common.ts";
import { samplesButton } from "./samples-door.ts";
import { tipBubble, withUndoTip } from "./tips.ts";
import { trustLine } from "./trust-line.ts";

/**
 * How thick a quiz's deck is drawn: 0 (one card) to 3, by its number of questions.
 * @param questions - questions in the quiz
 */
export function stackOf(questions: number): number {
  if (questions <= 0) return 0;
  if (questions <= 5) return 1;
  return questions <= 15 ? 2 : 3;
}

/** Opens the "New quiz" window; its code is loaded with the first press. */
function openNewQuiz(app: App): void {
  void import("./new-quiz-window.ts").then(({ openNewQuizWindow }) => { if (!app.signal.aborted) openNewQuizWindow(app); }).catch(() => {
    if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" });
  });
}

/**
 * "New quiz" (its window: screens/new-quiz-window.ts), "Open a quiz file" and "Make a quiz with AI".
 * An empty library leads with "Play a sample quiz", its one main button (DESIGN-2026-12-05 §5 #2).
 */
function headActions(app: App, { isEmpty }: { readonly isEmpty: boolean }): HTMLElement {
  const create = isEmpty ? labelButton("plus", app.t("library.new"), { class: "button", "data-new-quiz": "" }) : addButton(app.t("library.new"), "data-new-quiz");
  create.setAttribute("aria-haspopup", "dialog");
  create.addEventListener("click", () => { openNewQuiz(app); });
  const first = isEmpty ? [samplesButton(app, "button button--primary quiz-samples-open", app.t("samples.open"))] : [];
  // "Connect an assistant" stands here only while its beta switch is on (agent/agent.ts).
  return h("div", { class: "quiz-head-actions" }, ...first, create, openFileButton(app), aiButton(app, "quiz"), joinLink(app), ...(app.agent ? [app.agent.entry()] : []));
}

/**
 * "Join a game" (online PLAN ON-08c; Moni 2026-12-17: in Quizzes, not on Home or in the app menu): a team's phone opens the
 * join page, where the room's PIN from the big screen is typed. A plain link: the page is the site's own `/join`, told
 * the app's language (the page would take the browser's).
 */
function joinLink(app: App): HTMLElement {
  return h("a", { class: "button quiz-button", href: new URL(`${import.meta.env.BASE_URL}join/?lang=${app.lang}`, location.origin).href, "data-join-game": "" }, icon("phone"), h("span", {}, app.t("library.join")));
}

async function rename(app: App, id: string, name: string): Promise<void> {
  app.view.renaming = null;
  const loaded = await app.store.get(id);
  const cleaned = name.trim();
  if (loaded.ok && cleaned !== "" && cleaned !== loaded.quiz.name) await app.store.put(renameQuiz(loaded.quiz, cleaned), loaded.media);
  await loadLibrary(app, `[data-focus="quiz:${id}"]`);
}

/**
 * Copies a quiz under a new name. A quiz that came from a file and still waits for the person's tap before its free clips
 * are downloaded hands that wait on to its copy: the copy names the same clips, and nobody asked for them here either.
 * @param app - the mounted creator
 * @param line - the quiz's line
 */
export async function duplicate(app: App, line: QuizSummary): Promise<void> {
  const { prefs } = app.context.storage;
  const copy = await app.store.duplicate(line.id, app.t("library.copyName", { name: line.name }));
  if (copy && waitsForTap(prefs, line.id)) askBeforeClips(prefs, copy.id);
  await loadLibrary(app, copy ? `[data-focus="quiz:${copy.id}"]` : undefined);
  if (copy) app.context.shell.toast(app.t("library.duplicated", { name: copy.name }));
}

/**
 * Deletes a quiz and what this device keeps about it — the game that was being played with it, its wait for the tap
 * before free clips, and the changes an assistant made to it that could still be taken back (agent/agent-kept.ts):
 * asks first when it has rounds; Undo writes all of it back exactly as it was.
 * @param app - the mounted creator
 * @param line - the quiz's line
 */
export async function remove(app: App, line: QuizSummary): Promise<void> {
  const { t } = app;
  const { prefs } = app.context.storage;
  if (line.rounds > 0 || line.problem !== undefined) {
    const isConfirmed = await app.context.shell.confirm({ title: t("library.deleteTitle", { name: line.name }), text: t("library.deleteText"), confirm: t("library.deleteConfirm"), cancel: t("cancel"), danger: true });
    if (!isConfirmed || app.signal.aborted) return;
  }
  const before = await app.store.get(line.id);
  // The quiz's media files are held as handles until the Undo offer is gone: Undo puts them back too.
  const files = await app.store.media(line.id).catch(() => new Map<string, Blob>());
  const game = takeGame(prefs, line.id);
  const waits = waitsForTap(prefs, line.id);
  allowClips(prefs, line.id);
  // Asked for only on a device that keeps such a change (the key of storage/agent-switch.ts `AGENT_UNDOS_KEY`, written
  // out: importing that module here cuts it out of the first open's chunks into one the service worker does not keep,
  // and the creator would not open offline — scripts/size-check.ts). Without a connection the next opening drops them.
  const changes = prefs.get<unknown>("agent.undos", null) === null ? null : await import("../agent/agent.ts").then((kept) => kept.takeQuizUndos(app, line.id), () => null);
  await app.store.delete(line.id);
  await loadLibrary(app, "[data-new-quiz]");
  const undo = (): void => {
    if (!before.ok) return;
    game.putBack();
    if (waits) askBeforeClips(prefs, line.id);
    changes?.();
    void app.store.bring(before, files).then(() => loadLibrary(app, `[data-focus="quiz:${line.id}"]`));
  };
  const message = t("library.deleted", { name: line.name });
  // The Undo tip rides on the first toast that has an Undo (shown once per device).
  if (before.ok) app.context.shell.toast(withUndoTip(app, message), { action: { label: t("undo"), run: undo } });
  else app.context.shell.toast(message);
}

function renameForm(app: App, line: QuizSummary): HTMLElement {
  const { t } = app;
  const field = h("input", { type: "text", class: "quiz-input", maxlength: String(QUIZ_NAME_MAX), autocomplete: "off", enterkeyhint: "done", "aria-label": t("library.nameLabel"), "data-focus": `rename:${line.id}` });
  field.value = line.name;
  const done = h("button", { type: "submit", class: "button button--primary" }, t("done"));
  const form = h("form", { class: "quiz-card-rename" }, field, done);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void rename(app, line.id, field.value);
  });
  field.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    app.view.renaming = null;
    app.draw(`[data-focus="quiz:${line.id}"]`);
  });
  return form;
}

/** The words of a card: name, what is in it, when it changed and its size — or why it cannot be opened. */
function cardText(app: App, line: QuizSummary): HTMLElement[] {
  const { t, lang } = app;
  const shown = line.name === "" ? t("library.unnamed") : line.name;
  // Clamped to three lines with an ellipsis (styles/library.css); the whole name is its tooltip.
  const name = h("span", { class: "quiz-card-name", title: shown }, shown);
  if (line.problem !== undefined) return [name, h("span", { class: "quiz-card-meta" }, t(line.problem === "newer" ? "library.newer" : "library.damaged"))];
  const content = [t("count.rounds", { count: line.rounds }), t("count.questions", { count: line.questions }), t("count.minutes", { count: wholeMinutes(line.seconds) })].join(" · ");
  const changed = t("library.changed", { when: changedText(line.updatedAt, lang) });
  return [name, h("span", { class: "quiz-card-meta" }, content), h("span", { class: "quiz-card-meta quiz-card-meta--quiet" }, `${changed} · ${bytesText(line.bytes, lang)}`)];
}

function card(app: App, line: QuizSummary): HTMLElement {
  const { t } = app;
  const item = h("li", { class: "quiz-card", "data-quiz": line.id, "data-stack": String(stackOf(line.questions)) });
  const mark = h("span", { class: "quiz-card-mark", "aria-hidden": "true" }, icon(line.problem === undefined ? "deck" : "alert", 24));
  if (app.view.renaming === line.id) {
    item.append(mark, renameForm(app, line));
    return item;
  }
  const body = h("span", { class: "quiz-card-body" }, ...cardText(app, line));
  const actions = h("div", { class: "quiz-card-actions" });
  if (line.problem === undefined) {
    const open = h("button", { type: "button", class: "quiz-card-open", "data-focus": `quiz:${line.id}` }, mark, body);
    open.addEventListener("click", () => { app.open({ screen: "quiz", quiz: line.id }); });
    const renameButton = iconButton("pencil", t("library.rename", { name: line.name }));
    renameButton.addEventListener("click", () => {
      app.view.renaming = line.id;
      app.draw(`[data-focus="rename:${line.id}"]`);
      app.host.querySelector<HTMLInputElement>(`[data-focus="rename:${line.id}"]`)?.select();
    });
    const copy = iconButton("copy", t("library.duplicate", { name: line.name }));
    copy.addEventListener("click", () => { void duplicate(app, line); });
    item.append(open);
    actions.append(renameButton, copy);
  } else {
    item.append(h("div", { class: "quiz-card-open", "data-focus": `quiz:${line.id}` }, mark, body));
  }
  const trash = iconButton("trash", t("library.delete", { name: line.name }), { class: "quiz-danger" });
  trash.addEventListener("click", () => { void remove(app, line); });
  actions.append(trash);
  item.append(actions);
  return item;
}

/** Opens a picked or dropped quiz file, with updates held off until it is stored; the quiz-file code comes with the first. */
function openFile(app: App, file: File): void {
  void whileHeld(updateHold(app.context), () => import("../quizfile/open.ts").then(({ openQuizFile }) => openQuizFile(app, file))).catch(() => {
    if (!app.signal.aborted) app.context.shell.toast(app.t("file.openFailed"), { tone: "error" });
  });
}

/** "Open a quiz file": the system's file picker behind a button. */
function openFileButton(app: App): HTMLElement {
  const input = h("input", { type: "file", class: "visually-hidden", accept: `${QUIZ_FILE_EXTENSION},${QUIZ_FILE_MIME},application/octet-stream`, tabindex: "-1", "aria-hidden": "true", "data-open-file-input": "" });
  input.addEventListener("change", () => {
    const [file] = input.files ?? [];
    input.value = "";
    if (file) openFile(app, file);
  });
  const button = labelButton("folder", app.t("file.open"), { class: "button", "data-open-file": "" });
  button.addEventListener("click", () => { openFilePicker(input, updateHold(app.context)); });
  return h("span", { class: "quiz-open-file" }, button, input);
}

/** A quiz file dropped anywhere on the library is opened (a computer's way). */
function takeDrops(app: App, screen: HTMLElement): void {
  const isFile = (event: DragEvent): boolean => event.dataTransfer?.types.includes("Files") ?? false;
  screen.addEventListener("dragover", (event) => {
    if (!isFile(event)) return;
    event.preventDefault();
    screen.setAttribute("data-over", "");
  });
  for (const name of ["dragleave", "dragend", "drop"]) screen.addEventListener(name, () => { screen.removeAttribute("data-over"); });
  screen.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    event.preventDefault();
    openFile(app, file);
  });
}

/** From this many quizzes the library has a search field. */
export const SEARCH_FROM = 6;

/**
 * Whether a quiz's name matches what was typed: every typed word is somewhere in it, whatever the case.
 * @param name - the quiz's name
 * @param query - the search text
 */
export function matches(name: string, query: string): boolean {
  const hay = name.toLocaleLowerCase();
  return query.toLocaleLowerCase().split(/\s+/).every((word) => hay.includes(word));
}

/** The search field: it hides the cards whose names do not match, as it is typed in; the text survives a redraw. */
function searchField(app: App, list: HTMLElement): HTMLElement {
  const { t } = app;
  const field = h("input", { type: "search", class: "quiz-input", autocomplete: "off", enterkeyhint: "search", "aria-label": t("library.search"), placeholder: t("library.search"), "data-search": "", "data-focus": "search" });
  const none = h("p", { class: "quiz-hint", role: "status", "data-search-none": "" });
  field.value = app.view.query;
  const apply = (): void => {
    app.view.query = field.value;
    const lines = app.library === null || app.library === "error" ? [] : app.library;
    let shown = 0;
    for (const item of list.querySelectorAll<HTMLElement>("[data-quiz]")) {
      const line = lines.find((one) => one.id === item.getAttribute("data-quiz"));
      item.hidden = line !== undefined && !matches(line.name, field.value.trim());
      if (!item.hidden) shown += 1;
    }
    none.textContent = shown === 0 ? t("library.searchNone", { text: field.value.trim() }) : "";
  };
  field.addEventListener("input", apply);
  keepWhileTyping(field, () => { keepInEntry(QUERY_KEY, field.value === "" ? null : field.value.slice(0, MAX_KEPT_CHARS)); }, app);
  apply();
  return h("div", { class: "quiz-search" }, h("span", { class: "quiz-search-mark", "aria-hidden": "true" }, icon("search", 18)), field, none);
}

/**
 * Draws the library.
 * @param app - the mounted creator; `app.library` holds the lines (`null` while they load)
 */
export function libraryScreen(app: App): HTMLElement {
  const { t, library } = app;
  const title = h("h1", { class: "quiz-title", id: "quiz-library-title", tabindex: "-1", "data-screen-title": "" }, t("library.title"));
  const screen = h("section", { class: "quiz-screen quiz-library", "aria-labelledby": "quiz-library-title", "data-screen": "library" });
  takeDrops(app, screen);
  if (library === null) {
    screen.setAttribute("aria-busy", "true");
    screen.append(h("div", { class: "quiz-head" }, title));
    return screen;
  }
  if (library === "error") {
    screen.append(h("div", { class: "quiz-head" }, title), emptyState({ icon: "alert", title: t("library.errorTitle"), text: t("library.errorText") }));
    return screen;
  }
  if (library.length === 0) {
    const empty = emptyState({ hasWizard: true, title: t("library.emptyTitle"), text: t("library.emptyText"), action: headActions(app, { isEmpty: true }) });
    empty.append(trustLine(app));
    // The wizard of the empty state speaks once on this device, pointing at the sample (Top 10 #7).
    const tip = tipBubble(app, "library", { place: "below-wizard", focusAfter: () => app.host.querySelector("[data-samples]") });
    if (tip) empty.querySelector(".quiz-empty-wizard")?.after(tip);
    screen.append(h("div", { class: "quiz-head" }, title), empty);
    return screen;
  }
  const list = h("ul", { class: "quiz-cards" }, ...library.map((line) => card(app, line)));
  screen.append(h("div", { class: "quiz-head" }, title, h("p", { class: "quiz-sub" }, t("library.sub", { count: library.length })), headActions(app, { isEmpty: false })));
  if (library.length >= SEARCH_FROM) screen.append(searchField(app, list));
  screen.append(list, samplesButton(app, "button quiz-samples-link", t("samples.find")));
  return screen;
}
