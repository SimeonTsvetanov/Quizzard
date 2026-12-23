// A session of an assistant in one mounted creator (agents SPEC §4a, PLAN AG-02): the catalogue of tools over the
// creator's real workspace, the queue that applies one call at a time, and the list of what was done. A door — the
// browser's own assistant (WebMCP, AG-04) or the relay for MCP clients (AG-07) — starts the session and calls `run`;
// the person ends it with "Disconnect". A creator has one session at a time: a second door joins the one running.
import { TOOLS, type Tool, type ToolResult, runTool } from "@simeonts/quizzard-quiz-agent-tools";
import type { App } from "../app/state.ts";
import { updateHold, whileHeld } from "../dom/update-hold.ts";
import { AGENT_WORDS, type AgentWords } from "../i18n/agent.ts";
import { type ScreenKeeper, createScreenKeeper } from "./screen.ts";
import type { AgentServices, CallNote } from "./desk.ts";
import { createWorkspace } from "./workspace.ts";

/** Most calls the list of what was done keeps; older ones are dropped. */
export const LOG_MAX = 200;

/** How a call ended, for the person: done, not done — and why, when the app knows (workspace.ts `CallNote`). */
export type LogOutcome = "done" | "notDone" | NonNullable<CallNote>;

/** One call in the list of what the assistant did. Nothing of a quiz but its name. */
export interface LogEntry {
  /** When the call ended, ISO 8601. */
  readonly at: string;
  /** The tool's name in the catalogue. */
  readonly tool: string;
  /** The tool's title in the catalogue (English); the sheet shows the app's words for `tool`. */
  readonly title: string;
  /** The name of the quiz the call was about, when it named one. */
  readonly quiz?: string;
  readonly outcome: LogOutcome;
}

/** A running session, as a door sees it. */
export interface AgentSession {
  /** The catalogue: what a door lists. */
  readonly tools: readonly Tool[];
  /**
   * Runs a tool. Calls are applied one at a time, in the order they came; it never throws.
   * @param name - the tool's name
   * @param input - what the assistant sent (anything)
   */
  run(name: string, input: unknown): Promise<ToolResult>;
  /** What the assistant did in this creator, the oldest first. */
  readonly log: readonly LogEntry[];
  /** Tells after every call; returns the way to stop listening. */
  onLog(listener: () => void): () => void;
  /** `false` once the session was stopped. */
  readonly isActive: boolean;
  /** Tells once when the session stops (the person pressed "Disconnect", the creator closed); returns the way to stop listening. */
  onStop(listener: () => void): () => void;
  /** Ends the session: calls still waiting are refused, nothing more is changed. */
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
  /** The assistant's sheet while it is open (sheet.ts). */
  sheet: { readonly element: HTMLDialogElement; close(): void } | null;
  /** The banner while a session runs (banner.ts). */
  banner: HTMLElement | null;
  /** Told when the list, the session or the sheet changed. */
  readonly changed: Set<() => void>;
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
      isOwn: (element) => element === state.banner,
      ownWindow: () => ({ element: state.sheet?.element ?? null, close: () => { state.sheet?.close(); } }),
    }),
    log: [],
    session: null,
    sheet: null,
    banner: null,
    changed: new Set(),
  };
  STATES.set(app, state);
  return state;
}

/** Tells everything that shows the state. */
export function tellChanged(state: AgentState): void {
  for (const listener of [...state.changed]) listener();
}

/** The id of the quiz a call was about: the one it named, or the one its answer names (a new quiz). */
function quizIdOf(input: unknown, result: ToolResult): string | undefined {
  const named = (value: unknown): string | undefined => {
    const id: unknown = typeof value === "object" && value !== null ? Reflect.get(value, "quizId") : undefined;
    return typeof id === "string" ? id : undefined;
  };
  return named(input) ?? (result.ok ? named(result.data) : undefined);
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
  let queue: Promise<unknown> = Promise.resolve();
  const workspace = createWorkspace(app, { services: state.services, keeper: state.keeper, words: () => agentWords(app), isStopped: () => !isActive });

  const record = (name: string, input: unknown, result: ToolResult): void => {
    const quizId = quizIdOf(input, result);
    const quiz = quizId === undefined ? undefined : workspace.nameOf(quizId);
    const tool = TOOLS.find((one) => one.name === name);
    state.log.push({ at: workspace.now(), tool: tool?.name ?? "", title: tool?.title ?? "", ...(quiz === undefined ? {} : { quiz }), outcome: result.ok ? "done" : (workspace.note ?? "notDone") });
    if (state.log.length > LOG_MAX) state.log.splice(0, state.log.length - LOG_MAX);
    for (const listener of [...logged]) listener();
    tellChanged(state);
  };
  /** One call, with the app's updates held off until it ends (a reload would cut it short). */
  const call = (name: string, input: unknown): Promise<ToolResult> => whileHeld(updateHold(app.context), async () => {
    if (!isActive) return { ok: false, text: "Nothing was done: the person disconnected the assistant in the app." };
    workspace.begin();
    const result = await runTool(name, input, workspace, { registries: app.env.registries });
    record(name, input, result);
    return result;
  });

  const session: AgentSession = {
    tools: TOOLS,
    run(name, input) {
      const result = queue.then(() => call(name, input));
      queue = result.catch(() => undefined);
      return result;
    },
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
      if (state.session === session) state.session = null;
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
