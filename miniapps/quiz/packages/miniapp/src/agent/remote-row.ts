// The row "Claude, ChatGPT and others (MCP)" of the sheet (agents PLAN AG-07): what door B (remote.ts) is doing, in
// plain words, and what to press next. A row is a list of sections, each drawn from the door's state: the line of
// its status, the three steps with the connector's address and the pairing code, and the buttons. A new state of the
// door — a sign-in that waits for the person's "Allow", the list of connected assistants — is one more section here.
import { showCode } from "@simeonts/quizzard-quiz-agent-link";
import { h } from "../dom/h.ts";
import { type AgentWords, withName } from "../i18n/agent.ts";
import { type RemoteDoor, type RemoteStatus, connectRemoteDoor } from "./remote.ts";
import { type AgentState, agentWords } from "./session.ts";

/** How often the line under the code looks at the clock, in ms; it writes only when its words change. */
const CLOCK_MS = 5_000;

/** What a section is drawn from. */
interface Parts {
  readonly state: AgentState;
  readonly door: RemoteDoor;
  readonly words: AgentWords;
}

function line(text: string, attributes: Readonly<Record<string, string>> = {}): HTMLElement {
  return h("p", { class: "quiz-agent-door-text", ...attributes }, text);
}

/** A button of the row; `keep` names it, so the focus finds it again after the row is drawn anew (sheet.ts). */
function button(label: string, keep: string, run: () => void, kind: "primary" | "quiet" = "quiet"): HTMLButtonElement {
  const element = h("button", { type: "button", class: kind === "primary" ? "button button--primary" : "button", "data-agent-remote-button": keep, "data-agent-keep": `remote-${keep}` }, label);
  element.addEventListener("click", run);
  return element;
}

/** A value a person copies — the connector's address, the code — with its "Copy" button. */
function copyable(parts: Parts, value: string, kind: "address" | "code", label: string): HTMLElement {
  const { words, state } = parts;
  const shown = h(kind === "code" ? "strong" : "code", { class: `quiz-agent-copy-value quiz-agent-copy-value--${kind}`, [`data-agent-${kind}`]: "" }, value);
  const copy = button(words.remoteCopy, `copy-${kind}`, () => {
    void navigator.clipboard.writeText(value).then(() => { state.app.context.shell.toast(words.remoteCopied); }, () => undefined);
  });
  copy.setAttribute("aria-label", label);
  return h("div", { class: "quiz-agent-copy" }, shown, copy);
}

/** How long the code on show is still good, in words. */
function timeLeft(words: AgentWords, until: number, now: number): string {
  const minutes = Math.ceil((until - now) / 60_000);
  return minutes > 1 ? words.remoteCodeFor.replace("{{n}}", () => String(minutes)) : words.remoteCodeSoon;
}

/** The code's place in the third step: the code with its time, or the way to get one, by what the door has. */
function codePart(parts: Parts): Node[] {
  const { door, words } = parts;
  const { code } = door;
  const fresh = (label: string): HTMLButtonElement => button(label, "code", () => { door.askCode(); });
  if (code.kind === "shown") {
    const time = line(timeLeft(words, code.until, door.now()), { "data-agent-code-time": "" });
    const clock = setInterval(() => {
      // The row was drawn anew (or the sheet closed): this line is gone.
      if (!time.isConnected) clearInterval(clock);
      else if (time.textContent !== timeLeft(words, code.until, door.now())) time.textContent = timeLeft(words, code.until, door.now());
    }, CLOCK_MS);
    return [copyable(parts, showCode(code.code), "code", words.remoteCopyCode), time];
  }
  if (code.kind === "asking") return [line(words.remoteCodeAsking, { role: "status" })];
  if (code.kind === "expired") return [line(words.remoteCodeExpired, { role: "status" }), fresh(words.remoteCodeNew)];
  if (code.kind === "failed") {
    const why = { busy: words.remoteCodeBusy, full: words.remoteBudget, offline: words.remoteCodeFailed, error: words.remoteCodeFailed }[code.why];
    return [line(why, { role: "alert" }), fresh(words.remoteCodeNew)];
  }
  return [fresh(words.remoteCodeGet)];
}

