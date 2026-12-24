// The sheet of "Connect an assistant" (agents PLAN AG-03): one line of what this is, whether an assistant is
// connected, the ways to connect, "Disconnect", and the list of what the assistant did, the newest first. The same
// sheet as the creator's other ones (styles/sheet.css): from the bottom on a phone, a card in the middle on a wide
// screen; Escape and a click outside close it, and the focus goes back to the button that opened it.
import "../styles/sheet.css";
import { AppWindow, Bot, type IconNode, createElement } from "lucide";
import { iconButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { type AgentWords, withName } from "../i18n/agent.ts";
import { remoteDoorBody } from "./remote-row.ts";
import { type AgentState, type LogEntry, agentWords, standingOf, standingWords } from "./session.ts";
import type { KeptUndo } from "../storage/agent-inbox.ts";
import { restore } from "./undos.ts";
import { browserDoorBody } from "./webmcp.ts";

/** One way to connect an assistant: a row of the sheet. */
export interface Door {
  /** The row's hook: `data-agent-door="<id>"`. */
  readonly id: string;
  readonly icon: IconNode;
  /** The row's name. */
  name(words: AgentWords): string;
  /** What stands under the name: how to connect this way and its state. Drawn again whenever the state changes. */
  body(state: AgentState): Node;
}

/**
 * The ways to connect, in the order the sheet lists them: the browser's own assistant (WebMCP, webmcp.ts), then
 * assistants outside it (MCP through the relay, remote-row.ts).
 */
export const DOORS: Door[] = [
  { id: "browser", icon: AppWindow, name: (words) => words.doorBrowser, body: browserDoorBody },
  { id: "remote", icon: Bot, name: (words) => words.doorRemote, body: remoteDoorBody },
];

/**
 * The user guide of "Connect an assistant" (docs/how-to/connect-an-assistant.md, English) as GitHub shows it. The
 * creator's Help is one fixed text for everyone (help.ts); while this is a beta behind its switch, the way to its
 * guide is here, in the assistant's own chunk, so nobody's Help or first open carries it (agents PLAN AG-09).
 */
export const GUIDE_URL = "https://github.com/SimeonTsvetanov/Quizzard/blob/main/docs/how-to/connect-an-assistant.md";

/** The hook of the sheet's line while a session runs (`off` without one): `on` once an assistant is let in. */
const ON = { connected: "on", browser: "browser", waiting: "waiting" } as const;

function mark(node: IconNode): SVGElement {
  return createElement(node, { width: 20, height: 20, "stroke-width": 1.75, "aria-hidden": "true" });
}

/** One call as a line: when, what, for which quiz, how it ended — or when the person let which assistant in. */
function logLine(entry: LogEntry, state: AgentState): HTMLElement {
  const words = agentWords(state.app);
  const time = h("time", { class: "quiz-agent-log-time", datetime: entry.at }, new Intl.DateTimeFormat(state.app.lang, { hour: "2-digit", minute: "2-digit" }).format(new Date(entry.at)));
  if (entry.host !== undefined) return h("li", { class: "quiz-agent-log-line", "data-agent-log-line": "linked" }, time, h("span", { class: "quiz-agent-log-what" }, withName(words.remoteLinked, entry.host)));
  // A call that was not done reads as what was asked, never as something that happened.
  const isDone = entry.outcome === "done";
  const didWhat = entry.act === undefined ? words.tools[entry.tool] : words.acts[entry.act];
  const ofTool = isDone ? (didWhat ?? words.toolOther) : (words.toolsAsked[entry.tool] ?? words.toolOtherAsked);
  // A quiz made while Quizmage was closed says so: nobody saw it being made.
  const title = entry.closed === true ? words[isDone ? "inboxLog" : "inboxLogAsked"] : ofTool;
  const what = h("span", { class: "quiz-agent-log-what" }, title);
  if (entry.quiz !== undefined && entry.quiz.trim() !== "") what.append(" · ", h("span", { class: "quiz-agent-log-quiz" }, entry.quiz));
  return h("li", { class: "quiz-agent-log-line", "data-agent-log-line": entry.outcome }, time, what, h("span", { class: "quiz-agent-log-outcome" }, words[entry.outcome]));
}

/** One change that can be taken back: when, what, in which quiz, and "Restore". */
function undoLine(undo: KeptUndo, state: AgentState): HTMLElement {
  const words = agentWords(state.app);
  const at = new Date(undo.at);
  const time = h("time", { class: "quiz-agent-log-time", datetime: at.toISOString() }, new Intl.DateTimeFormat(state.app.lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(at));
  const what = h("span", { class: "quiz-agent-undo-what" }, undo.what);
  if (undo.quiz.trim() !== "") what.append(" · ", h("span", { class: "quiz-agent-log-quiz" }, undo.quiz));
  const button = h("button", { type: "button", class: "button quiz-agent-restore", "data-agent-restore": undo.id, "data-agent-keep": `restore-${undo.id}` }, words.restore);
  button.addEventListener("click", () => {
    button.disabled = true;
    void restore(state, undo.id).catch((error: unknown) => {
      console.error("Quizmage: a change could not be taken back", error);
      if (!state.app.signal.aborted) state.app.context.shell.toast(state.app.t("media.failed"), { tone: "error" });
      button.disabled = false;
    });
  });
  return h("li", { class: "quiz-agent-log-line", "data-agent-undo": "" }, time, what, button);
}

/** The sheet's content for the state as it is now. */
function content(state: AgentState): HTMLElement[] {
  const words = agentWords(state.app);
  const isOn = state.session !== null;
  // The same sentence as the banner's: "connected" only once an assistant is let in.
  const standing = standingOf(state);
  // "Connected" only once an assistant is let in: the same sentence as the banner's, with a full stop.
  const said = isOn && standing !== "connected" ? `${standingWords(words, standing)}.` : words[isOn ? "stateOn" : "stateOff"];
  const status = h("p", { class: "quiz-agent-state", "data-agent-state": isOn ? ON[standing] : "off" }, h("span", { class: "quiz-agent-dot", "aria-hidden": "true" }), said);
  const disconnect = h("button", { type: "button", class: "button", "data-agent-disconnect": "" }, words.disconnect);
  disconnect.hidden = !isOn;
  disconnect.addEventListener("click", () => {
    state.session?.stop();
    state.app.context.shell.toast(words.disconnected);
  });
  const doors = h("ul", { class: "quiz-agent-doors" }, ...DOORS.map((door) => h("li", { class: "quiz-agent-door", "data-agent-door": door.id }, mark(door.icon), h("div", { class: "quiz-agent-door-words" }, h("p", { class: "quiz-agent-door-name" }, door.name(words)), door.body(state)))));
  const heading = h("h3", { class: "quiz-section", id: "quiz-agent-log-title" }, words.log);
  const log = state.log.length === 0
    ? h("p", { class: "quiz-hint", "data-agent-log-empty": "" }, words.logEmpty)
    : h("ol", { class: "quiz-agent-log", reversed: "", "aria-labelledby": heading.id, "data-agent-log": "" }, ...state.log.toReversed().map((entry) => logLine(entry, state)));
  const undos = state.undos.length === 0 ? [] : [
    h("h3", { class: "quiz-section", id: "quiz-agent-undos-title" }, words.undos),
    h("p", { class: "quiz-hint" }, words.undosHint),
    h("ul", { class: "quiz-agent-log", "aria-labelledby": "quiz-agent-undos-title", "data-agent-undos": "" }, ...state.undos.toReversed().map((undo) => undoLine(undo, state))),
  ];
  const guide = h("p", { class: "quiz-hint" }, h("a", { href: GUIDE_URL, target: "_blank", rel: "noopener noreferrer", "data-agent-guide": "" }, words.guide));
  return [h("p", { class: "quiz-sheet-text" }, words.intro), guide, h("div", { class: "quiz-agent-status" }, status, disconnect), doors, ...undos, heading, log];
}

/**
 * Opens the sheet; a second press while it is open does nothing.
 * @param state - what "Connect an assistant" keeps for the creator
 */
export function openAgentSheet(state: AgentState): void {
  const { app } = state;
  if (state.sheet !== null || app.signal.aborted) return;
  const opener = document.activeElement;
  const words = agentWords(app);
  const heading = h("h2", { class: "quiz-sheet-title", id: "quiz-agent-title", tabindex: "-1" }, words.open);
  const closeButton = iconButton("x", app.t("menu.close"), { "data-sheet-close": "" });
  const body = h("div", { class: "quiz-agent-body" });
  const dialog = h("dialog", { class: "quiz-sheet quiz-sheet--form quiz-agent-sheet", "aria-labelledby": heading.id, "data-agent-sheet": "" }, h("div", { class: "quiz-sheet-head" }, heading, closeButton), body);
  const draw = (): void => {
    // "Disconnect" leaves the sheet when it is pressed: the focus stays in the sheet, on its title.
    // A control that is drawn again in another state (a door's button) keeps the focus by its `data-agent-keep` name.
    const focused = document.activeElement;
    const hadFocus = body.contains(focused);
    const kept = hadFocus && focused instanceof HTMLElement ? focused.dataset["agentKeep"] : undefined;
    body.replaceChildren(...content(state));
    if (!hadFocus || body.contains(document.activeElement)) return;
    const again = kept === undefined ? null : [...body.querySelectorAll<HTMLElement>("[data-agent-keep]")].find((element) => element.dataset["agentKeep"] === kept);
    (again ?? heading).focus();
  };
  const close = (): void => { dialog.close(); };
  closeButton.addEventListener("click", close);
  dialog.addEventListener("click", (event) => { if (event.target === dialog) close(); });
  dialog.addEventListener("close", () => {
    state.changed.delete(draw);
    state.sheet = null;
    dialog.remove();
    if (opener instanceof HTMLElement && opener.isConnected && (document.activeElement === document.body || document.activeElement === null)) opener.focus();
  });
  app.signal.addEventListener("abort", close, { once: true });
  state.sheet = { element: dialog, close };
  state.changed.add(draw);
  app.host.append(dialog);
  dialog.showModal();
  draw();
  heading.focus();
}
