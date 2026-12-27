// The assistant's one place in the creator: a mark in the host's header, on every screen of it (WORKSPACE.md §2; agents
// SPEC R1). While no assistant is connected it is "Connect an assistant"; while a session runs it says in a word how
// that stands — waiting for one, connected, at work, its link lost —, and it opens the assistant's window, where
// "Disconnect" is. Two things are said in a whole sentence beside it, on a narrow screen right under the header: that
// changes wait until the person leaves the field, and that a sign-in waits for an answer, with the button that asks
// again (a question closed without an answer is never out of sight). A screen reader hears the sentence of every
// standing, never "connected" before an assistant was let in.
import { Bot, createElement } from "lucide";
import { h } from "../dom/h.ts";
import type { AgentWords } from "../i18n/agent.ts";
import { type AgentState, type Standing, agentWords, standingOf, standingWords } from "./session.ts";
import { openAgentSheet } from "./sheet.ts";

/** How long the mark says "at work" after a call, in ms: an assistant's calls follow each other, and the words would flicker. */
const WORK_LINGER_MS = 4000;

/** What the mark shows: no session, how a session stands, or what matters more than that. */
type Look = "off" | Standing | "working" | "lost" | "offline" | "asking";

/** The word or two on the mark for each look. */
const LABELS: Readonly<Record<Look, (words: AgentWords) => string>> = {
  off: (words) => `${words.open} ${words.beta}`,
  waiting: (words) => words.bannerNobody,
  browser: (words) => words.markBrowser,
  connected: (words) => words.markConnected,
  asking: (words) => words.markConnected,
  working: (words) => words.markWorking,
  lost: (words) => words.remoteAway,
  offline: (words) => words.markOffline,
};

/** The mark's elements. */
interface Parts {
  readonly element: HTMLElement;
  readonly button: HTMLElement;
  readonly label: HTMLElement;
  /** The sentence of the standing; seen only while it asks for something. */
  readonly said: HTMLElement;
  readonly waiting: HTMLElement;
  readonly note: HTMLElement;
  readonly answer: HTMLElement;
}

/** Draws the mark once; the words are filled in by {@link mountMark}. */
function markParts(state: AgentState): Parts {
  const label = h("span", { class: "quiz-agent-mark-label" });
  const button = h("button", { type: "button", class: "quiz-agent-mark-button", "aria-haspopup": "dialog", "data-agent-open": "" }, createElement(Bot, { width: 20, height: 20, "stroke-width": 1.75, "aria-hidden": "true" }), label);
  button.addEventListener("click", () => { openAgentSheet(state); });
  const said = h("strong", {});
  const waiting = h("span", { "data-agent-waiting": "" });
  const answer = h("button", { type: "button", class: "button quiz-tinted", "data-agent-answer": "" });
  answer.addEventListener("click", () => { state.asking?.(); });
  const note = h("div", { class: "quiz-agent-note" }, h("p", { class: "quiz-agent-note-text", role: "status" }, said, waiting));
  return { element: h("div", { class: "quiz-agent-mark", "data-agent-mark": "off" }, button, note), button, label, said, waiting, note, answer };
}

/** Sets an element's words when they differ (a live region reads every write). */
function say(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** What the mark shows of the state; `isWorking` — a call runs or has just ended. */
function lookOf(state: AgentState, isWorking: boolean): Look {
  if (state.session === null) return "off";
  if (state.asking !== null) return "asking";
  const standing = standingOf(state);
  if (state.lost !== null && standing !== "browser") return state.lost;
  return isWorking ? "working" : standing;
}

/** The sentence a screen reader hears for a look; none while nothing is connected. */
function sentenceOf(state: AgentState, words: AgentWords, look: Look): string {
  if (look === "off") return "";
  if (look === "asking") return words.remotePendingBanner;
  if (look === "lost") return words.remoteAway;
  return look === "offline" ? words.remoteOffline : standingWords(words, standingOf(state));
}

/** Fills the mark in for a look. */
function fill(state: AgentState, parts: Parts, look: Look): void {
  const words = agentWords(state.app);
  const label = LABELS[look](words);
  const isAsking = look === "asking";
  const { element } = parts;
  element.dataset["agentMark"] = look;
  // How a running session stands; without one there is nothing to say.
  if (look === "off") delete element.dataset["agentBanner"];
  else element.dataset["agentBanner"] = isAsking ? "asking" : standingOf(state);
  // The library has room for the words of what is offered; on the screens of a quiz the mark alone stands for them.
  element.toggleAttribute("data-agent-roomy", state.app.route.screen === "library");
  say(parts.label, label);
  parts.button.title = label;
  // One sentence at a time: while a sign-in waits, that is what the person must read.
  const isWaiting = !isAsking && state.session !== null && state.keeper.isWaiting;
  say(parts.said, sentenceOf(state, words, look));
  say(parts.waiting, isWaiting ? words.bannerWaiting : "");
  parts.said.classList.toggle("visually-hidden", !isAsking);
  parts.note.toggleAttribute("data-agent-shown", isAsking || isWaiting);
  // In the page only while there is something to answer: a hidden button is still a button to whoever lists them.
  say(parts.answer, words.remoteAnswer);
  if (!isAsking) parts.answer.remove();
  else if (!parts.answer.isConnected) parts.note.append(parts.answer);
}

/**
 * Puts the mark into the host's header and keeps it in step with the assistant until the creator closes.
 * @param state - what "Connect an assistant" keeps for the creator
 */
export function mountMark(state: AgentState): void {
  const { app, keeper } = state;
  const parts = markParts(state);
  let linger: ReturnType<typeof setTimeout> | undefined;
  let isWorking = false;
  const sync = (): void => { fill(state, parts, lookOf(state, isWorking)); };
  const work = (): void => {
    clearTimeout(linger);
    if (state.calls === 0) {
      linger = setTimeout(() => {
        isWorking = false;
        sync();
      }, WORK_LINGER_MS);
    }
    isWorking = true;
    sync();
  };
  // Another screen or language: the creator draws its element anew.
  const drawings = new MutationObserver(sync);
  drawings.observe(app.host, { childList: true });
  state.changed.add(sync);
  state.counted.add(work);
  keeper.onWaiting(sync);
  app.signal.addEventListener("abort", () => {
    clearTimeout(linger);
    drawings.disconnect();
    parts.element.remove();
  }, { once: true });
  sync();
  // Before a quiz's own buttons (screens/workspace/bar.ts), whichever came first: Play stays the last.
  app.context.slots.headerActions.prepend(parts.element);
}