/** The three steps: the connector's address, "Connect" there, the code. */
function steps(parts: Parts): HTMLElement {
  const { door, words } = parts;
  const step = (text: string, ...more: Node[]): HTMLElement => h("li", {}, h("span", {}, text), ...more);
  return h("ol", { class: "quiz-agent-steps", "data-agent-steps": "" },
    step(words.remoteStep1, copyable(parts, door.address ?? "", "address", words.remoteCopyAddress)),
    step(words.remoteStep2),
    step(words.remoteStep3, ...codePart(parts)));
}

/** The line of a state that has one of its own. */
const LINES: Readonly<Partial<Record<RemoteStatus, (words: AgentWords) => string>>> = {
  unavailable: (words) => words.remoteUnavailable,
  off: (words) => words.remoteOff,
  connecting: (words) => words.browserStarting,
  away: (words) => words.remoteAway,
  offline: (words) => words.remoteOffline,
  replaced: (words) => words.remoteReplaced,
  version: (words) => words.remoteVersion,
  budget: (words) => words.remoteBudget,
};

/** The states the person must hear of at once. */
const ALERTS: ReadonlySet<RemoteStatus> = new Set(["replaced", "version", "budget"]);

/** The line of the door's state, and — once an assistant has signed in — who it is. */
function statusPart(parts: Parts): Node[] {
  const { door, words } = parts;
  const { status, host } = door;
  const own = LINES[status]?.(words);
  const lines = own === undefined ? [] : [line(own, { "data-agent-remote-line": "", ...(ALERTS.has(status) ? { role: "alert" } : {}) })];
  const isLinked = host !== null && (status === "on" || status === "away" || status === "offline" || status === "connecting");
  return isLinked ? [...lines, line(withName(words.remoteLinked, host), { "data-agent-linked": "" })] : lines;
}

/** The steps, while the link is on and a code is wanted: nobody has signed in, or the person asked for one more. */
function stepsPart(parts: Parts): Node[] {
  const { door } = parts;
  const isOpen = door.status === "on" || door.status === "away" || door.status === "offline";
  return isOpen && (door.host === null || door.code.kind !== "none") ? [steps(parts)] : [];
}

/** The buttons of each state. */
function buttonsPart(parts: Parts): Node[] {
  const { door, words } = parts;
  const stop = button(words.browserStop, "toggle", () => { door.stop(); });
  // One "toggle" a state, so that the focus stays on it when "Connect" turns into "Stop".
  const connect = (label: string, hook = "toggle"): HTMLButtonElement => button(label, hook, () => { door.connect(); }, "primary");
  switch (door.status) {
    case "unavailable": return [];
    case "off": return [connect(words.remoteConnect)];
    case "replaced": return [connect(words.remoteHere)];
    case "budget": return [connect(words.remoteRetry, "retry"), stop];
    case "version": return [button(words.remoteReload, "reload", () => { location.reload(); }, "primary"), stop];
    case "on": return door.host !== null && door.code.kind === "none" ? [button(words.remoteAnother, "code", () => { door.askCode(); }), stop] : [stop];
    case "connecting":
    case "away":
    case "offline": return [stop];
    default: return [];
  }
}

/** The row's sections, in the order they are shown. */
const SECTIONS: readonly ((parts: Parts) => Node[])[] = [statusPart, stepsPart, buttonsPart];

/**
 * The row "Claude, ChatGPT and others (MCP)" of the sheet for the door's state as it is now.
 * @param state - what "Connect an assistant" keeps for the creator
 */
export function remoteDoorBody(state: AgentState): Node {
  const door = connectRemoteDoor(state);
  const parts: Parts = { state, door, words: agentWords(state.app) };
  return h("div", { class: "quiz-agent-door-body", "data-agent-remote": door.status }, ...SECTIONS.flatMap((section) => section(parts)));
}
