// @vitest-environment jsdom
// Door A, the browser's own assistant (agent/webmcp.ts; agents PLAN AG-04), against a fake `document.modelContext` in
// the shape Chrome ships on 2026-12-23 (docs/agents/STACK.md): `registerTool(tool, { signal })` returns a Promise and
// an aborted signal takes the tool back. All tools or none, one signal for all, the hints as annotations, a call
// through to the creator's session, and one honest line where the browser has no such API.
import { RESULT_MAX, TOOLS } from "@simeonts/quizzard-quiz-agent-tools";
import { describe, expect, it } from "vitest";
import { type AgentState, createAgentState } from "../src/agent/session.ts";
import { type ModelContext, type WebMcpTool, answerText, browserDoorBody, connectBrowserDoor, modelContextOf, resumeBrowserDoor } from "../src/agent/webmcp.ts";
import { freeName } from "../src/app/library-load.ts";
import { AGENT_WORDS } from "../src/i18n/agent.ts";
import { readBrowserDoor, writeBrowserDoor } from "../src/storage/agent-door.ts";
import { AGENT_BROWSER_KEY, writeAgentSwitch } from "../src/storage/agent-switch.ts";
import { takeGame } from "../src/storage/game.ts";
import { type FakeApp, fakeApp, pubNight } from "./agent-app.ts";

/** A fake creator with "Connect an assistant" on. */
function connected(): { readonly fake: FakeApp; readonly state: AgentState } {
  const fake = fakeApp();
  Object.assign(fake.app, { host: document.createElement("div"), draw: () => { fake.redraws += 1; } });
  return { fake, state: createAgentState(fake.app, { freeName, takeGame }) };
}

/** What the fake browser holds and saw. */
interface FakeBrowser {
  readonly host: { readonly modelContext: ModelContext };
  /** The tools registered now, by name. */
  readonly tools: Map<string, WebMcpTool>;
  /** The signal of every `registerTool` call, in order. */
  readonly signals: AbortSignal[];
  /** A tool's name the browser refuses; none at first. */
  refuse: string | null;
}

/**
 * The browser's side in today's shape.
 * @param shape - `promise`: registerTool answers with a Promise (Chrome 151+); `plain`: with nothing (before that)
 */
function fakeBrowser(shape: "promise" | "plain" = "promise"): FakeBrowser {
  const browser: FakeBrowser = { host: { modelContext: { registerTool } }, tools: new Map(), signals: [], refuse: null };
  const take = (tool: WebMcpTool, signal: AbortSignal): void => {
    if (signal.aborted) throw new DOMException("The registration was aborted", "AbortError");
    if (tool.name === browser.refuse) throw new TypeError(`The browser refuses ${tool.name}`);
    if (browser.tools.has(tool.name)) throw new DOMException(`${tool.name} is registered already`, "InvalidStateError");
    browser.tools.set(tool.name, tool);
    signal.addEventListener("abort", () => { browser.tools.delete(tool.name); }, { once: true });
  };
  function registerTool(tool: WebMcpTool, options: { readonly signal: AbortSignal }): unknown {
    browser.signals.push(options.signal);
    if (shape === "plain") {
      take(tool, options.signal);
      return undefined;
    }
    return new Promise<void>((resolve, reject) => {
      queueMicrotask(() => {
        try {
          take(tool, options.signal);
          resolve();
        } catch (error) {
          reject(error instanceof Error ? error : new Error("refused"));
        }
      });
    });
  }
  return browser;
}

const DRAFT = { name: "Capitals", rounds: [{ name: "Europe", questions: [{ q: "The capital of France?", a: "Paris" }, { q: "The capital of Italy?", a: "Rome" }] }] };
const prefsOf = (fake: FakeApp): FakeApp["app"]["context"]["storage"]["prefs"] => fake.app.context.storage.prefs;
/** The row as the sheet draws it now: its state, its line and its button's words. */
function row(state: AgentState): { readonly status: string | null; readonly text: string; readonly button: HTMLButtonElement | null; readonly alert: boolean } {
  const body = browserDoorBody(state);
  if (!(body instanceof HTMLElement)) throw new Error("the row is not an element");
  return { status: body.getAttribute("data-agent-browser"), text: body.querySelector("p")?.textContent ?? "", button: body.querySelector("button"), alert: body.querySelector('[role="alert"]') !== null };
}

