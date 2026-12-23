// The line that cannot be missed while an assistant is connected (agents SPEC R1): "An assistant is connected ·
// Disconnect" — or, before anyone is let in, "Waiting for an assistant", and for the browser's own door what the page
// knows of it: that the browser's assistant can use the tools — first in the creator's element and in view on every screen but the stage of a game. `App.draw`
// replaces the element's children, so the banner puts itself back after each drawing; it is the assistant's own and
// leaves with the session. While an assistant's sign-in waits for the person's answer (door B, remote.ts) it says so
// and has the button that opens the question again: a question closed without an answer is never out of sight.
import { Bot, createElement } from "lucide";
import { h } from "../dom/h.ts";
import { type AgentState, agentWords, standingOf, standingWords } from "./session.ts";

/** Draws the banner's parts once; the words are filled in by {@link mountBanner}. */
function bannerParts(state: AgentState): { readonly element: HTMLElement; readonly name: HTMLElement; readonly waiting: HTMLElement; readonly answer: HTMLElement; readonly button: HTMLElement } {
  const name = h("strong", {});
  const waiting = h("span", { class: "quiz-agent-banner-waiting", "data-agent-waiting": "" });
  const button = h("button", { type: "button", class: "button", "data-agent-disconnect": "" });
  button.addEventListener("click", () => {
    state.session?.stop();
    state.app.context.shell.toast(agentWords(state.app).disconnected);
  });
  const answer = h("button", { type: "button", class: "button button--primary", "data-agent-answer": "" });
  answer.addEventListener("click", () => { state.asking?.(); });
  const mark = createElement(Bot, { width: 20, height: 20, "stroke-width": 1.75, "aria-hidden": "true" });
  const element = h("div", { class: "quiz-agent-banner", "data-agent-banner": "" }, mark, h("p", { class: "quiz-agent-banner-text", role: "status" }, name, waiting), button);
  return { element, name, waiting, answer, button };
}

/** Sets an element's words when they differ (a live region reads every write). */
function say(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/**
 * Keeps the banner on show while the creator's session runs, and away while none does.
 * @param state - what "Connect an assistant" keeps for the creator
 */
export function mountBanner(state: AgentState): void {
  const { app, keeper } = state;
  const parts = bannerParts(state);
  const sizes = new ResizeObserver(() => { app.host.style.setProperty("--quiz-agent-banner", `${String(parts.element.offsetHeight)}px`); });
  const sync = (): void => {
    if (app.signal.aborted || state.session === null) {
      if (state.banner === null) return;
      state.banner = null;
      sizes.disconnect();
      parts.element.remove();
      app.host.style.removeProperty("--quiz-agent-banner");
      return;
    }
    const words = agentWords(app);
    const isAsking = state.asking !== null;
    // One sentence at a time: while a sign-in waits, that is what the person must read.
    // And never "connected" before an assistant is let in: an open door with nobody behind it is waiting.
    const standing = standingOf(state);
    say(parts.name, isAsking ? words.remotePendingBanner : standingWords(words, standing));
    parts.element.dataset["agentBanner"] = isAsking ? "asking" : standing;
    say(parts.waiting, !isAsking && keeper.isWaiting ? words.bannerWaiting : "");
    say(parts.answer, words.remoteAnswer);
    // In the banner only while there is something to answer: a hidden button is still a button to whoever lists them.
    if (!isAsking) parts.answer.remove();
    else if (!parts.answer.isConnected) parts.button.before(parts.answer);
    parts.element.toggleAttribute("data-agent-asking", isAsking);
    say(parts.button, words.disconnect);
    if (state.banner === null) {
      state.banner = parts.element;
      sizes.observe(parts.element);
    }
    if (app.host.firstElementChild !== parts.element) app.host.prepend(parts.element);
  };
  const drawings = new MutationObserver(sync);
  drawings.observe(app.host, { childList: true });
  state.changed.add(sync);
  keeper.onWaiting(sync);
  app.signal.addEventListener("abort", () => {
    drawings.disconnect();
    sync();
  }, { once: true });
  sync();
}
