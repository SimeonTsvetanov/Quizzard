// A session of an assistant in one mounted creator (agents SPEC §4a, PLAN AG-02): the catalogue of tools over the
// creator's real workspace, the queue that applies one call at a time, and the list of what was done. A door — the
// browser's own assistant (WebMCP, AG-04) or the relay for MCP clients (AG-07) — starts the session and calls `run`;
// the person ends it with "Disconnect". A creator has one session at a time: a second door joins the one running,
// "Disconnect" ends it for every door, and a door that stops alone ("Stop" on its row) ends it only when it was the
// last one (`joinSession`, `leaveSession`).
// What an assistant may ask of the app is bounded here: an input over the catalogue's limit is refused before it
// waits, only so many calls wait, a call the caller cancelled does not run, and after the person said no to a delete
// the deletes that were already waiting behind it are refused too (SPEC R1).
import { INPUT_MAX, TOOLS, type Tool, type ToolResult, oversized, runTool } from "@simeonts/quizzard-quiz-agent-tools";
import type { App } from "../app/state.ts";
import { updateHold } from "../dom/update-hold.ts";
import { AGENT_WORDS, type AgentWords, type MediaAct } from "../i18n/agent.ts";
import { type ScreenKeeper, createScreenKeeper } from "./screen.ts";
import type { AgentServices, CallNote } from "./desk.ts";
import { type CallWorkspace, createWorkspace } from "./workspace.ts";
import type { ArrivedLine, KeptUndo } from "../storage/agent-inbox.ts";
import { undoKeeper } from "./undos.ts";

/** Most calls the list of what was done keeps; older ones are dropped. */
export const LOG_MAX = 200;

/** Most calls that wait for their turn behind the one running; one more is answered "busy" at once. */
export const QUEUE_MAX = 20;

/** The largest input a call may carry, in characters of JSON (the catalogue's limit): refused before it waits. */
export const CALL_INPUT_MAX = INPUT_MAX;

/** What a call answers once the session ended. */
export const DISCONNECTED = "Nothing was done: the person disconnected the assistant in the app.";
/** What a call answers when its caller cancelled it before its turn came. */
export const CANCELLED = "Nothing was done: the call was cancelled before the app started it.";
/** What a call answers when too many wait already. */
export const QUEUE_FULL = `Nothing was done: the app is busy — ${String(QUEUE_MAX)} of your calls are already waiting. Try again when the earlier calls are done.`;
/** What a delete answers that was already waiting when the person said no to another. */
export const SAID_NO_JUST_NOW = "Nothing was deleted: the person said no to deleting just now; ask them in the chat first.";

/** What a caller may hand over with a call. */
export interface RunOptions {
  /** The caller no longer wants the call: one that has not started does not run, and one that waits for the person stops waiting. */
  readonly signal?: AbortSignal | undefined;
  /**
   * The app's own work in the place of the tool's, in the same queue and with the same workspace: a quiz the assistant
   * made while Quizmage was closed (inbox.ts). The line in the list says so. Never set for a call that comes through a door.
   */
  readonly work?: ((workspace: CallWorkspace) => Promise<ToolResult>) | undefined;
}

/** How a call ended, for the person: done, not done — and why, when the app knows (workspace.ts `CallNote`). */
export type LogOutcome = "done" | "notDone" | NonNullable<CallNote>;

/**
 * One line in the list of what the assistant did: a call — nothing of a quiz but its name — or, with `host`, the
 * moment the person let an assistant in.
 */
export interface LogEntry {
  /** When the call ended, ISO 8601. */
  readonly at: string;
  /** The tool's name in the catalogue. */
  readonly tool: string;
  /** The tool's title in the catalogue (English); the sheet shows the app's words for `tool`. */
  readonly title: string;
  /** The name of the quiz the call was about, when it named one. */
  readonly quiz?: string;
  /** What the call did to a question's clip: the sheet says that instead of the tool. */
  readonly act?: MediaAct;
  readonly outcome: LogOutcome;
  /** The person let an assistant in: where its sign-in went back to (`claude.ai`). The line is no call then: `tool` is empty. */
  readonly host?: string;
  /** The call was made while Quizmage was closed and done when it opened (SPEC §4d). */
  readonly closed?: true;
}

