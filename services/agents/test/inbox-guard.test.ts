// The inbox after its security review (docs/agents/SPEC.md §4d, DECISIONS 2026-12-23 "the inbox's review"): one
// device cannot use up everyone's day, a call that is not kept is not charged, an assistant's end is the end of the
// quizzes it left waiting, nothing is written for a sign-in or a key that ended while a call was on its way, and a
// sealed quiz never outlives its place in the list.
import { INBOX_KEEP_MS, INBOX_MAX, INBOX_PICTURES_MAX, LINKS_MAX, RESULT_TEXT_MAX } from "@simeonts/quizzard-quiz-agent-link";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { DESK_NAME } from "../src/desk.ts";
import type { CallAnswer, Device } from "../src/device.ts";
import { hashSecret } from "../src/secret.ts";
import { INBOX_DEVICE_FULL, LIMITS, tooManyPictures } from "../src/words.ts";
import { App, type InboxKeys, appTools, callTool, codeFor, inboxKeys, linked, mcp, resetDay, send, signIn } from "./support.ts";

const QUIZ = { name: "Capitals", language: "en", rounds: [{ name: "Europe", questions: [{ q: "Capital of France?", a: "Paris" }] }] };

beforeEach(resetDay);

/** A device whose app sent an inbox key, allowed an assistant and then closed. */
async function closedDevice(): Promise<{ readonly key: string; readonly token: string; readonly keys: InboxKeys }> {
  const keys = await inboxKeys();
  const { key, app, token } = await linked(keys.publicKey);
  app.close();
  await app.untilClosed();
  return { key, token, keys };
}

function stubOf(key: string): Promise<DurableObjectStub<Device>> {
  return hashSecret(key).then((hash) => env.DEVICES.getByName(hash));
}

/** What the device keeps of the inbox: the ids in its list, and the ids it keeps a sealed quiz for. */
async function inboxOf(key: string): Promise<{ readonly listed: readonly string[]; readonly sealed: readonly string[]; readonly names: readonly string[]; readonly alarm: number | null }> {
  return runInDurableObject(await stubOf(key), async (_device, state) => ({
    listed: (state.storage.kv.get<{ id: string }[]>("inbox") ?? []).map((one) => one.id).sort(),
    sealed: [...state.storage.kv.list({ prefix: "inbox:" })].map(([name]) => name.slice("inbox:".length)).sort(),
    names: [...state.storage.kv.list()].map(([name]) => name).sort(),
    alarm: await state.storage.getAlarm(),
  }));
}

/** How many kept quizzes the desk has counted today, for everyone. */
function charged(): Promise<number> {
  return runInDurableObject(env.DESK.getByName(DESK_NAME), (_desk, state) => state.storage.sql.exec<{ n: number }>("SELECT n FROM takers WHERE who = 'inbox'").toArray()[0]?.n ?? 0);
}

/** The app opens, takes every waiting quiz and closes again. */
async function takeAll(key: string, keys: InboxKeys, count: number): Promise<void> {
  const app = await App.open(key, appTools(), {}, keys.publicKey);
  for (let n = 0; n < count; n += 1) app.send({ t: "took", id: (await app.nextOf("inbox")).items[0]?.id ?? "" });
  await expect.poll(async () => (await inboxOf(key)).sealed).toEqual([]);
  app.close();
  await app.untilClosed();
}

/** Lets a device take calls again at once: the ten-second window is not what these tests are about. */
async function openWindow(key: string): Promise<void> {
  await runInDurableObject(await stubOf(key), (device) => { Reflect.set(device, "window", { start: 0, n: 0 }); });
}

