// The lines in the library that say an assistant made a quiz while Quizmage was closed (agents SPEC §4d): one for
// each quiz added from the inbox, with "Open", "Remove" — the library's own delete, with its Undo — and a way to put
// the line away; while the quiz waits for files only the person has, the line says how many. The lines are kept with the
// inbox's own storage (storage/agent-inbox.ts): after a reload the person still sees what came while nobody was there, and
// from which assistant, until they open it, remove it or close the line. Like the banner (banner.ts) the element is the
// assistant's own: `App.draw` replaces the creator's children, so it puts itself back after each drawing of the library,
// under the banner. A quiz the person deleted or opened meanwhile has no line any more.
import { wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { iconButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { withName } from "../i18n/agent.ts";
import { type InboxStore, inboxStore } from "../storage/agent-inbox.ts";
import type { QuizSummary } from "../storage/store.ts";
import { type AgentState, type Arrived, agentWords, tellChanged } from "./session.ts";
import { createWorkspace } from "./workspace.ts";

/** The lines' storage, set when they are mounted. */
const stores = new WeakMap<AgentState, InboxStore>();

/** Takes a quiz's line away, for good. */
function forget(state: AgentState, quizId: string): void {
  const index = state.arrived.findIndex((one) => one.quizId === quizId);
  if (index >= 0) state.arrived.splice(index, 1);
  void stores.get(state)?.keepLines(state.arrived);
  tellChanged(state);
}

/** Deletes the quiz as the library's own delete does (the toast offers Undo); its line goes unless the app could not delete now. */
async function remove(state: AgentState, quizId: string): Promise<void> {
  const { app } = state;
  const workspace = createWorkspace(app, { services: state.services, keeper: state.keeper, words: () => agentWords(app), isStopped: () => false });
  const outcome = await workspace.remove(quizId);
  if (outcome.ok || outcome.reason === "gone") forget(state, quizId);
}

/** How many files a quiz waits for that only the person can add: not the free clips the app still fetches by itself. */
async function filesToAdd({ app }: AgentState, quizId: string): Promise<number> {
  const loaded = await app.store.get(quizId);
  return loaded.ok ? wantedFiles(loaded.quiz, app.env.registries).filter(({ wanted }) => wanted.free === undefined || wanted.freeState !== undefined).length : 0;
}

/** Counts the files the quizzes of the lines wait for, each again when its quiz was changed. */
function createCounts(state: AgentState, counted: () => void): (quizId: string) => number {
  const known = new Map<string, { readonly updatedAt: string; readonly files: number }>();
  return (quizId) => {
    const { library } = state.app;
    const updatedAt = Array.isArray(library) ? (library as readonly QuizSummary[]).find((quiz) => quiz.id === quizId)?.updatedAt : undefined;
    const last = known.get(quizId);
    if (updatedAt !== undefined && last?.updatedAt !== updatedAt) {
      known.set(quizId, { updatedAt, files: last?.files ?? 0 });
      void filesToAdd(state, quizId).then((files) => {
        if (known.get(quizId)?.updatedAt !== updatedAt) return;
        known.set(quizId, { updatedAt, files });
        counted();
      }).catch(() => undefined); // because the line is right without the number too
    }
    return known.get(quizId)?.files ?? 0;
  };
}

/** The number in words; nothing for none. */
function filesText(state: AgentState, files: number): readonly string[] {
  const words = agentWords(state.app);
  if (files === 0) return [];
  return [" ", files === 1 ? words.inboxFile : words.inboxFiles.replace("{{n}}", () => String(files))];
}

/** One quiz's line. */
function line(state: AgentState, arrived: Arrived, name: string, files: number): HTMLElement {
  const { app } = state;
  const words = agentWords(app);
  const shown = name.trim() === "" ? app.t("library.unnamed") : name;
  const made = arrived.host === undefined ? withName(words.inboxMade, shown) : withName(words.inboxMadeBy.replace("{{host}}", () => arrived.host ?? ""), shown);
  const text = h("p", { class: "quiz-agent-arrived-text" }, made, ...filesText(state, files), ...(arrived.isShort ? [" ", words.inboxShort] : []));
  const open = h("button", { type: "button", class: "button button--primary", "data-agent-arrived-open": "" }, words.inboxOpen);
  open.addEventListener("click", () => {
    forget(state, arrived.quizId);
    app.open({ screen: "quiz", quiz: arrived.quizId });
  });
  const drop = h("button", { type: "button", class: "button", "data-agent-arrived-remove": "" }, words.inboxRemove);
  drop.addEventListener("click", () => { void remove(state, arrived.quizId); });
  const close = iconButton("x", app.t("menu.close"), { "data-agent-arrived-close": "" });
  close.addEventListener("click", () => { forget(state, arrived.quizId); });
  return h("div", { class: "quiz-agent-arrived", role: "group", "aria-label": shown, "data-agent-arrived": arrived.quizId }, text, h("div", { class: "quiz-agent-arrived-buttons" }, open, drop, close));
}

/**
 * Keeps the lines on show in the library while there is a quiz to tell of.
 * @param state - what "Connect an assistant" keeps for the creator
 * @param store - where the lines are kept between visits; the device's own inbox storage when left out
 */
export function mountNotice(state: AgentState, store: InboxStore = inboxStore()): void {
  const { app } = state;
  stores.set(state, store);
  const element = h("div", { class: "quiz-agent-notice", role: "status", "data-agent-inbox": "" });
  /** What the lines on show were drawn from. */
  let drawn = "";
  const sync = (): void => {
    const library = app.library === null || app.library === "error" ? null : app.library;
    // A quiz that is no longer in the library (deleted, also by this line's "Remove") has nothing to tell of.
    const gone = library === null ? [] : state.arrived.filter((one) => !library.some((quiz) => quiz.id === one.quizId));
    for (const one of gone) state.arrived.splice(state.arrived.indexOf(one), 1);
    if (gone.length > 0) void store.keepLines(state.arrived);
    if (app.signal.aborted || state.arrived.length === 0 || app.route.screen !== "library") {
      state.notice = null;
      drawn = "";
      element.remove();
      return;
    }
    const names = state.arrived.map((one) => library?.find((quiz) => quiz.id === one.quizId)?.name ?? one.name);
    const files = state.arrived.map((one) => countOf(one.quizId));
    const key = JSON.stringify([app.lang, state.arrived, names, files]);
    if (key !== drawn) {
      drawn = key;
      element.replaceChildren(...state.arrived.map((one, index) => line(state, one, names[index] ?? one.name, files[index] ?? 0)));
    }
    state.notice = element;
    const { banner } = state;
    if (banner?.isConnected === true) {
      if (banner.nextElementSibling !== element) banner.after(element);
    } else if (app.host.firstElementChild !== element) app.host.prepend(element);
  };
  const countOf = createCounts(state, sync);
  const drawings = new MutationObserver(sync);
  drawings.observe(app.host, { childList: true });
  state.changed.add(sync);
  app.signal.addEventListener("abort", () => {
    drawings.disconnect();
    sync();
  }, { once: true });
  sync();
  // The lines of earlier visits: a quiz that came while nobody was there is still told of after a reload.
  void store.lines().then((kept) => {
    const known = new Set(state.arrived.map((one) => one.quizId));
    state.arrived.unshift(...kept.filter((one) => !known.has(one.quizId)));
    if (kept.length > 0) tellChanged(state);
  });
}
