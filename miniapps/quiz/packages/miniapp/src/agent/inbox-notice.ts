// The lines in the library that say an assistant made a quiz while Quizmage was closed (agents SPEC §4d): one for
// each quiz added from the inbox in this visit, with "Open", "Remove" — the library's own delete, with its Undo — and
// a way to put the line away. Like the banner (banner.ts) the element is the assistant's own: `App.draw` replaces the
// creator's children, so it puts itself back after each drawing of the library, under the banner. A quiz the person
// deleted or opened meanwhile has no line any more.
import { iconButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { withName } from "../i18n/agent.ts";
import { type AgentState, type Arrived, agentWords, tellChanged } from "./session.ts";
import { createWorkspace } from "./workspace.ts";

/** Takes a quiz's line away. */
function forget(state: AgentState, quizId: string): void {
  const index = state.arrived.findIndex((one) => one.quizId === quizId);
  if (index >= 0) state.arrived.splice(index, 1);
  tellChanged(state);
}

/** Deletes the quiz as the library's own delete does (the toast offers Undo); its line goes unless the app could not delete now. */
async function remove(state: AgentState, quizId: string): Promise<void> {
  const { app } = state;
  const workspace = createWorkspace(app, { services: state.services, keeper: state.keeper, words: () => agentWords(app), isStopped: () => false });
  const outcome = await workspace.remove(quizId);
  if (outcome.ok || outcome.reason === "gone") forget(state, quizId);
}

/** One quiz's line. */
function line(state: AgentState, arrived: Arrived, name: string): HTMLElement {
  const { app } = state;
  const words = agentWords(app);
  const shown = name.trim() === "" ? app.t("library.unnamed") : name;
  const text = h("p", { class: "quiz-agent-arrived-text" }, withName(words.inboxMade, shown), ...(arrived.isShort ? [" ", words.inboxShort] : []));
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
 */
export function mountNotice(state: AgentState): void {
  const { app } = state;
  const element = h("div", { class: "quiz-agent-notice", role: "status", "data-agent-inbox": "" });
  /** What the lines on show were drawn from. */
  let drawn = "";
  const sync = (): void => {
    const library = app.library === null || app.library === "error" ? null : app.library;
    // A quiz that is no longer in the library (deleted, also by this line's "Remove") has nothing to tell of.
    if (library !== null) for (const gone of state.arrived.filter((one) => !library.some((quiz) => quiz.id === one.quizId))) state.arrived.splice(state.arrived.indexOf(gone), 1);
    if (app.signal.aborted || state.arrived.length === 0 || app.route.screen !== "library") {
      state.notice = null;
      drawn = "";
      element.remove();
      return;
    }
    const names = state.arrived.map((one) => library?.find((quiz) => quiz.id === one.quizId)?.name ?? one.name);
    const key = JSON.stringify([app.lang, state.arrived, names]);
    if (key !== drawn) {
      drawn = key;
      element.replaceChildren(...state.arrived.map((one, index) => line(state, one, names[index] ?? one.name)));
    }
    state.notice = element;
    const { banner } = state;
    if (banner?.isConnected === true) {
      if (banner.nextElementSibling !== element) banner.after(element);
    } else if (app.host.firstElementChild !== element) app.host.prepend(element);
  };
  const drawings = new MutationObserver(sync);
  drawings.observe(app.host, { childList: true });
  state.changed.add(sync);
  app.signal.addEventListener("abort", () => {
    drawings.disconnect();
    sync();
  }, { once: true });
  sync();
}