/** A running session, as a door sees it. */
export interface AgentSession {
  /** The catalogue: what a door lists. */
  readonly tools: readonly Tool[];
  /**
   * Runs a tool. Calls are applied one at a time, in the order they came; it never throws. An input over
   * {@link CALL_INPUT_MAX} and a call beyond {@link QUEUE_MAX} waiting ones are refused at once.
   * @param name - the tool's name
   * @param input - what the assistant sent (anything)
   * @param options - the caller's signal that it cancelled the call
   */
  run(name: string, input: unknown, options?: RunOptions): Promise<ToolResult>;
  /** What the assistant did in this creator, the oldest first. */
  readonly log: readonly LogEntry[];
  /** Tells after every call; returns the way to stop listening. */
  onLog(listener: () => void): () => void;
  /** `false` once the session was stopped. */
  readonly isActive: boolean;
  /** Tells once when the session stops (the person pressed "Disconnect", the creator closed); returns the way to stop listening. */
  onStop(listener: () => void): () => void;
  /**
   * Ends the session: every call still waiting is answered at once, the call running stops waiting (for the person,
   * for pictures), the app's updates are held off no longer, and nothing more is changed.
   */
  stop(): void;
}

/** What "Connect an assistant" keeps for one mounted creator. */
export interface AgentState {
  readonly app: App;
  /** What the creator's own chunk handed over (desk.ts). */
  readonly services: AgentServices;
  readonly keeper: ScreenKeeper;
  /** The list of what was done: it outlives a session, so it can be read after "Disconnect". */
  readonly log: LogEntry[];
  /** The session running, or `null`. */
  session: AgentSession | null;
  /** The doors that hold the session open, by name; `""` stands for whoever started it without one. Empty while none runs. */
  readonly doors: Set<string>;
  /** Settles when every call taken so far has ended — of this session and of the ones before it: the next call's turn. */
  turn: Promise<void>;
  /** How many calls were taken and have not ended. */
  calls: number;
  /** The assistant's sheet while it is open (sheet.ts). */
  sheet: { readonly element: HTMLDialogElement; close(): void } | null;
  /** The link to the assistants outside the browser is lost, or the device has no internet; it comes back by itself (remote.ts). */
  lost: "lost" | "offline" | null;
  /** While an assistant's sign-in waits for the person's answer (remote.ts): opens the question about it. `null` = none waits. */
  asking: (() => void) | null;
  /** How many assistants outside the browser the person let in, as the relay lists them (remote-links.ts keeps it in step). */
  letIn: number;
  /** The quizzes an assistant made while Quizmage was closed and that were added in this visit, the oldest first (inbox.ts). */
  readonly arrived: Arrived[];
  /** The lines that say so in the library, while they are on show (inbox-notice.ts). */
  notice: HTMLElement | null;
  /** The changes of a question's file that the person can still take back, the oldest first (undos.ts). */
  readonly undos: KeptUndo[];
  /** Told when the list, the session or the sheet changed. */
  readonly changed: Set<() => void>;
  /** Told when a call was taken or has ended (`calls`). */
  readonly counted: Set<() => void>;
}

/** A quiz that was added from the inbox (kept with the inbox's own storage: its line is there again after a reload). */
export type Arrived = ArrivedLine;

/**
 * What a running session amounts to for the person: `connected` — an assistant was let in (or the session was started
 * without a door); `browser` — the browser has the tools for its own assistant, which is all the page can know of that
 * door; `waiting` — only the door for assistants outside the browser is open, and nobody was let in through it yet.
 */
export type Standing = "connected" | "browser" | "waiting";

/**
 * Reads what the header's mark and the sheet may say of a running session: never "connected" before an assistant is let in.
 * @param state - what "Connect an assistant" keeps for the creator
 */
