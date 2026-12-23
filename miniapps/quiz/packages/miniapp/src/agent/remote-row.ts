// The row "Claude, ChatGPT and others (MCP)" of the sheet (agents PLAN AG-07): what door B (remote.ts) is doing, in
// plain words, and what to press next. A row is a list of sections, each drawn from the door's state: the line of
// its status, the sign-ins that wait for the person's answer (the same words and buttons as the question,
// remote-ask.ts, so a closed question loses nothing), the assistants the person let in — as the relay lists them, each
// with its own "Disconnect" —, the three steps with the connector's address and the pairing code, and the buttons.
import { type AllowedLink, type LinkAsk, showCode } from "@simeonts/quizzard-quiz-agent-link";
import { h } from "../dom/h.ts";
import { type AgentWords, withName } from "../i18n/agent.ts";
import { nameLine } from "./remote-ask.ts";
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
  silent: (words) => words.remoteSilent,
};

/** The states the person must hear of at once. */
const ALERTS: ReadonlySet<RemoteStatus> = new Set(["replaced", "version", "budget", "silent"]);

/** The line of the door's state. */
function statusPart(parts: Parts): Node[] {
  const { door, words } = parts;
  const own = LINES[door.status]?.(words);
  return own === undefined ? [] : [line(own, { "data-agent-remote-line": "", ...(ALERTS.has(door.status) ? { role: "alert" } : {}) })];
}

/** Where a sign-in went back to — the one thing the relay checked — and under it what the assistant calls itself. */
function who(words: AgentWords, link: LinkAsk): Node[] {
  const name = nameLine(words, link);
  return [h("p", { class: "quiz-agent-link-host", "data-agent-link-host": "" }, link.host), ...(name === null ? [] : [line(name, { "data-agent-link-name": "" })])];
}

/** The sign-ins that wait for the person's answer: who, and the question's two buttons. */
function pendingPart(parts: Parts): Node[] {
  const { door, words } = parts;
  return door.pending.map((ask) => h("div", { class: "quiz-agent-waiting", role: "group", "aria-label": words.remotePending, "data-agent-pending": ask.link },
    line(words.remotePending), ...who(words, ask),
    h("div", { class: "quiz-agent-waiting-buttons" },
      button(words.remoteAskRefuse, `refuse-${ask.link}`, () => { door.refuse(ask.link); }),
      button(words.remoteAskAllow, `allow-${ask.link}`, () => { door.allow(ask.link); }, "primary"))));
}

/** The start of the day a moment is in, on this device's clock. */
function dayOf(ms: number): number {
  return new Date(ms).setHours(0, 0, 0, 0);
}

/** Since when an assistant is connected, in plain words: "today, 14:05", "yesterday, 09:30", then the date. */
function sinceWhen(lang: string, since: number, now: number): string {
  const days = Math.round((dayOf(since) - dayOf(now)) / 86_400_000);
  const clock: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  if (days !== 0 && days !== -1) return new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", ...clock }).format(since);
  return `${new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(days, "day")}, ${new Intl.DateTimeFormat(lang, clock).format(since)}`;
}

/** One assistant the person let in, with the button that ends it alone. */
function assistant(parts: Parts, link: AllowedLink): HTMLElement {
  const { door, words, state } = parts;
  const drop = button(words.disconnect, `drop-${link.link}`, () => { door.drop(link.link); });
  drop.setAttribute("aria-label", withName(words.remoteDropName, link.host));
  const since = line(withName(words.remoteSince, sinceWhen(state.app.lang, link.since, door.now())), { "data-agent-link-since": "" });
  return h("li", { class: "quiz-agent-link", "data-agent-link": link.link }, h("div", { class: "quiz-agent-link-words" }, ...who(words, link), since), drop);
}

/** The assistants the person let in, as the relay lists them. */
function assistantsPart(parts: Parts): Node[] {
  const { door, words } = parts;
  if (door.assistants.length === 0) return [];
  const title = line(words.remoteAssistants, { id: "quiz-agent-links-title" });
  return [title, h("ul", { class: "quiz-agent-links", "aria-labelledby": title.id, "data-agent-links": "" }, ...door.assistants.map((link) => assistant(parts, link)))];
}

/** The steps, while the link is on, no sign-in waits and a code is wanted: nobody is let in, or the person asked for one more. */
function stepsPart(parts: Parts): Node[] {
  const { door } = parts;
  const isOpen = door.status === "on" || door.status === "away" || door.status === "offline";
  return isOpen && door.pending.length === 0 && (door.assistants.length === 0 || door.code.kind !== "none") ? [steps(parts)] : [];
}

/** What still works with Quizmage closed, while the door is on and this device has an inbox. */
function closedPart(parts: Parts): Node[] {
  const { door, words } = parts;
  const isOpen = door.status === "on" || door.status === "away" || door.status === "offline";
  return isOpen && door.hasInbox ? [line(words.remoteClosed, { "data-agent-remote-closed": "" })] : [];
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
    case "silent": return [connect(words.remoteAgain, "retry"), stop];
    case "version": return [button(words.remoteReload, "reload", () => { location.reload(); }, "primary"), stop];
    case "on": return door.assistants.length > 0 && door.pending.length === 0 && door.code.kind === "none" ? [button(words.remoteAnother, "code", () => { door.askCode(); }), stop] : [stop];
    case "connecting":
    case "away":
    case "offline": return [stop];
    default: return [];
  }
}

/** The row's sections, in the order they are shown. */
const SECTIONS: readonly ((parts: Parts) => Node[])[] = [statusPart, pendingPart, assistantsPart, stepsPart, closedPart, buttonsPart];

/**
 * The row "Claude, ChatGPT and others (MCP)" of the sheet for the door's state as it is now.
 * @param state - what "Connect an assistant" keeps for the creator
 */
export function remoteDoorBody(state: AgentState): Node {
  const door = connectRemoteDoor(state);
  const parts: Parts = { state, door, words: agentWords(state.app) };
  return h("div", { class: "quiz-agent-door-body", "data-agent-remote": door.status }, ...SECTIONS.flatMap((section) => section(parts)));
}