describe("looking for the browser's API", () => {
  it("takes document.modelContext with registerTool, and nothing else", () => {
    const context = { registerTool: () => Promise.resolve() };
    expect(modelContextOf({ modelContext: context })).toBe(context);
    for (const host of [{}, { modelContext: null }, { modelContext: {} }, { modelContext: { registerTool: "yes" } }, { modelContext: { provideContext: () => undefined } }]) expect(modelContextOf(host)).toBeNull();
    expect(modelContextOf(document)).toBeNull();
  });
});

describe("turning the browser's door on", () => {
  it("registers every tool of the catalogue under one signal, with the hints as annotations", async () => {
    const { state } = connected();
    const browser = fakeBrowser();
    const door = connectBrowserDoor(state, browser.host);
    expect(door.status).toBe("off");
    const turning = door.turnOn();
    expect(door.status).toBe("starting");
    await turning;
    expect(door.status).toBe("on");
    expect(TOOLS).toHaveLength(16);
    expect([...browser.tools.keys()]).toEqual(TOOLS.map((tool) => tool.name));
    expect(new Set(browser.signals).size).toBe(1);
    expect(browser.signals[0]?.aborted).toBe(false);
    for (const tool of TOOLS) {
      const given = browser.tools.get(tool.name);
      expect(given?.title, tool.name).toBe(tool.title);
      expect(given?.description, tool.name).toBe(tool.description);
      expect(given?.inputSchema, tool.name).toBe(tool.inputSchema);
      expect(given?.annotations, tool.name).toEqual({ readOnlyHint: tool.hints.readOnly, consequentialHint: tool.hints.asksPerson || tool.name === "set_media", untrustedContentHint: tool.hints.returnsUserText });
      expect(Object.keys(given ?? {}).sort(), tool.name).toEqual(["annotations", "description", "execute", "inputSchema", "name", "title"]);
    }
    expect(browser.tools.get("get_round")?.annotations).toEqual({ readOnlyHint: true, consequentialHint: false, untrustedContentHint: true });
    expect(browser.tools.get("remove_item")?.annotations).toEqual({ readOnlyHint: false, consequentialHint: true, untrustedContentHint: false });
    // It replaces, cuts or takes off a question's clip without the app's own question (review B2).
    expect(browser.tools.get("set_media")?.annotations).toEqual({ readOnlyHint: false, consequentialHint: true, untrustedContentHint: true });
    // The session runs, so the banner shows; and the device remembers the door.
    expect(state.session?.isActive).toBe(true);
    expect(readBrowserDoor(prefsOf(connected().fake))).toBe(false);
    expect(readBrowserDoor(state.app.context.storage.prefs)).toBe(true);
  });

  it("does nothing on a second press, and joins a session that runs already", async () => {
    const { state } = connected();
    const browser = fakeBrowser();
    const door = connectBrowserDoor(state, browser.host);
    expect(connectBrowserDoor(state, fakeBrowser().host)).toBe(door);
    await Promise.all([door.turnOn(), door.turnOn()]);
    await door.turnOn();
    expect(browser.signals).toHaveLength(TOOLS.length);
    expect(browser.tools.size).toBe(TOOLS.length);
  });

  it("takes a browser whose registerTool answers with nothing (before it returned a Promise)", async () => {
    const { state } = connected();
    const browser = fakeBrowser("plain");
    const door = connectBrowserDoor(state, browser.host);
    await door.turnOn();
    expect([door.status, browser.tools.size]).toEqual(["on", TOOLS.length]);
    door.stop();
    expect([door.status, browser.tools.size]).toEqual(["off", 0]);
  });
});

