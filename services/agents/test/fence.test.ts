// Fence 5 (docs/agents/PLAN.md §0a): nothing of a quiz is stored or logged by the relay. A marked text goes through a
// call — in its input and in the app's answer, as sentence and as data — and through a call that times out; then
// everything both Durable Objects keep and every line the Worker wrote is searched for the mark.
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { DESK_NAME } from "../src/desk.ts";
import { LOG_COUNTS, LOG_EVENTS } from "../src/log.ts";
import { hashSecret } from "../src/secret.ts";
import { callTool, linked, resetDay } from "./support.ts";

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
});
