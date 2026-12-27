// The question of door B (agents SPEC §4b "the app allows each sign-in"): someone typed this device's code at the
// relay's sign-in page, and that assistant can call no tool until the person says yes here. The same centred alert over a
// blurred page as the question about an assistant's delete, drawn with the shell's classes in the creator's element
// (as dom/ask.ts), because it says more than a title and a sentence: where the sign-in went back to — large and first,
// the one thing the relay checked — then what the assistant calls itself and that nobody checked it, then what a yes
// gives. "Refuse" has the focus; Escape, a click outside and the creator's end close the question WITHOUT an answer:
// the sign-in keeps waiting in the row and the mark's line until the person answers or its ten minutes are over. "Let it
// in" takes no press in the question's first moment, so a tap that was on its way to the screen underneath allows
// nothing. Every text goes in as text, never as HTML; the name is cleaned once more on the way (`shownName`).
import { type LinkAsk, shownName } from "@simeonts/quizzard-quiz-agent-link";
import { h } from "../dom/h.ts";
import { type AgentWords, withName } from "../i18n/agent.ts";
import { type AgentState, agentWords } from "./session.ts";

/** How long "Let it in" takes no press after the question opened, in ms. */
export const ASK_ARM_MS = 600;

/** How the person left the question: an answer, or `later` — closed without one. */
export type AskAnswer = "allow" | "refuse" | "later";

/** The question while it is open. */
export interface Question {
  /** The sign-in it asks about. */
  readonly link: string;
  /** Closes it without an answer; nobody is told. */
  close(): void;
}

/**
 * What an assistant calls itself, as a line: with the warning when nobody checked the name; `null` when it gave none.
 * @param words - the row's words
 * @param ask - the sign-in
 */
export function nameLine(words: AgentWords, ask: Pick<LinkAsk, "name" | "verified">): string | null {
  const name = shownName(ask.name);
  if (name === "") return null;
  return withName(ask.verified ? words.remoteAskKnown : words.remoteAskName, name);
}

/**
 * Asks the person whether an assistant may come in.
 * @param state - what "Connect an assistant" keeps for the creator
 * @param ask - the sign-in, as the relay described it
 * @param answered - told once, when the person answered or closed the question
 */
export function askAllow(state: AgentState, ask: LinkAsk, answered: (answer: AskAnswer) => void): Question {
  const { app } = state;
  const words = agentWords(app);
  let result: AskAnswer = "later";
  let isTold = true;
  const refuse = h("button", { type: "button", class: "button", "data-agent-ask": "refuse" }, words.remoteAskRefuse);
  const allow = h("button", { type: "button", class: "button button--primary", "data-agent-ask": "allow", disabled: "" }, words.remoteAskAllow);
  const name = nameLine(words, ask);
  const about = h("div", { id: "quiz-agent-ask-text" },
    h("p", { class: "quiz-agent-ask-host", "data-agent-ask-host": "" }, ask.host),
    ...(name === null ? [] : [h("p", { class: "quiz-agent-ask-name", "data-agent-ask-name": "" }, name)]),
    h("p", { class: "alert-text" }, words.remoteAskText));
  const dialog = h("dialog", { class: "alert quiz-agent-ask", role: "alertdialog", "aria-labelledby": "quiz-agent-ask-title", "aria-describedby": about.id, "data-agent-ask-dialog": ask.link },
    h("h2", { id: "quiz-agent-ask-title", class: "alert-title" }, words.remoteAskTitle), about, h("div", { class: "alert-actions" }, refuse, allow));
  const armed = setTimeout(() => { allow.disabled = false; }, ASK_ARM_MS);
  const close = (): void => { if (dialog.open) dialog.close(); };
  const answer = (given: AskAnswer): void => {
    result = given;
    close();
  };
  refuse.addEventListener("click", () => { answer("refuse"); });
  allow.addEventListener("click", () => { answer("allow"); });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); });
  dialog.addEventListener("close", () => {
    clearTimeout(armed);
    app.signal.removeEventListener("abort", close);
    dialog.remove();
    if (isTold) answered(result);
  });
  app.signal.addEventListener("abort", close, { once: true });
  app.host.append(dialog);
  dialog.showModal();
  refuse.focus();
  return {
    link: ask.link,
    close() {
      isTold = false;
      close();
    },
  };
}
