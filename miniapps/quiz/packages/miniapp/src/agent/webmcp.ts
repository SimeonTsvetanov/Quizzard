// Door A (agents SPEC §4a, PLAN AG-04): the browser's own assistant, through WebMCP. Where the browser has
// `document.modelContext.registerTool` (STACK "WebMCP": Chrome's shape of 2026-12, `navigator.modelContext` is gone),
// the sheet's row "In this browser" gets a button; turning it on starts the creator's session and hands the browser
// every tool of the catalogue under ONE `AbortSignal`. All of them or none: when the browser refuses one, the signal
// is aborted and the row says so. "Stop", "Disconnect" and the creator's end abort the signal, which is how a tool
// is taken back. "Stop" ends this door only: a session the other door (remote.ts) also holds goes on for that one. The API changed in most browser versions of 2026: everything that names it is in this file, and a
// browser without it (or with another shape) gets one honest line, never an error.
import { RESULT_MAX, type InputSchema, type Tool, type ToolResult } from "@simeonts/quizzard-quiz-agent-tools";
import { h } from "../dom/h.ts";
import { readBrowserDoor, writeBrowserDoor } from "../storage/agent-door.ts";
import { type AgentSession, type AgentState, CANCELLED, agentWords, joinSession, leaveSession, tellChanged } from "./session.ts";

/** A tool as `registerTool` takes it. */
export interface WebMcpTool {
  readonly name: string;
  /** A few words for a list a person reads (Chromium 158 takes and lists it; a browser that does not know it ignores it). */
  readonly title: string;
  readonly description: string;
  readonly inputSchema: InputSchema;
  readonly annotations: { readonly readOnlyHint: boolean; readonly consequentialHint: boolean; readonly untrustedContentHint: boolean };
  /**
   * Runs the tool for the browser's assistant.
   * @param input - what the assistant sent
   * @param options - the browser's signal that the call was cancelled
   * @returns the answer as text; a tool that could not do its work answers with why, it never throws
   */
  execute(input: unknown, options?: { readonly signal?: AbortSignal }): Promise<string>;
}

/** The part of `document.modelContext` this door uses. A Promise since Chrome 151; nothing before that. */
export interface ModelContext {
  registerTool(tool: WebMcpTool, options: { readonly signal: AbortSignal }): unknown;
}

/** `absent`: the browser has no such API. `failed`: it refused the tools the last time; nothing is registered. */
export type BrowserDoorStatus = "absent" | "off" | "starting" | "on" | "failed";

/** The browser's door of one mounted creator. */
export interface BrowserDoor {
  readonly status: BrowserDoorStatus;
  /** Starts the session and hands the browser the catalogue; settles when the browser took all of it or refused. */
  turnOn(): Promise<void>;
  /** Takes the tools back, forgets the door on this device and leaves the session, which ends when no other door holds it. */
  stop(): void;
}

/** What a call answers when the app broke while running it (the session itself answers every refusal in words). */
export const BROKE = "The tool failed inside the app; it is not known whether anything was changed. Read the quiz again before you go on.";
/** Added in the place of data that would take an answer over the catalogue's limit. */
export const DATA_LEFT_OUT = "(The data was left out: the answer was too large. Ask for less at a time.)";

const DOORS = new WeakMap<AgentState, BrowserDoor>();
/** This door's name among the doors that hold a session (session.ts `joinSession`). */
const DOOR = "browser";

/**
 * The browser's WebMCP API, or `null` where there is none in the shape this door knows.
 * @param host - the document (a plain object in the tests)
 */
export function modelContextOf(host: object): ModelContext | null {
  const context: unknown = Reflect.get(host, "modelContext");
  if (typeof context !== "object" || context === null || typeof Reflect.get(context, "registerTool") !== "function") return null;
  // because the browser's own type is not in TypeScript's DOM library yet; the check above is all this door relies on
  return context as ModelContext;
}

/**
 * A tool's answer as the text an assistant reads: the sentence, then the data as JSON on a line of its own. A
 * refusal is its sentence. Never longer than the catalogue's limit.
 * @param result - what the session answered
 */
export function answerText(result: ToolResult): string {
  if (!result.ok || result.data === undefined) return result.text.slice(0, RESULT_MAX);
  const whole = `${result.text}\n${JSON.stringify(result.data)}`;
  return whole.length <= RESULT_MAX ? whole : `${result.text.slice(0, RESULT_MAX - DATA_LEFT_OUT.length - 1)}\n${DATA_LEFT_OUT}`;
}

/**
 * A tool of the catalogue as the browser takes it: the hints become WebMCP's annotations, and a call goes to the session.
 * @param tool - the catalogue's tool
 * @param session - the creator's session
 */