describe("S1: one device's share of the day's kept quizzes", () => {
  it("calls that come together are kept one at a time, and only a kept quiz is charged", async () => {
    const { key, token } = await closedDevice();
    const results = await Promise.all(Array.from({ length: 24 }, () => callTool(token, "create_quiz", { quiz: QUIZ })));
    const kept = results.filter((result) => result.isError !== true);
    expect(kept).toHaveLength(INBOX_MAX);
    const { listed, sealed } = await inboxOf(key);
    expect(listed).toHaveLength(INBOX_MAX);
    expect(sealed).toEqual(listed);
    // Twenty-four calls, five quizzes: the day was charged five (it was charged for every call before the fix).
    expect(await charged()).toBe(INBOX_MAX);
  });

  it("a device has its own share (INBOX_PER_DEVICE 6 in tests): past it only that device is refused", async () => {
    const one = await closedDevice();
    const other = await closedDevice();
    for (let n = 0; n < INBOX_MAX; n += 1) expect((await callTool(one.token, "create_quiz", { quiz: QUIZ })).isError ?? false).toBe(false);
    await takeAll(one.key, one.keys, INBOX_MAX);
    await openWindow(one.key);
    expect((await callTool(one.token, "create_quiz", { quiz: QUIZ })).isError ?? false).toBe(false);
    // The seventh of one device in a day: refused in a sentence of its own, with room for it in the inbox.
    expect(await callTool(one.token, "create_quiz", { quiz: QUIZ })).toEqual({ content: [{ type: "text", text: INBOX_DEVICE_FULL }], isError: true });
    expect(await charged()).toBe(6);
    // Everyone else still has the day (INBOX_PER_DAY 7 in tests): the first device could use up all seven before.
    expect((await callTool(other.token, "create_quiz", { quiz: QUIZ })).isError ?? false).toBe(false);
    expect(await callTool(other.token, "create_quiz", { quiz: QUIZ })).toEqual({ content: [{ type: "text", text: LIMITS.day }], isError: true });
    expect(await charged()).toBe(7);
  });
});

