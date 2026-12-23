// @vitest-environment jsdom
// A session of an assistant in the creator (agent/session.ts; agents PLAN AG-02): the catalogue over the real
// workspace, one call at a time with the app's updates held off, every call in the list of what was done (nothing of
// a quiz but its name), and "Disconnect" ends it for good.
import { TOOLS } from "@simeonts/quizzard-quiz-agent-tools";
import { describe, expect, it } from "vitest";
import { LOG_MAX, createAgentState, startAgentSession } from "../src/agent/session.ts";
import { freeName } from "../src/app/library-load.ts";
import { takeGame } from "../src/storage/game.ts";
import { type FakeApp, fakeApp, pubNight } from "./agent-app.ts";

/** A fake creator with "Connect an assistant" on; it has an element of its own for the screen's keeper. */
function connected(): FakeApp {
  const fake = fakeApp();
  Object.assign(fake.app, { host: document.createElement("div"), draw: () => { fake.redraws += 1; } });
  createAgentState(fake.app, { freeName, takeGame });
  return fake;
}

const DRAFT = { name: "Capitals", rounds: [{ name: "Europe", questions: [{ q: "The capital of France?", a: "Paris" }, { q: "The capital of Italy?", a: "Rome" }] }] };

describe("a session", () => {
  it("is refused where Connect an assistant is not on", () => {
    expect(() => startAgentSession(fakeApp().app)).toThrow("Connect an assistant is not on");
  });

  it("lists the catalogue and runs a tool against the creator's own library", async () => {
    const fake = connected();
    const session = startAgentSession(fake.app);
    expect(session.tools).toBe(TOOLS);
    const made = await session.run("create_quiz", { quiz: DRAFT });
    expect(made.ok).toBe(true);
    expect((await fake.store.list()).map((line) => [line.name, line.rounds, line.questions])).toEqual([["Capitals", 1, 2]]);
    expect(startAgentSession(fake.app)).toBe(session);
  });

  it("applies calls one at a time, in order, with updates held off while one runs", async () => {
    const fake = connected();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const session = startAgentSession(fake.app);
    const calls = [1, 2, 3].map((n) => session.run("update_quiz", { quizId: quiz.id, name: `Name ${String(n)}` }));
    await Promise.resolve();
    expect(fake.held).toBe(1);
    const results = await Promise.all(calls);
    expect(results.map((result) => result.ok)).toEqual([true, true, true]);
    const stored = await fake.store.get(quiz.id);
    expect(stored.ok && stored.quiz.name).toBe("Name 3");
    expect(fake.held).toBe(0);
  });

  it("records every call: when, which tool, the quiz's name and how it ended", async () => {
    const fake = connected();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const session = startAgentSession(fake.app);
    let told = 0;
    session.onLog(() => { told += 1; });
    await session.run("get_quiz", { quizId: quiz.id });
    await session.run("update_quiz", { quizId: "no such quiz", name: "X" });
    fake.answer = false;
    await session.run("remove_item", { quizId: quiz.id, what: "round", id: quiz.rounds[0]?.id });
    await session.run("create_quiz", { quiz: DRAFT });
    await session.run("no_such_tool", { quizId: quiz.id });
    expect(session.log.map((entry) => [entry.tool, entry.title, entry.quiz, entry.outcome])).toEqual([
      ["get_quiz", "Read a quiz's outline", "Pub night", "done"],
      ["update_quiz", "Change a quiz's settings", undefined, "notDone"],
      ["remove_item", "Remove a question, a round or a quiz", "Pub night", "declined"],
      ["create_quiz", "Make a quiz", "Capitals", "done"],
      ["", "", "Pub night", "notDone"],
    ]);
    expect(told).toBe(5);
    for (const entry of session.log) expect(Number.isNaN(Date.parse(entry.at))).toBe(false);
    // Nothing of a quiz but its name: no question, no answer.
    expect(JSON.stringify(session.log)).not.toMatch(/Paris|river|Seine/);
  });

  it("keeps only the newest calls", async () => {
    const fake = connected();
    const session = startAgentSession(fake.app);
    for (let n = 0; n < LOG_MAX + 3; n += 1) await session.run("list_quizzes", {});
    expect(session.log).toHaveLength(LOG_MAX);
  });

  it("ends with Disconnect: waiting calls are refused, nothing more changes, and the list stays to be read", async () => {
    const fake = connected();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const session = startAgentSession(fake.app);
    let stops = 0;
    session.onStop(() => { stops += 1; });
    const first = session.run("update_quiz", { quizId: quiz.id, name: "Before the end" });
    const second = session.run("update_quiz", { quizId: quiz.id, name: "After the end" });
    await first;
    session.stop();
    session.stop();
    expect((await second)).toMatchObject({ ok: false, text: expect.stringContaining("disconnected") as string });
    expect([session.isActive, stops]).toEqual([false, 1]);
    const stored = await fake.store.get(quiz.id);
    expect(stored.ok && stored.quiz.name).toBe("Before the end");
    expect(session.log).toHaveLength(1);
    const next = startAgentSession(fake.app);
    expect(next).not.toBe(session);
    expect(next.log).toHaveLength(1);
  });

  it("ends with the creator", () => {
    const fake = connected();
    const session = startAgentSession(fake.app);
    fake.close();
    expect(session.isActive).toBe(false);
    expect(startAgentSession(fake.app).isActive).toBe(false);
  });
});