export function standingOf(state: Pick<AgentState, "doors" | "letIn">): Standing {
  if (state.letIn > 0 || state.doors.has("")) return "connected";
  if (state.doors.has("browser")) return "browser";
  return state.doors.has("remote") ? "waiting" : "connected";
}

/**
 * The sentence for a standing (the sheet's line is the same with a full stop).
 * @param words - the words in the creator's language
 * @param standing - what the session amounts to
 */
export function standingWords(words: AgentWords, standing: Standing): string {
  return words[({ connected: "banner", browser: "bannerBrowser", waiting: "bannerNobody" } as const)[standing]];
}

const STATES = new WeakMap<App, AgentState>();

/** The words in the language the creator shows. */
export function agentWords(app: App): AgentWords {
  return AGENT_WORDS[app.lang];
}

/**
 * Makes what "Connect an assistant" keeps for a mounted creator (agent.ts `connectAgent`); the same one when asked again.
 * @param app - the mounted creator
 * @param services - what the creator's own chunk hands over
 */
export function createAgentState(app: App, services: AgentServices): AgentState {
  const kept = STATES.get(app);
  if (kept) return kept;
  const state: AgentState = {
    app,
    services,
    keeper: createScreenKeeper(app, {
      signal: app.signal,
      isOwn: (element) => element === state.notice,
      ownWindow: () => ({ element: state.sheet?.element ?? null, close: () => { state.sheet?.close(); } }),
    }),
    log: [],
    session: null,
    doors: new Set(),
    turn: Promise.resolve(),
    calls: 0,
    sheet: null,
    lost: null,
    asking: null,
    letIn: 0,
    arrived: [],
    undos: [],
    notice: null,
    changed: new Set(),
    counted: new Set(),
  };
  STATES.set(app, state);
  return state;
}

/** Tells everything that shows the state. */
export function tellChanged(state: AgentState): void {
  for (const listener of [...state.changed]) listener();
}

/**
 * Writes into the list of what was done that the person let an assistant in.
 * @param state - what "Connect an assistant" keeps for the creator
 * @param host - where the assistant's sign-in went back to
 * @param at - the moment, ISO 8601
 */
export function noteLinked(state: AgentState, host: string, at: string): void {
  state.log.push({ at, tool: "", title: "", outcome: "done", host });
  if (state.log.length > LOG_MAX) state.log.splice(0, state.log.length - LOG_MAX);
}

/** The id of the quiz a call was about: the one it named, or the one its answer names (a new quiz). */
function quizIdOf(input: unknown, result: ToolResult): string | undefined {
  const named = (value: unknown): string | undefined => {
    const id: unknown = typeof value === "object" && value !== null ? Reflect.get(value, "quizId") : undefined;
    return typeof id === "string" ? id : undefined;
  };
  return named(input) ?? (result.ok ? named(result.data) : undefined);
}

/** Whether a call asks to delete a round or a quiz: what the person is asked about first. */
function asksToDelete(name: string, input: unknown): boolean {
  const what: unknown = typeof input === "object" && input !== null ? Reflect.get(input, "what") : undefined;
  return name === "remove_item" && (what === "round" || what === "quiz");
}

const refused = (text: string): ToolResult => ({ ok: false, text });

/** An answer with what a cut that went on after its own call came to, when it did not work: said once, with the next answer about that quiz. */
function withLate(workspace: CallWorkspace, input: unknown, result: ToolResult): ToolResult {
  const quizId = quizIdOf(input, result);
  const late = quizId === undefined ? undefined : workspace.takeLate(quizId);
  return late === undefined ? result : { ...result, text: `${result.text}\n${late}` };
}

/** What the queue of a session's calls needs of the session. */
interface CallParts {
  readonly app: App;
  readonly state: AgentState;
  readonly workspace: CallWorkspace;
  readonly isActive: () => boolean;
  /** Settles when the session ends. */
  readonly hasEnded: Promise<void>;
  /** Writes a call into the list of what was done. */
  readonly record: (name: string, input: unknown, result: ToolResult, note: CallNote, isClosed?: boolean) => void;
}

