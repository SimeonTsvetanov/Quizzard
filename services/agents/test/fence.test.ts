// Fence 5 (docs/agents/PLAN.md §0a): nothing of a quiz is logged by the relay, and nothing is stored that the relay can
// read — the one thing kept is a new quiz made while the app is closed, sealed to its device (second test). A marked text goes through a
// call — in its input and in the app's answer, as sentence and as data — and through a call that times out; then
// everything both Durable Objects keep and every line the Worker wrote is searched for the mark.
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { DESK_NAME } from "../src/desk.ts";
import { LOG_COUNTS, LOG_EVENTS } from "../src/log.ts";
import { hashSecret } from "../src/secret.ts";
import { App, appTools, callTool, inboxKeys, linked, resetDay } from "./support.ts";

const MARK = "ZEBRA-QUIZ-MARK-7731";

/** Every row of every table of an object and every key-value pair (the runtime's own `_cf_KV` table, read as pairs), as one text. */
function dumpOf(stub: DurableObjectStub): Promise<string> {
  return runInDurableObject(stub, (_instance, state) => {
    const sql = state.storage.sql;
    const tables = sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'").toArray();
    const rows = tables.map(({ name }) => [name, sql.exec(`SELECT * FROM "${name}"`).toArray().map((row) => Object.values(row).map((value) => (value instanceof ArrayBuffer ? new TextDecoder().decode(value) : String(value))))]);
    return JSON.stringify([rows, [...state.storage.kv.list()]]);
  });
}

describe("fence 5: nothing of a quiz is stored or logged", () => {
  it("a marked quiz text passes through calls and is nowhere afterwards", async () => {
    await resetDay();
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...parts: unknown[]) => {
        lines.push(parts.map((part) => (typeof part === "string" ? part : JSON.stringify(part))).join(" "));
      });
    }
    const { key, app, token } = await linked();
    const seen: string[] = [];
    app.answer = (call) => {
      seen.push(JSON.stringify(call.input));
      return { ok: true, text: `Added the question "${MARK}".`, data: { question: { text: MARK, answers: [`${MARK} A`] } } };
    };
    const result = await callTool(token, "add_questions", { quiz: "q1", round: "r1", questions: [{ text: `What is ${MARK}?` }] });
    // The mark did travel: the app got it, and the assistant got it back.
    expect(seen.join()).toContain(MARK);
    expect(JSON.stringify(result)).toContain(MARK);
    // A refusal, a call nobody answers (cancelled), and a call the relay refuses itself.
    app.answer = () => ({ ok: false, text: `No question is called ${MARK}.` });
    expect((await callTool(token, "get_question", { question: MARK })).isError).toBe(true);
    app.answer = () => null;
    expect((await callTool(token, "update_question", { text: MARK })).content[0]?.text).toContain("did not answer in time");
    expect((await callTool(token, MARK, { text: MARK })).isError).toBe(true);
    app.close();
    await app.untilClosed();
    expect((await callTool(token, "add_round", { name: MARK })).isError).toBe(true);

    const device = await dumpOf(env.DEVICES.getByName(await hashSecret(key)));
    const desk = await dumpOf(env.DESK.getByName(DESK_NAME));
    // The dumps are real: the device kept its tool list, the desk the sign-in.
    expect(device).toContain("add_questions");
    expect(desk).toContain(await hashSecret(key));
    expect(device).not.toContain(MARK);
    expect(desk).not.toContain(MARK);
    expect(lines.length).toBeGreaterThan(3);
    expect(lines.join("\n")).not.toContain(MARK);
    // Every line is one of the Worker's own: a known event and numbers, nothing else.
    for (const line of lines) {
      const { event, ...counts } = JSON.parse(line) as Record<string, unknown>;
      expect(LOG_EVENTS).toContain(event);
      for (const [name, value] of Object.entries(counts)) {
        expect(LOG_COUNTS).toContain(name);
        expect(typeof value).toBe("number");
      }
    }
  });

  it("a marked quiz made while the app is closed is stored only sealed, and logged nowhere", async () => {
    await resetDay();
    const lines: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...parts: unknown[]) => {
        lines.push(parts.map((part) => (typeof part === "string" ? part : JSON.stringify(part))).join(" "));
      });
    }
    const keys = await inboxKeys();
    const { key, app, token } = await linked(keys.publicKey);
    app.close();
    await app.untilClosed();
    const quiz = { name: MARK, rounds: [{ name: `Round ${MARK}`, questions: [{ q: `What is ${MARK}?`, a: `${MARK} A`, picture: MARK, note: MARK }] }] };
    const kept = await callTool(token, "create_quiz", { quiz });
    expect(kept.isError ?? false).toBe(false);
    // The answer names counts, not the quiz.
    expect(JSON.stringify(kept)).not.toContain(MARK);
    // A refused one (its problem sentence may quote the draft back to the assistant), and the tools that need the app.
    expect((await callTool(token, "create_quiz", { quiz: { name: MARK, rounds: [{ name: MARK, questions: [{ a: MARK }] }] } })).isError).toBe(true);
    expect((await callTool(token, "list_quizzes")).isError).toBe(true);
    expect((await callTool(token, "update_quiz", { quizId: MARK, name: MARK })).isError).toBe(true);

    const stub = env.DEVICES.getByName(await hashSecret(key));
    const device = await dumpOf(stub);
    const desk = await dumpOf(env.DESK.getByName(DESK_NAME));
    // The dump is real: one sealed quiz is in it, far longer than the quiz's text — and it opens only with the device's key.
    const sealed = await runInDurableObject(stub, (_device, state) => [...state.storage.kv.list<string>({ prefix: "inbox:" })]);
    expect(sealed).toHaveLength(1);
    const [name, text] = sealed[0] ?? ["", ""];
    expect(device).toContain(text);
    expect(text.length).toBeGreaterThan(JSON.stringify({ quiz }).length);
    expect(JSON.parse(await keys.open(text, name.slice("inbox:".length)))).toEqual({ quiz });
    for (const dump of [device, desk]) {
      expect(dump).not.toContain(MARK);
      // Nor the mark as base64 or base64url text, at any of the three byte offsets: sealed is not "encoded".
      for (const pad of ["", "x", "xx"]) {
        const encoded = btoa(`${pad}${MARK}`).replace(/=+$/, "").slice(pad.length === 0 ? 0 : 4, -2);
        expect(dump).not.toContain(encoded);
        expect(dump).not.toContain(encoded.replaceAll("+", "-").replaceAll("/", "_"));
      }
    }
    // Handing it over and deleting it logs nothing of it either.
    const again = await App.open(key, appTools(), {}, keys.publicKey);
    const item = (await again.nextOf("inbox")).items[0];
    again.send({ t: "took", id: item?.id ?? "" });
    await expect.poll(() => runInDurableObject(stub, (_device, state) => [...state.storage.kv.list({ prefix: "inbox:" })].length)).toBe(0);
    again.close();
    expect(await dumpOf(stub)).not.toContain(text);
    expect(lines.join("\n")).not.toContain(MARK);
    expect(lines.some((line) => line.includes("inbox-kept"))).toBe(true);
    expect(lines.some((line) => line.includes("inbox-taken"))).toBe(true);
    for (const line of lines) {
      const { event, ...counts } = JSON.parse(line) as Record<string, unknown>;
      expect(LOG_EVENTS).toContain(event);
      for (const [count, value] of Object.entries(counts)) {
        expect(LOG_COUNTS).toContain(count);
        expect(typeof value).toBe("number");
      }
    }
  });
});