export function webMcpTool(tool: Tool, session: AgentSession): WebMcpTool {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    // `set_media` replaces, cuts or takes off what a question plays without the app's own question: consequential all the same.
    annotations: { readOnlyHint: tool.hints.readOnly, consequentialHint: tool.hints.asksPerson || tool.name === "set_media", untrustedContentHint: tool.hints.returnsUserText },
    async execute(input, options) {
      if (options?.signal?.aborted === true) return CANCELLED;
      try {
        // The browser's signal goes with the call: cancelled while it waits for its turn, it does not run.
        return answerText(await session.run(tool.name, input, { signal: options?.signal }));
      } catch {
        return BROKE;
      }
    },
  };
}

/**
 * The browser's door of a mounted creator; the same one when asked again.
 * @param state - what "Connect an assistant" keeps for the creator
 * @param host - where `modelContext` is looked for; the page's document when left out
 */
export function connectBrowserDoor(state: AgentState, host: object = document): BrowserDoor {
  const kept = DOORS.get(state);
  if (kept) return kept;
  const { app } = state;
  const { prefs } = app.context.storage;
  const context = modelContextOf(host);
  let status: BrowserDoorStatus = context === null ? "absent" : "off";
  /** The one signal every registered tool hangs on; `null` while nothing is registered or being registered. */
  let registered: AbortController | null = null;
  const end = (next: "off" | "failed"): void => {
    registered?.abort();
    registered = null;
    status = next;
    tellChanged(state);
  };
  const door: BrowserDoor = {
    get status() {
      return status;
    },
    async turnOn() {
      if (context === null || registered !== null || app.signal.aborted) return;
      const controller = new AbortController();
      registered = controller;
      status = "starting";
      const session = joinSession(state, DOOR);
      // "Disconnect" (the sheet's, the banner's) and the creator's end; only a person's own stop forgets the door.
      session.onStop(() => {
        if (registered !== controller) return;
        if (!app.signal.aborted) writeBrowserDoor(prefs, false);
        end("off");
      });
      try {
        await Promise.all(session.tools.map(async (tool) => { await context.registerTool(webMcpTool(tool, session), { signal: controller.signal }); }));
      } catch {
        if (registered !== controller) return;
        // All or none: the tools the browser did take are taken back, and a session only this door held ends with it.
        writeBrowserDoor(prefs, false);
        end("failed");
        leaveSession(state, DOOR);
        return;
      }
      if (registered !== controller) return;
      writeBrowserDoor(prefs, true);
      status = "on";
      tellChanged(state);
    },
    stop() {
      if (status === "absent") return;
      writeBrowserDoor(prefs, false);
      end("off");
      leaveSession(state, DOOR);
    },
  };
  DOORS.set(state, door);
  return door;
}

/**
 * Hands the browser the tools again where the person let its assistant in before (a reload, a later visit), without
 * a tap. Called when "Connect an assistant" arrives in a creator, so only while the beta switch is on.
 * @param state - what "Connect an assistant" keeps for the creator
 * @param host - where `modelContext` is looked for; the page's document when left out
 */
export function resumeBrowserDoor(state: AgentState, host: object = document): void {
  const door = connectBrowserDoor(state, host);
  if (door.status === "off" && readBrowserDoor(state.app.context.storage.prefs)) void door.turnOn();
}

/**
 * The row "In this browser" of the sheet: what the door is, its state, and its button where the browser has the API.
 * @param state - what "Connect an assistant" keeps for the creator
 */
export function browserDoorBody(state: AgentState): Node {
  const door = connectBrowserDoor(state);
  const words = agentWords(state.app);
  const { status } = door;
  const line = (text: string, attributes: Readonly<Record<string, string>> = {}): HTMLElement => h("p", { class: "quiz-agent-door-text", ...attributes }, text);
  if (status === "absent") return h("div", { class: "quiz-agent-door-body", "data-agent-browser": status }, line(words.browserAbsent));
  const isOn = status === "on" || status === "starting";
  const button = h("button", { type: "button", class: isOn ? "button" : "button button--primary", "data-agent-browser-toggle": "", "data-agent-keep": "browser" }, isOn ? words.browserStop : words.browserTurnOn);
  button.addEventListener("click", () => {
    if (isOn) door.stop();
    else void door.turnOn();
  });
  const text = { off: line(words.browserOff), starting: line(words.browserStarting), on: line(words.browserOn), failed: line(words.browserFailed, { role: "alert" }) }[status];
  return h("div", { class: "quiz-agent-door-body", "data-agent-browser": status }, text, button);
}
