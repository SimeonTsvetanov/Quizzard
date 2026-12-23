// @vitest-environment jsdom
// A session of an assistant in the creator (agent/session.ts; agents PLAN AG-02): the catalogue over the real
// workspace, one call at a time with the app's updates held off, every call in the list of what was done (nothing of
// a quiz but its name), and "Disconnect" ends it for good.
import { TOOLS } from "@simeonts/quizzard-quiz-agent-tools";
import { describe, expect, it } from "vitest";
import { CALL_INPUT_MAX, LOG_MAX, QUEUE_MAX, createAgentState, startAgentSession } from "../src/agent/session.ts";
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

  it("refuses an input that is too large before it waits for its turn, and says the limit", async () => {
    const fake = connected();
    const session = startAgentSession(fake.app);
    fake.answer = "later";
    const quiz = await fake.store.put(pubNight(fake.env), []);
    // A call is running (it waits for the person): the large one is answered without waiting for it.
    const running = session.run("remove_item", { quizId: quiz.id, what: "quiz" });
    const large = await session.run("create_quiz", { quiz: { name: "x".repeat(CALL_INPUT_MAX) } });
    expect(large).toMatchObject({ ok: false, text: expect.stringContaining(`the most is ${String(CALL_INPUT_MAX)}`) as string });
    expect(session.log.map((entry) => [entry.tool, entry.outcome])).toEqual([["create_quiz", "notDone"]]);
    await expect.poll(() => fake.asked.length).toBe(1);
    fake.decide(false);
    await running;
    expect((await fake.store.list()).map((line) => line.name)).toEqual(["Pub night"]);
  });

  it("lets only so many calls wait: one more is answered busy at once, and the ones waiting still run in order", async () => {
    const fake = connected();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const session = startAgentSession(fake.app);
    fake.answer = "later";
    const running = session.run("remove_item", { quizId: quiz.id, what: "quiz" });
    const waiting = Array.from({ length: QUEUE_MAX }, (_unused, index) => session.run("update_quiz", { quizId: quiz.id, name: `Name ${String(index + 1)}` }));
    const over = await session.run("update_quiz", { quizId: quiz.id, name: "One too many" });
    expect(over).toMatchObject({ ok: false, text: expect.stringContaining("Try again when the earlier calls are done") as string });
    expect(session.log.map((entry) => entry.outcome)).toEqual(["busy"]);
    await expect.poll(() => fake.asked.length).toBe(1);
    fake.decide(false);
    await running;
    expect((await Promise.all(waiting)).every((result) => result.ok)).toBe(true);
    const stored = await fake.store.get(quiz.id);
    expect(stored.ok && stored.quiz.name).toBe(`Name ${String(QUEUE_MAX)}`);
    // Room again once they are done.
    expect((await session.run("update_quiz", { quizId: quiz.id, name: "Later" })).ok).toBe(true);
  });

  it("Disconnect answers the call that waits for the person and every call behind it at once, and lets updates through again", async () => {
    const fake = connected();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const session = startAgentSession(fake.app);
    fake.answer = "later";
    const asking = session.run("remove_item", { quizId: quiz.id, what: "quiz" });
    const behind = [1, 2, 3].map((n) => session.run("update_quiz", { quizId: quiz.id, name: `Name ${String(n)}` }));
    await expect.poll(() => fake.asked.length).toBe(1);
    expect(fake.held).toBe(1);
    session.stop();
    // At once: the hold is gone before any of the calls has answered.
    expect(fake.held).toBe(0);
    const answers = await Promise.all([asking, ...behind]);
    expect(answers.map((answer) => [answer.ok, answer.text.includes("disconnected")])).toEqual([[false, true], [false, true], [false, true], [false, true]]);
    expect(fake.asked[0]?.signal?.aborted).toBe(true);
    expect((await fake.store.list()).map((line) => line.name)).toEqual(["Pub night"]);
    expect(fake.held).toBe(0);
    // The next session's first call waits for nothing that is left over.
    expect((await startAgentSession(fake.app).run("update_quiz", { quizId: quiz.id, name: "Next session" })).ok).toBe(true);
  });

  it("does not run a call its caller cancelled while it waited for its turn", async () => {
    const fake = connected();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const session = startAgentSession(fake.app);
    fake.answer = "later";
    const running = session.run("remove_item", { quizId: quiz.id, what: "quiz" });
    const caller = new AbortController();
    const cancelled = session.run("update_quiz", { quizId: quiz.id, name: "Cancelled" }, { signal: caller.signal });
    const kept = session.run("update_quiz", { quizId: quiz.id, name: "Kept" }, { signal: new AbortController().signal });
    caller.abort();
    await expect.poll(() => fake.asked.length).toBe(1);
    fake.decide(false);
    await running;
    expect(await cancelled).toMatchObject({ ok: false, text: expect.stringContaining("cancelled before the app started it") as string });
    expect((await kept).ok).toBe(true);
    const stored = await fake.store.get(quiz.id);
    expect(stored.ok && stored.quiz.name).toBe("Kept");
    expect(session.log.map((entry) => entry.tool)).toEqual(["remove_item", "update_quiz"]);
  });

  it("after a no, refuses the deletes that were already waiting — without asking — and never asks about the same thing again (SPEC R1)", async () => {
    const fake = connected();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const other = await fake.store.put(pubNight(fake.env, "Music night"), []);
    const roundId = quiz.rounds[0]?.id ?? "";
    const session = startAgentSession(fake.app);
    fake.answer = "later";
    const first = session.run("remove_item", { quizId: quiz.id, what: "round", id: roundId });
    const queued = [
      session.run("remove_item", { quizId: other.id, what: "quiz" }),
      session.run("remove_item", { quizId: quiz.id, what: "quiz" }),
      session.run("update_quiz", { quizId: quiz.id, name: "Still changed" }),
    ];
    await expect.poll(() => fake.asked.length).toBe(1);
    fake.decide(false);
    expect((await first).text).toContain("the person said no in the app");
    const [otherQuiz, sameQuiz, renamed] = await Promise.all(queued);
    for (const answer of [otherQuiz, sameQuiz]) expect(answer).toEqual({ ok: false, text: "Nothing was deleted: the person said no to deleting just now; ask them in the chat first." });
    expect(renamed?.ok).toBe(true);
    expect(fake.asked).toHaveLength(1);
    // Asked again later: the same round is refused without a question; a delete sent after the no is asked about.
    fake.answer = true;
    expect((await session.run("remove_item", { quizId: quiz.id, what: "round", id: roundId })).ok).toBe(false);
    expect(fake.asked).toHaveLength(1);
    expect((await session.run("remove_item", { quizId: other.id, what: "quiz" })).ok).toBe(true);
    expect(fake.asked).toHaveLength(2);
    expect((await fake.store.list()).map((line) => line.name)).toEqual(["Still changed"]);
    expect(session.log.map((entry) => entry.outcome)).toEqual(["declined", "declined", "declined", "done", "declined", "done"]);
    // A new session starts with no such memory.
    session.stop();
    expect((await startAgentSession(fake.app).run("remove_item", { quizId: quiz.id, what: "round", id: roundId })).ok).toBe(true);
    expect(fake.asked).toHaveLength(3);
  });

  it("the question's Disconnect ends the session: nothing is deleted, and the person is told", async () => {
    const fake = connected();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const session = startAgentSession(fake.app);
    fake.answer = "later";
    const asking = session.run("remove_item", { quizId: quiz.id, what: "quiz" });
    await expect.poll(() => fake.asked.length).toBe(1);
    expect(fake.asked[0]?.other?.label).toBe("Disconnect the assistant");
    fake.asked[0]?.other?.run();
    expect(await asking).toMatchObject({ ok: false, text: expect.stringContaining("disconnected") as string });
    expect([session.isActive, fake.toasts.map((toast) => toast.message), (await fake.store.list()).length]).toEqual([false, ["The assistant is disconnected"], 1]);
  });

  it("says nobody was asked — not that the person said no — for a delete during a game", async () => {
    const fake = connected();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    fake.app.go({ screen: "play", quiz: quiz.id });
    await fake.app.shown();
    const session = startAgentSession(fake.app);
    const answer = await session.run("remove_item", { quizId: quiz.id, what: "round", id: quiz.rounds[0]?.id });
    expect(answer.ok).toBe(false);
    expect(answer.text).toContain("the person was not asked");
    expect(answer.text).not.toContain("said no");
    expect(session.log.map((entry) => entry.outcome)).toEqual(["busy"]);
  });

  it("ends with the creator", () => {
    const fake = connected();
    const session = startAgentSession(fake.app);
    fake.close();
    expect(session.isActive).toBe(false);
    expect(startAgentSession(fake.app).isActive).toBe(false);
  });
});