describe("a call from the browser's assistant", () => {
  it("goes to the session and comes back as the sentence with the data as JSON", async () => {
    const { fake, state } = connected();
    const browser = fakeBrowser();
    await connectBrowserDoor(state, browser.host).turnOn();
    const answer = await browser.tools.get("create_quiz")?.execute({ quiz: DRAFT }, { signal: new AbortController().signal });
    expect(typeof answer).toBe("string");
    const [sentence, data] = (answer ?? "").split("\n");
    expect(sentence).toMatch(/^The quiz was made/);
    const stored = await fake.store.list();
    expect(stored.map((line) => line.name)).toEqual(["Capitals"]);
    expect(JSON.parse(data ?? "null")).toMatchObject({ quizId: stored[0]?.id });
    expect(state.log.map((entry) => [entry.tool, entry.quiz, entry.outcome])).toEqual([["create_quiz", "Capitals", "done"]]);
    // With no options at all, as a browser of another version may call it.
    expect(await browser.tools.get("list_quizzes")?.execute({})).toMatch(/Capitals/);
  });

  it("answers a tool that could not do its work with why, in words: it never throws", async () => {
    const { fake, state } = connected();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const browser = fakeBrowser();
    await connectBrowserDoor(state, browser.host).turnOn();
    const session = state.session;
    const refused = await browser.tools.get("update_quiz")?.execute({ quizId: "no such quiz", name: "X" });
    expect(refused).toBe((await session?.run("update_quiz", { quizId: "no such quiz", name: "X" }))?.text);
    expect(refused).toMatch(/no such quiz/);
    await expect(browser.tools.get("update_quiz")?.execute("not an object")).resolves.toEqual(expect.any(String));
    fake.answer = false;
    await expect(browser.tools.get("remove_item")?.execute({ quizId: quiz.id, what: "round", id: quiz.rounds[0]?.id })).resolves.toMatch(/said no|declined|did not allow|not deleted|kept/i);
    expect((await fake.store.get(quiz.id)).ok).toBe(true);
    expect(state.log.map((entry) => entry.outcome)).toEqual(["notDone", "notDone", "notDone", "declined"]);
  });

  it("is not started when the browser cancelled it already", async () => {
    const { fake, state } = connected();
    const browser = fakeBrowser();
    await connectBrowserDoor(state, browser.host).turnOn();
    const cancelled = new AbortController();
    cancelled.abort();
    expect(await browser.tools.get("create_quiz")?.execute({ quiz: DRAFT }, { signal: cancelled.signal })).toMatch(/^Nothing was done/);
    expect(await fake.store.list()).toEqual([]);
    expect(state.log).toEqual([]);
  });

  it("is not run when the browser cancels it while it waits for its turn behind another call", async () => {
    const { fake, state } = connected();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const browser = fakeBrowser();
    await connectBrowserDoor(state, browser.host).turnOn();
    fake.answer = "later";
    const asking = browser.tools.get("remove_item")?.execute({ quizId: quiz.id, what: "quiz" });
    const cancelled = new AbortController();
    const waiting = browser.tools.get("create_quiz")?.execute({ quiz: DRAFT }, { signal: cancelled.signal });
    await expect.poll(() => fake.asked.length).toBe(1);
    cancelled.abort();
    fake.decide(false);
    await asking;
    expect(await waiting).toMatch(/^Nothing was done: the call was cancelled/);
    expect((await fake.store.list()).map((line) => line.name)).toEqual(["Pub night"]);
    expect(state.log.map((entry) => entry.tool)).toEqual(["remove_item"]);
  });

  it("answers in words after the person stopped, when a browser still holds a tool", async () => {
    const { fake, state } = connected();
    const browser = fakeBrowser();
    const door = connectBrowserDoor(state, browser.host);
    await door.turnOn();
    const held = browser.tools.get("create_quiz");
    door.stop();
    expect(await held?.execute({ quiz: DRAFT })).toMatch(/disconnected/);
    expect(await fake.store.list()).toEqual([]);
  });
});