/** The queue of a session's calls. */
interface Calls {
  readonly run: (name: string, input: unknown, options?: RunOptions) => Promise<ToolResult>;
  /** Lets the app's updates through again at once, though a call still runs (the session ended). */
  readonly release: () => void;
}

/** Keeps the number of calls that were taken and have not ended, and tells the header's mark. */
function count(state: AgentState, by: 1 | -1): void {
  state.calls += by;
  for (const listener of [...state.counted]) listener();
}

/** A session's calls: one at a time, in the order they came, each within the bounds this file's head names. */
function createCalls({ app, state, workspace, isActive, hasEnded, record }: CallParts): Calls {
  /** Calls that wait for their turn. */
  let waiting = 0;
  /** Calls taken so far; each has its number. */
  let taken = 0;
  /** The person said no to a delete while the deletes numbered up to this were already waiting. */
  let refusedUpTo = 0;
  /** Lets the app's updates through again; set while a call runs. */
  let release: (() => void) | null = null;
  /** A refusal of the session's own, in the list too. */
  const turnedDown = (name: string, input: unknown, text: string, note: CallNote): ToolResult => {
    record(name, input, refused(text), note);
    return refused(text);
  };
  /** One call, with the app's updates held off until it ends or the session does (a reload would cut it short). */
  const call = async (name: string, input: unknown, options: RunOptions | undefined): Promise<ToolResult> => {
    const hold = updateHold(app.context)();
    let isHeld = true;
    const letGo = (): void => {
      if (!isHeld) return;
      isHeld = false;
      hold();
    };
    release = letGo;
    try {
      workspace.begin(options?.signal);
      const answer = await (options?.work ? options.work(workspace) : runTool(name, input, workspace, { registries: app.env.registries }));
      // Stopped while it ran and not done: the reason an assistant can act on is that it was disconnected.
      const result = !answer.ok && !isActive() ? refused(DISCONNECTED) : withLate(workspace, input, answer);
      if (workspace.saidNo) refusedUpTo = taken;
      record(name, input, result, workspace.note, options?.work !== undefined);
      return result;
    } finally {
      letGo();
      if (release === letGo) release = null;
    }
  };
  /** A call whose turn has come: it runs unless the session ended, its caller cancelled it or the person just said no to deleting. */
  const begin = (name: string, input: unknown, number: number, options: RunOptions | undefined): Promise<ToolResult> => {
    if (!isActive()) return Promise.resolve(refused(DISCONNECTED));
    if (options?.signal?.aborted === true) return Promise.resolve(refused(CANCELLED));
    if (number <= refusedUpTo && asksToDelete(name, input)) return Promise.resolve(turnedDown(name, input, SAID_NO_JUST_NOW, "declined"));
    return call(name, input, options);
  };
  return {
    run(name, input, options) {
      if (!isActive()) return Promise.resolve(refused(DISCONNECTED));
      const tooLarge = oversized(input);
      if (tooLarge) {
        record(name, undefined, tooLarge, null);
        return Promise.resolve(tooLarge);
      }
      if (waiting >= QUEUE_MAX) return Promise.resolve(turnedDown(name, input, QUEUE_FULL, "busy"));
      const number = (taken += 1);
      const before = state.turn;
      // Nothing runs: it starts now. Otherwise when the calls before it ended — or the session, to be answered.
      const isFirst = state.calls === 0;
      count(state, 1);
      if (!isFirst) waiting += 1;
      const result = isFirst ? begin(name, input, number, options) : Promise.race([before, hasEnded]).then(() => {
        waiting -= 1;
        return begin(name, input, number, options);
      });
      state.turn = Promise.all([before, result]).then(() => undefined, () => undefined).then(() => { count(state, -1); });
      return result;
    },
    release: () => { release?.(); },
  };
}