describe("S3: an assistant's end is the end of the quizzes it left waiting", () => {
  it("the app drops the assistant: its waiting quizzes are deleted and never handed over", async () => {
    const { key, token, keys } = await closedDevice();
    await callTool(token, "create_quiz", { quiz: QUIZ });
    await callTool(token, "create_quiz", { quiz: QUIZ });
    const app = await App.open(key, appTools(), {}, keys.publicKey);
    const link = (await app.nextOf("links")).links[0]?.link ?? "";
    app.send({ t: "drop", link });
    expect((await app.nextOf("links")).links).toEqual([]);
    await expect.poll(async () => (await inboxOf(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    app.close();
    await app.untilClosed();
    const again = await App.open(key, appTools(), {}, keys.publicKey);
    again.send({ t: "bye" });
    await again.untilClosed();
    expect(again.got.some((frame) => frame?.t === "inbox")).toBe(false);
  });

  it("each waiting quiz is handed over with the assistant that made it; another assistant's stay when one is dropped", async () => {
    const { key, token, keys } = await closedDevice();
    await callTool(token, "create_quiz", { quiz: QUIZ });
    const app = await App.open(key, appTools(), {}, keys.publicKey);
    const first = (await app.nextOf("links")).links[0];
    const item = (await app.nextOf("inbox")).items[0];
    expect(item).toMatchObject({ link: first?.link, host: first?.host });
    // A second assistant is let in and makes a quiz too.
    const second = await signIn(await codeFor(key));
    const asked = await app.allow();
    app.close();
    await app.untilClosed();
    await callTool(second.access_token, "create_quiz", { quiz: { ...QUIZ, name: "Second" } });
    expect((await inboxOf(key)).sealed).toHaveLength(2);
    const again = await App.open(key, appTools(), {}, keys.publicKey);
    again.send({ t: "drop", link: asked.link });
    await expect.poll(async () => (await inboxOf(key)).sealed).toEqual([item?.id]);
    again.close();
  });

  it("a ninth sign-in pushes the oldest out: what that one left waiting goes with it", async () => {
    const { key, token } = await closedDevice();
    await callTool(token, "create_quiz", { quiz: QUIZ });
    expect((await inboxOf(key)).sealed).toHaveLength(1);
    const device = await hashSecret(key);
    // Eight more sign-ins made with this device's codes (asked of the device as the sign-in page does it: a device
    // takes five codes a minute, which is not what this test is about). The first seven fill the list beside the
    // one that made the quiz, each let in; the eighth is the ninth, and the oldest allowed one makes room for it.
    await runInDurableObject(await stubOf(key), async (instance) => {
      const signIns = Reflect.get(instance, "signIns") as { allow(link: string, now: number): unknown };
      for (let n = 0; n < LINKS_MAX - 1; n += 1) {
        const link = `more-sign-in-${String(n).padStart(4, "0")}`;
        await instance.asked(device, { link, host: "assistant.example", name: "More", verified: false }, Date.now() + n + 1);
        signIns.allow(link, Date.now() + n + 1);
      }
    });
    expect((await inboxOf(key)).sealed).toHaveLength(1);
    await runInDurableObject(await stubOf(key), (instance) => instance.asked(device, { link: "the-ninth-sign-in", host: "assistant.example", name: "Ninth", verified: false }, Date.now() + 60_000));
    expect((await inboxOf(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    expect((await mcp(token, "tools/list")).status).toBe(401);
  });

  it("a grant that ended (revoked here) takes its sign-in off the list at the alarm, with the app closed — and its waiting quizzes", async () => {
    const { key, token } = await closedDevice();
    await callTool(token, "create_quiz", { quiz: QUIZ });
    const device = await hashSecret(key);
    await runInDurableObject(env.DESK.getByName(DESK_NAME), (_desk, state) => {
      state.storage.sql.exec("DELETE FROM kv WHERE key >= ? AND key < ?", `grant:${device}:`, `grant:${device}:\u{10FFFF}`);
    });
    await runDurableObjectAlarm(await stubOf(key));
    const kept = await inboxOf(key);
    expect(kept.names).not.toContain("links");
    expect(kept.names.filter((name) => name.startsWith("inbox"))).toEqual([]);
  });
});

/**
 * Runs a `create_quiz` of a closed device inside its object, with a step that happens while the call waits for the
 * desk — the one place another event can come in between the check and the write.
 */
async function during(step: (device: Device, state: DurableObjectState) => Promise<void> | void): Promise<{ readonly answer: CallAnswer; readonly names: readonly string[]; readonly alarm: number | null; readonly returned: number }> {
  const { key } = await closedDevice();
  return runInDurableObject(await stubOf(key), async (device: Device, state) => {
    const link = Object.keys(state.storage.kv.get<Record<string, unknown>>("links") ?? {})[0] ?? "";
    const inbox: object = Reflect.get(device, "inbox") as object;
    const real: unknown = Reflect.get(inbox, "env");
    let returned = 0;
    const desk = { takeInbox: async (): Promise<"ok"> => { await step(device, state); return "ok"; }, returnInbox: (): void => { returned += 1; } };
    Reflect.set(inbox, "env", { ...(real as object), DESK: { getByName: () => desk } });
    const answer = await device.call(link, "create_quiz", JSON.stringify({ quiz: QUIZ }), Date.now());
    Reflect.set(inbox, "env", real);
    return { answer, names: [...state.storage.kv.list()].map(([name]) => name).sort(), alarm: await state.storage.getAlarm(), returned };
  });
}

describe("S5: nothing is written for a sign-in or a key that ended while the call was on its way", () => {
  it("Disconnect while the call waits for the desk: the answer is unknown, the record stays empty, the count goes back", async () => {
    const after = await during((device) => device.forget());
    expect(after.answer).toEqual({ kind: "unknown" });
    expect(after.names).toEqual([]);
    expect(after.alarm).toBeNull();
    expect(after.returned).toBe(1);
  });

  it("the assistant is dropped while its call waits: unknown, and nothing waits", async () => {
    const after = await during((device, state) => {
      const signIns = Reflect.get(device, "signIns") as { remove(link: string): unknown };
      signIns.remove(Object.keys(state.storage.kv.get<Record<string, unknown>>("links") ?? {})[0] ?? "");
    });
    expect(after.answer).toEqual({ kind: "unknown" });
    expect(after.names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    expect(after.returned).toBe(1);
  });

  it("the app came with another inbox key meanwhile: what was sealed to the old one is not written (the sign-in itself lives on)", async () => {
    const other = await inboxKeys();
    const after = await during((_device, state) => {
      const opened = state.storage.kv.get<Record<string, unknown>>("opened") ?? {};
      state.storage.kv.put("opened", { ...opened, inboxKey: other.publicKey });
    });
    // Not "unknown": that answer ends the token's grant, and this sign-in did nothing wrong.
    expect(after.answer).toEqual({ kind: "absent" });
    expect(after.returned).toBe(1);
    expect(after.names.filter((name) => name.startsWith("inbox"))).toEqual([]);
  });
});

describe("S6: a sealed quiz never outlives its place in the list", () => {
  it("a new quiz that comes after another's seven days and before the alarm: the old one is deleted first", async () => {
    const { key, token } = await closedDevice();
    await callTool(token, "create_quiz", { quiz: QUIZ });
    await runInDurableObject(await stubOf(key), (_device, state) => {
      const list = state.storage.kv.get<{ since: number }[]>("inbox") ?? [];
      state.storage.kv.put("inbox", list.map((one) => ({ ...one, since: Date.now() - INBOX_KEEP_MS - 5 })));
    });
    await callTool(token, "create_quiz", { quiz: QUIZ });
    const { listed, sealed } = await inboxOf(key);
    expect(listed).toHaveLength(1);
    expect(sealed).toEqual(listed);
  });
});

describe("S4 and S9: what a closed app's answer may ask of the app and say back", () => {
  it("refuses a quiz that names more pictures than a closed app fetches, with what to do", async () => {
    const { key, token } = await closedDevice();
    const questions = Array.from({ length: INBOX_PICTURES_MAX + 1 }, (_, n) => ({ q: `Which flag is number ${String(n)}?`, a: "A flag", picture: { article: `Article number ${String(n)}` } }));
    const rounds = [{ name: "One", questions: questions.slice(0, 30) }, { name: "Two", questions: questions.slice(30) }];
    const result = await callTool(token, "create_quiz", { quiz: { name: "Flags", language: "en", rounds } });
    expect(result).toEqual({ content: [{ type: "text", text: tooManyPictures(INBOX_PICTURES_MAX + 1) }], isError: true });
    expect(result.content[0]?.text).toContain(`at most ${String(INBOX_PICTURES_MAX)}`);
    expect((await inboxOf(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    rounds[1]?.questions.pop();
    expect((await callTool(token, "create_quiz", { quiz: { name: "Flags", language: "en", rounds } })).isError ?? false).toBe(false);
  });

  it("an answer never quotes more of the input than an open app's answer may hold", async () => {
    const { token } = await closedDevice();
    const saved = await callTool(token, "create_quiz", { quiz: { ...QUIZ, language: "b".repeat(190_000) } });
    expect(saved.isError ?? false).toBe(false);
    expect(saved.content[0]?.text.length).toBeLessThanOrEqual(RESULT_TEXT_MAX);
    expect(saved.content[0]?.text).not.toContain("b".repeat(200));
    const refused = await callTool(token, "create_quiz", { quiz: { name: "n", rounds: [{ name: "r", type: "x".repeat(150_000), questions: [{ q: "a" }] }] } });
    expect(refused.isError).toBe(true);
    expect(refused.content[0]?.text.length).toBeLessThanOrEqual(RESULT_TEXT_MAX);
    expect(refused.content[0]?.text).not.toContain("x".repeat(200));
  });
});

describe("S10: calls to a closed app count against the device's day", () => {
  it("past the device's calls of the day (CALLS_PER_LINK 60 in tests) a closed app's calls are refused too", async () => {
    const { key, token } = await closedDevice();
    for (let n = 0; n < 60; n += 1) {
      if (n % 25 === 0) await openWindow(key);
      expect((await callTool(token, "list_quizzes")).content[0]?.text).toContain("not open");
    }
    await openWindow(key);
    expect(await callTool(token, "list_quizzes")).toEqual({ content: [{ type: "text", text: LIMITS.device }], isError: true });
    expect(await callTool(token, "create_quiz", { quiz: QUIZ })).toEqual({ content: [{ type: "text", text: LIMITS.device }], isError: true });
    expect((await send("POST", "/link/forget", {}, { body: JSON.stringify({ v: 1, key }), headers: { "Content-Type": "application/json" } })).status).toBeLessThan(300);
  });
});