describe("an answer as text", () => {
  it("is the sentence alone for a refusal and for an answer without data", () => {
    expect(answerText({ ok: false, text: "No." })).toBe("No.");
    expect(answerText({ ok: true, text: "Done." })).toBe("Done.");
    expect(answerText({ ok: true, text: "Done.", data: { quizId: "q1", rounds: [1, 2] } })).toBe('Done.\n{"quizId":"q1","rounds":[1,2]}');
  });

  it("never passes the catalogue's limit", () => {
    const text = "a".repeat(100);
    const fits = answerText({ ok: true, text, data: "b".repeat(RESULT_MAX - 103) });
    expect(fits).toHaveLength(RESULT_MAX);
    const over = answerText({ ok: true, text, data: "b".repeat(RESULT_MAX - 102) });
    expect(over.length).toBeLessThanOrEqual(RESULT_MAX);
    expect(over).toMatch(/^a{100}\n\(The data was left out/);
    expect(answerText({ ok: false, text: "c".repeat(RESULT_MAX + 5) })).toHaveLength(RESULT_MAX);
    expect(answerText({ ok: true, text: "c".repeat(RESULT_MAX), data: 1 }).length).toBeLessThanOrEqual(RESULT_MAX);
  });
});

describe("taking the tools back", () => {
  it("Stop aborts the one signal, ends the session and forgets the door", async () => {
    const { fake, state } = connected();
    const browser = fakeBrowser();
    const door = connectBrowserDoor(state, browser.host);
    await door.turnOn();
    door.stop();
    expect(browser.signals[0]?.aborted).toBe(true);
    expect([door.status, browser.tools.size, state.session]).toEqual(["off", 0, null]);
    expect(prefsOf(fake).get<unknown>(AGENT_BROWSER_KEY, "nothing")).toBe("nothing");
    // And it can be turned on again, under a new signal.
    await door.turnOn();
    expect([door.status, browser.tools.size, browser.signals.at(-1)?.aborted]).toEqual(["on", TOOLS.length, false]);
  });

  it("Disconnect (the session's stop) does the same", async () => {
    const { fake, state } = connected();
    const browser = fakeBrowser();
    const door = connectBrowserDoor(state, browser.host);
    await door.turnOn();
    state.session?.stop();
    expect([door.status, browser.tools.size, state.session]).toEqual(["off", 0, null]);
    expect(readBrowserDoor(prefsOf(fake))).toBe(false);
  });

  it("Stop while the browser is still taking the tools leaves none behind", async () => {
    const { fake, state } = connected();
    const browser = fakeBrowser();
    const door = connectBrowserDoor(state, browser.host);
    const turning = door.turnOn();
    door.stop();
    await turning;
    expect([door.status, browser.tools.size, state.session, readBrowserDoor(prefsOf(fake))]).toEqual(["off", 0, null, false]);
  });

  it("the creator's end aborts the signal too, and the device still remembers the door for the next visit", async () => {
    const { fake, state } = connected();
    const browser = fakeBrowser();
    const door = connectBrowserDoor(state, browser.host);
    await door.turnOn();
    fake.close();
    expect([door.status, browser.tools.size, browser.signals[0]?.aborted]).toEqual(["off", 0, true]);
    expect(readBrowserDoor(prefsOf(fake))).toBe(true);
    await door.turnOn();
    expect(browser.tools.size).toBe(0);
  });

  it("turning the beta switch off forgets the door with it", () => {
    const { fake } = connected();
    writeBrowserDoor(prefsOf(fake), true);
    writeAgentSwitch(prefsOf(fake), false);
    expect(readBrowserDoor(prefsOf(fake))).toBe(false);
    for (const kept of ["true", 1, null, {}]) {
      prefsOf(fake).set(AGENT_BROWSER_KEY, kept);
      expect(readBrowserDoor(prefsOf(fake))).toBe(false);
    }
  });
});

describe("doors and sessions that overlap", () => {
  it("registers every tool once again after Disconnect: nothing of the session before is left in the browser", async () => {
    const { state } = connected();
    const browser = fakeBrowser();
    const door = connectBrowserDoor(state, browser.host);
    await door.turnOn();
    const first = state.session;
    first?.stop();
    expect(browser.tools.size).toBe(0);
    // Pressed twice in a row, as a person in a hurry does.
    await Promise.all([door.turnOn(), door.turnOn()]);
    expect([door.status, browser.tools.size, state.session === first, state.session?.isActive]).toEqual(["on", TOOLS.length, false, true]);
    expect(browser.signals).toHaveLength(TOOLS.length * 2);
    expect(browser.signals.map((signal) => signal.aborted)).toEqual([...TOOLS.map(() => true), ...TOOLS.map(() => false)]);
  });

  it("a second creator in the same page registers nothing over the first one's tools: its door fails whole, the first one's calls still land in its own library", async () => {
    const one = connected();
    const two = connected();
    const browser = fakeBrowser();
    await connectBrowserDoor(one.state, browser.host).turnOn();
    const second = connectBrowserDoor(two.state, browser.host);
    await second.turnOn();
    expect([second.status, two.state.session, browser.tools.size]).toEqual(["failed", null, TOOLS.length]);
    expect(browser.signals.slice(TOOLS.length).every((signal) => signal.aborted)).toBe(true);
    await browser.tools.get("create_quiz")?.execute({ quiz: DRAFT });
    expect([(await one.fake.store.list()).length, (await two.fake.store.list()).length]).toEqual([1, 0]);
  });
});

describe("a browser that refuses a tool", () => {
  it.each(["get_guide", "update_question", "open_in_app"])("rolls every tool back when %s is refused, and says so in the row", async (refused) => {
    const { fake, state } = connected();
    const browser = fakeBrowser();
    browser.refuse = refused;
    const door = connectBrowserDoor(state, browser.host);
    writeBrowserDoor(prefsOf(fake), true);
    await door.turnOn();
    // The registrations still on their way end too.
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(door.status).toBe("failed");
    expect(browser.tools.size).toBe(0);
    expect(browser.signals.every((signal) => signal.aborted)).toBe(true);
    expect(state.session).toBeNull();
    expect(readBrowserDoor(prefsOf(fake))).toBe(false);
    const shown = row(state);
    expect([shown.status, shown.text, shown.alert, shown.button?.textContent]).toEqual(["failed", AGENT_WORDS.en.browserFailed, true, AGENT_WORDS.en.browserTurnOn]);

    // A second try, once the browser takes them all.
    browser.refuse = null;
    shown.button?.click();
    await expect.poll(() => door.status).toBe("on");
    expect(browser.tools.size).toBe(TOOLS.length);
  });

  it("leaves a session another door started running", async () => {
    const { state, fake } = connected();
    const { startAgentSession } = await import("../src/agent/session.ts");
    const session = startAgentSession(fake.app);
    const browser = fakeBrowser("plain");
    browser.refuse = "check_quiz";
    const door = connectBrowserDoor(state, browser.host);
    await door.turnOn();
    expect([door.status, browser.tools.size, state.session === session, session.isActive]).toEqual(["failed", 0, true, true]);
  });
});

describe("the row in the sheet", () => {
  it("says honestly, in one line and with no button, that this browser has no such door", () => {
    const { state } = connected();
    const door = connectBrowserDoor(state);
    expect(door.status).toBe("absent");
    const shown = row(state);
    expect([shown.status, shown.text, shown.button, shown.alert]).toEqual(["absent", AGENT_WORDS.en.browserAbsent, null, false]);
    expect(shown.text).toMatch(/Opera/);
    expect(shown.text).not.toMatch(/Coming/);
  });

  it("does nothing where the browser has no API, even when the device remembers the door", async () => {
    const { fake, state } = connected();
    writeBrowserDoor(prefsOf(fake), true);
    resumeBrowserDoor(state, { navigator: { modelContext: fakeBrowser().host.modelContext } });
    const door = connectBrowserDoor(state);
    await door.turnOn();
    door.stop();
    expect([door.status, state.session]).toEqual(["absent", null]);
    // Kept: the same device may open the app in a browser that has the door (or with its flag on) the next time.
    expect(readBrowserDoor(prefsOf(fake))).toBe(true);
  });

  it("offers the button while off, and Stop while on; a press turns it", async () => {
    const { state } = connected();
    const browser = fakeBrowser();
    const door = connectBrowserDoor(state, browser.host);
    let told = 0;
    state.changed.add(() => { told += 1; });
    const off = row(state);
    expect([off.status, off.text, off.button?.textContent, off.button?.dataset["agentKeep"]]).toEqual(["off", AGENT_WORDS.en.browserOff, AGENT_WORDS.en.browserTurnOn, "browser"]);
    off.button?.click();
    expect([row(state).status, row(state).text, row(state).button?.textContent]).toEqual(["starting", AGENT_WORDS.en.browserStarting, AGENT_WORDS.en.browserStop]);
    await expect.poll(() => door.status).toBe("on");
    expect(told).toBeGreaterThan(0);
    const on = row(state);
    expect([on.status, on.text, on.button?.textContent, on.button?.dataset["agentKeep"]]).toEqual(["on", AGENT_WORDS.en.browserOn, AGENT_WORDS.en.browserStop, "browser"]);
    on.button?.click();
    expect([row(state).status, browser.tools.size]).toEqual(["off", 0]);
  });

  it("speaks the creator's language", () => {
    const { fake, state } = connected();
    connectBrowserDoor(state, fakeBrowser().host);
    for (const lang of ["bg", "de"] as const) {
      Object.assign(fake.app, { lang });
      expect([row(state).text, row(state).button?.textContent]).toEqual([AGENT_WORDS[lang].browserOff, AGENT_WORDS[lang].browserTurnOn]);
    }
  });
});

describe("a device that remembers the door", () => {
  it("hands the browser the tools again without a tap", async () => {
    const { fake, state } = connected();
    const browser = fakeBrowser();
    writeBrowserDoor(prefsOf(fake), true);
    resumeBrowserDoor(state, browser.host);
    const door = connectBrowserDoor(state);
    await expect.poll(() => door.status).toBe("on");
    expect([browser.tools.size, state.session?.isActive]).toEqual([TOOLS.length, true]);
  });

  it("registers nothing on a device that does not", async () => {
    const { state } = connected();
    const browser = fakeBrowser();
    resumeBrowserDoor(state, browser.host);
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect([connectBrowserDoor(state).status, browser.signals.length, state.session]).toEqual(["off", 0, null]);
  });
});