/** A session that ended is the creator's no longer, and no door holds it. */
function release(state: AgentState, session: AgentSession): void {
  if (state.session !== session) return;
  state.session = null;
  state.doors.clear();
}

/**
 * Starts the assistant's session in a mounted creator, or gives the one that is running.
 * @param app - a mounted creator with "Connect an assistant" on (agent.ts `connectAgent`)
 * @throws when "Connect an assistant" is not on in this creator
 */
export function startAgentSession(app: App): AgentSession {
  const state = STATES.get(app);
  if (!state) throw new Error("Connect an assistant is not on in this creator");
  if (state.session) return state.session;
  const stopped = new Set<() => void>();
  const logged = new Set<() => void>();
  let isActive = !app.signal.aborted;
  /** Aborted by `stop`: what a call waits for ends with the session. */
  const ended = new AbortController();
  const hasEnded = new Promise<void>((resolve) => { ended.signal.addEventListener("abort", () => { resolve(); }, { once: true }); });
  const words = (): AgentWords => agentWords(app);
  const workspace = createWorkspace(app, {
    services: state.services, keeper: state.keeper, words, isStopped: () => !isActive, signal: ended.signal, keepUndo: undoKeeper(state),
    // The question's third way out (SPEC R1).
    disconnect: () => {
      session.stop();
      app.context.shell.toast(words().disconnected);
    },
  });
  const record = (name: string, input: unknown, result: ToolResult, note: CallNote, isClosed = false): void => {
    const quizId = quizIdOf(input, result);
    const quiz = quizId === undefined ? undefined : workspace.nameOf(quizId);
    const tool = TOOLS.find((one) => one.name === name);
    state.log.push({ at: workspace.now(), tool: tool?.name ?? "", title: tool?.title ?? "", ...(quiz === undefined ? {} : { quiz }), ...(result.ok && workspace.act ? { act: workspace.act } : {}), outcome: result.ok ? "done" : (note ?? "notDone"), ...(isClosed ? { closed: true as const } : {}) });
    if (state.log.length > LOG_MAX) state.log.splice(0, state.log.length - LOG_MAX);
    for (const listener of [...logged]) listener();
    tellChanged(state);
  };
  const calls = createCalls({ app, state, workspace, isActive: () => isActive, hasEnded, record });

  const session: AgentSession = {
    tools: TOOLS,
    run: calls.run,
    log: state.log,
    onLog(listener) {
      logged.add(listener);
      return () => { logged.delete(listener); };
    },
    get isActive() {
      return isActive;
    },
    onStop(listener) {
      stopped.add(listener);
      return () => { stopped.delete(listener); };
    },
    stop() {
      if (!isActive) return;
      isActive = false;
      ended.abort();
      calls.release();
      release(state, session);
      for (const listener of [...stopped]) listener();
      stopped.clear();
      logged.clear();
      tellChanged(state);
    },
  };
  app.signal.addEventListener("abort", () => { session.stop(); }, { once: true });
  if (!isActive) return session;
  state.session = session;
  tellChanged(state);
  return session;
}

/**
 * A door joins the creator's session, starting it when none runs: the session then lasts while a door holds it.
 * @param state - what "Connect an assistant" keeps for the creator
 * @param door - the door's name
 */
export function joinSession(state: AgentState, door: string): AgentSession {
  // A session that runs with no door named was started by somebody else, who holds it too.
  if (state.session !== null && state.doors.size === 0) state.doors.add("");
  const session = startAgentSession(state.app);
  if (session.isActive) state.doors.add(door);
  return session;
}

/**
 * A door leaves the session ("Stop" on its row, or it failed): the other doors go on, and the session ends when this
 * was the last one. A door that had not joined changes nothing.
 * @param state - what "Connect an assistant" keeps for the creator
 * @param door - the door's name
 */
export function leaveSession(state: AgentState, door: string): void {
  if (!state.doors.delete(door)) return;
  if (state.doors.size === 0) state.session?.stop();
  else tellChanged(state);
}
