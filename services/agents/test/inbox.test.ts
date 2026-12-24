// The inbox (docs/agents/SPEC.md §4d): with the app closed an assistant can still make a NEW quiz. The relay checks it
// with the app's own code, seals it to the device's public key and keeps only that — at most five, each for seven days
// — until the app connects, takes it and answers `took`. Everything else still needs the app.
import { INBOX_CLIPS_MAX, INBOX_KEEP_MS, INBOX_MAX, INBOX_SEALED_MAX } from "@simeonts/quizzard-quiz-agent-link";
import { INPUT_MAX, type Tool, guideWithoutClips, runTool } from "@simeonts/quizzard-quiz-agent-tools";
import { fakeWorkspace } from "@simeonts/quizzard-quiz-agent-tools/fake";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { DESK_NAME } from "../src/desk.ts";
import { hashSecret } from "../src/secret.ts";
import { CLIPS_NEED_NEWER, INBOX_FULL, LIMITS, NEEDS_OPEN, NOT_OPEN, STATUS_TOOL, closed, closedList, tooManyClips } from "../src/words.ts";
import { App, type Assistant, type InboxKeys, type Tokens, appTools, callTool, codeFor, inboxKeys, linked, newKey, postToken, resetDay, send, setDay, signIn, useClock } from "./support.ts";

const QUIZ = { name: "Capitals", language: "en", rounds: [{ name: "Europe", questions: [{ q: "Capital of France?", a: "Paris" }, { q: "Which tower is this?", a: "Eiffel Tower", picture: "Eiffel Tower" }] }] };
const SAVED_START = "Saved. It is waiting and will be added the next time Quizmage is opened on that device — nothing shows there yet.";

beforeEach(resetDay);

/** A device whose app sent an inbox key, allowed an assistant and then closed. */
async function closedDevice(tools = appTools()): Promise<{ readonly key: string; readonly token: string; readonly keys: InboxKeys; readonly tokens: Tokens & { readonly assistant: Assistant } }> {
  const keys = await inboxKeys();
  const { key, app, token, tokens } = await linked(keys.publicKey, tools);
  app.close();
  await app.untilClosed();
  return { key, token, keys, tokens };
}

/** A new access token for a sign-in, as an assistant gets one after its hour is over. */
async function refreshed(tokens: Tokens & { readonly assistant: Assistant }): Promise<Tokens & { readonly assistant: Assistant }> {
  const response = await postToken({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: tokens.assistant.clientId });
  if (response.status !== 200) throw new Error(`not refreshed: ${String(response.status)}`);
  return { ...(await response.json<Tokens>()), assistant: tokens.assistant };
}

function stubOf(key: string): Promise<DurableObjectStub> {
  return hashSecret(key).then((hash) => env.DEVICES.getByName(hash));
}

/** What the device keeps: the names of its values, and the alarm. */
async function keptBy(key: string): Promise<{ readonly names: readonly string[]; readonly alarm: number | null }> {
  return runInDurableObject(await stubOf(key), async (_device, state) => ({ names: [...state.storage.kv.list()].map(([name]) => name).sort(), alarm: await state.storage.getAlarm() }));
}

describe("create_quiz with the app closed", () => {
  it("keeps the quiz sealed, says so, and hands it over at the next hello; `took` deletes it", async () => {
    const { key, token, keys } = await closedDevice();
    const result = await callTool(token, "create_quiz", { quiz: QUIZ });
    expect(result.isError ?? false).toBe(false);
    expect(result.content[0]?.text.startsWith(SAVED_START)).toBe(true);
    expect(result.content[0]?.text).toContain("1 rounds and 2 questions");
    // No id is promised: the app makes the quiz, with its own ids, when it opens.
    expect(result.structuredContent).toBeUndefined();
    const kept = await keptBy(key);
    // The list and the one sealed quiz; the key itself is kept with the day's links ("opened"), at no row of its own.
    expect(kept.names.filter((name) => name.startsWith("inbox"))).toHaveLength(2);

    const app = await App.open(key, appTools(), {}, keys.publicKey);
    const frame = await app.nextOf("inbox");
    expect(frame.items).toHaveLength(1);
    const item = frame.items[0];
    if (item === undefined) throw new Error("no item");
    expect(item.sealed.length).toBeLessThanOrEqual(INBOX_SEALED_MAX);
    // Only the device's private key opens it, and only under its own id.
    expect(JSON.parse(await keys.open(item.sealed, item.id))).toEqual({ quiz: QUIZ });
    await expect(keys.open(item.sealed, "another-id")).rejects.toThrow();
    await expect((await inboxKeys()).open(item.sealed, item.id)).rejects.toThrow();

    // Until the app says it stored the quiz, it is still there: an app that closed meanwhile gets it again.
    app.close();
    await app.untilClosed();
    const again = await App.open(key, appTools(), {}, keys.publicKey);
    expect((await again.nextOf("inbox")).items[0]?.id).toBe(item.id);
    again.send({ t: "took", id: item.id });
    await expect.poll(async () => (await keptBy(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    // A second `took`, and one for an id that never was, change nothing and are no bad frames.
    again.send({ t: "took", id: item.id });
    again.send({ t: "dropped", id: "never" });
    expect((await callTool(token, STATUS_TOOL)).content[0]?.text).toContain("Quizmage is open");
    again.close();
  });

  it("refuses a draft with a problem in the app's own sentences, and keeps nothing", async () => {
    const { key, token } = await closedDevice();
    const bad = { quiz: { name: "Capitals", rounds: [{ name: "Europe", questions: [{ a: "Paris" }] }] } };
    const result = await callTool(token, "create_quiz", bad);
    const fromApp = await runTool("create_quiz", bad, fakeWorkspace());
    expect(fromApp.ok).toBe(false);
    expect(result).toEqual({ content: [{ type: "text", text: fromApp.text }], isError: true });
    for (const input of [{}, { quiz: QUIZ, more: 1 }, { quiz: { name: "x".repeat(INPUT_MAX) } }]) {
      const refused = await callTool(token, "create_quiz", input);
      expect(refused.content[0]?.text).toBe((await runTool("create_quiz", input, fakeWorkspace())).text);
      expect(refused.isError).toBe(true);
    }
    expect((await keptBy(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
  });

  it("a sign-in that still waits for the person's yes keeps nothing", async () => {
    const keys = await inboxKeys();
    const key = newKey();
    const app = await App.open(key, appTools(), {}, keys.publicKey);
    const tokens = await signIn(await codeFor(key));
    await app.nextOf("asking");
    app.close();
    await app.untilClosed();
    const result = await callTool(tokens.access_token, "create_quiz", { quiz: QUIZ });
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toContain("waiting for the person to allow it");
    expect((await keptBy(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
  });

  it("five wait at most: the sixth is refused with a sentence, and one taken makes room", async () => {
    const { key, token, keys } = await closedDevice();
    for (let n = 0; n < INBOX_MAX; n += 1) expect((await callTool(token, "create_quiz", { quiz: { ...QUIZ, name: `Quiz ${String(n)}` } })).isError ?? false).toBe(false);
    const sixth = await callTool(token, "create_quiz", { quiz: QUIZ });
    expect(sixth).toEqual({ content: [{ type: "text", text: INBOX_FULL }], isError: true });
    expect((await keptBy(key)).names.filter((name) => name.startsWith("inbox:"))).toHaveLength(INBOX_MAX);
    const app = await App.open(key, appTools(), {}, keys.publicKey);
    // One frame per quiz, the oldest first.
    const items = [];
    for (let n = 0; n < INBOX_MAX; n += 1) items.push(...(await app.nextOf("inbox")).items);
    expect(await Promise.all(items.map(async (item) => (JSON.parse(await keys.open(item.sealed, item.id)) as { quiz: { name: string } }).quiz.name))).toEqual(["Quiz 0", "Quiz 1", "Quiz 2", "Quiz 3", "Quiz 4"]);
    // Five answers for five frames are owed: none of them is a flood.
    for (const item of items) app.send({ t: "took", id: item.id });
    await expect.poll(async () => (await keptBy(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    expect(app.closed).toBeNull();
    app.close();
  });

  it("a quiz waits seven days, then the device's alarm deletes it", async () => {
    const clock = useClock();
    const { key, token, keys, tokens } = await closedDevice();
    const madeAt = clock.now;
    await callTool(token, "create_quiz", { quiz: QUIZ });
    clock.now += 86_400_000;
    const nextDay = await refreshed(tokens);
    await callTool(nextDay.access_token, "create_quiz", { quiz: { ...QUIZ, name: "Second" } });
    // The alarm that would have ended a socket without a hello rings first; the next one is the first quiz's end.
    clock.now += 11_000;
    await runDurableObjectAlarm(await stubOf(key));
    expect((await keptBy(key)).alarm).toBe(madeAt + INBOX_KEEP_MS);
    clock.now = madeAt + INBOX_KEEP_MS - 60_000;
    await runDurableObjectAlarm(await stubOf(key));
    expect((await keptBy(key)).names.filter((name) => name.startsWith("inbox:"))).toHaveLength(2);
    clock.now = madeAt + INBOX_KEEP_MS;
    await runDurableObjectAlarm(await stubOf(key));
    const after = await keptBy(key);
    expect(after.names.filter((name) => name.startsWith("inbox:"))).toHaveLength(1);
    // The alarm waits for the second quiz's end.
    expect(after.alarm).toBe(madeAt + 86_400_000 + INBOX_KEEP_MS);
    expect((await callTool((await refreshed(nextDay)).access_token, STATUS_TOOL)).content[0]?.text).toContain("1 new quiz is waiting");
    clock.now = madeAt + 86_400_000 + INBOX_KEEP_MS;
    await runDurableObjectAlarm(await stubOf(key));
    expect((await keptBy(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    // An app that opens now gets nothing.
    const app = await App.open(key, appTools(), {}, keys.publicKey);
    app.send({ t: "bye" });
    await app.untilClosed();
    expect(app.got.some((frame) => frame?.t === "inbox")).toBe(false);
  });

  it("an item past its seven days is not handed over even before the alarm rang", async () => {
    const clock = useClock();
    const { key, token, keys, tokens } = await closedDevice();
    await callTool(token, "create_quiz", { quiz: QUIZ });
    clock.now += INBOX_KEEP_MS + 1;
    expect((await callTool((await refreshed(tokens)).access_token, STATUS_TOOL)).content[0]?.text).not.toContain("waiting to be added");
    const app = await App.open(key, appTools(), {}, keys.publicKey);
    app.send({ t: "bye" });
    await app.untilClosed();
    expect(app.got.some((frame) => frame?.t === "inbox")).toBe(false);
  });

  it("Disconnect deletes what waits", async () => {
    const { key, token } = await closedDevice();
    await callTool(token, "create_quiz", { quiz: QUIZ });
    expect((await keptBy(key)).names.filter((name) => name.startsWith("inbox:"))).toHaveLength(1);
    const response = await send("POST", "/link/forget", {}, { body: JSON.stringify({ v: 1, key }), headers: { "Content-Type": "application/json" } });
    expect(response.status).toBeLessThan(300);
    expect(await keptBy(key)).toEqual({ names: [], alarm: null });
  });

  it("the app says it cannot read an item: deleted too", async () => {
    const { key, token, keys } = await closedDevice();
    await callTool(token, "create_quiz", { quiz: QUIZ });
    const app = await App.open(key, appTools(), {}, keys.publicKey);
    const item = (await app.nextOf("inbox")).items[0];
    app.send({ t: "dropped", id: item?.id ?? "" });
    await expect.poll(async () => (await keptBy(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    app.close();
  });

  it("an app that comes with another inbox key: what was sealed to the old one is deleted, not handed over", async () => {
    const { key, token } = await closedDevice();
    await callTool(token, "create_quiz", { quiz: QUIZ });
    const other = await inboxKeys();
    const app = await App.open(key, appTools(), {}, other.publicKey);
    app.send({ t: "bye" });
    await app.untilClosed();
    expect(app.got.some((frame) => frame?.t === "inbox")).toBe(false);
    expect((await keptBy(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    // The next quiz is sealed to the new key.
    await callTool(token, "create_quiz", { quiz: QUIZ });
    const again = await App.open(key, appTools(), {}, other.publicKey);
    const item = (await again.nextOf("inbox")).items[0];
    expect(JSON.parse(await other.open(item?.sealed ?? "", item?.id ?? ""))).toEqual({ quiz: QUIZ });
    again.close();
  });

  it("an app that sends a key that is no point of the curve gets no inbox", async () => {
    const key = newKey();
    // An uncompressed point's shape (0x04, then 64 bytes) that is not on P-256.
    const offCurve = `B${"A".repeat(86)}`;
    const app = await App.open(key, appTools(), {}, offCurve);
    const tokens = await signIn(await codeFor(key));
    await app.allow();
    app.close();
    await app.untilClosed();
    expect((await callTool(tokens.access_token, "create_quiz", { quiz: QUIZ })).content[0]?.text).toBe(NOT_OPEN);
    expect(await runInDurableObject(await stubOf(key), (_device, state) => state.storage.kv.get<{ inboxKey?: string }>("opened")?.inboxKey)).toBeUndefined();
  });

  it("a device whose app never sent an inbox key is not open, as before, and keeps nothing", async () => {
    const { key, app, token } = await linked();
    app.close();
    await app.untilClosed();
    for (const name of ["create_quiz", "list_quizzes", "get_quiz"]) expect(await callTool(token, name, { quiz: QUIZ })).toEqual({ content: [{ type: "text", text: NOT_OPEN }], isError: true });
    expect((await callTool(token, STATUS_TOOL)).content[0]?.text).toBe(NOT_OPEN);
    expect((await keptBy(key)).names.some((name) => name.startsWith("inbox"))).toBe(false);
  });

  it("the day's quizzes (INBOX_PER_DAY 7 in tests) and the day's rows: past them nothing is kept", async () => {
    const one = await closedDevice();
    const two = await closedDevice();
    for (let n = 0; n < 5; n += 1) await callTool(one.token, "create_quiz", { quiz: QUIZ });
    for (let n = 0; n < 2; n += 1) expect((await callTool(two.token, "create_quiz", { quiz: QUIZ })).isError ?? false).toBe(false);
    expect(await callTool(two.token, "create_quiz", { quiz: QUIZ })).toEqual({ content: [{ type: "text", text: LIMITS.day }], isError: true });
    expect((await keptBy(two.key)).names.filter((name) => name.startsWith("inbox:"))).toHaveLength(2);
    // The next day takes quizzes again; with the day's rows used up it does not.
    await resetDay();
    expect((await callTool(two.token, "create_quiz", { quiz: QUIZ })).isError ?? false).toBe(false);
    await setDay({ rows: 400 });
    expect(await callTool(two.token, "create_quiz", { quiz: QUIZ })).toEqual({ content: [{ type: "text", text: LIMITS.day }], isError: true });
    expect((await keptBy(two.key)).names.filter((name) => name.startsWith("inbox:"))).toHaveLength(3);
  });

  it("the desk counts the rows a kept quiz writes", async () => {
    const { token } = await closedDevice();
    const desk = env.DESK.getByName(DESK_NAME);
    const before = (await desk.counts(Date.now())).rows;
    await callTool(token, "create_quiz", { quiz: QUIZ });
    // The sealed quiz, the list and the alarm in the device; the day's count of kept quizzes, this device's own count
    // of them (changed on purpose 2026-12-23, the inbox's review: 5 before a device had its share) and the day's row here.
    expect((await desk.counts(Date.now())).rows - before).toBe(6);
  });
});

/** A quiz of one round whose questions have these fields too. */
const withClips = (fields: readonly object[]): Record<string, unknown> => ({ quiz: { name: "Sounds", language: "en", rounds: [{ name: "One", questions: fields.map((more, index) => ({ q: `Whose sound is number ${String(index)}?`, a: "A lion", ...more })) }] } });
/** The tools of an app from before audio and video (0.79.1). */
const oldTools = (): ReturnType<typeof appTools> => appTools().filter((tool) => tool.name !== "set_media" && tool.name !== "find_free_media");

describe("audio and video in a quiz made with the app closed (agents media PLAN MD-10)", () => {
  const LION = { audio: { want: "A lion's roar", free: "File:Lion.ogg" } };

  it("is kept sealed with them, and the answer says whose turn it is for each", async () => {
    const { key, token, keys } = await closedDevice();
    const input = withClips([LION, { audio: { want: "The first 20 s of your song", from: 0, to: 20 } }, { video: "The final goal" }]);
    const result = await callTool(token, "create_quiz", input);
    expect(result.isError ?? false).toBe(false);
    expect(result.content[0]?.text).toContain("Free sounds it names: 1; they are fetched from Wikimedia Commons once it is added");
    expect(result.content[0]?.text).toContain("Files the person has to add themselves: 2 — tell them to open the quiz then and press “Add files”.");
    // What is stored are sealed bytes: no word of a wanted file is readable here.
    const stored = await runInDurableObject(await stubOf(key), (_device, state) => JSON.stringify([...state.storage.kv.list()].filter(([name]) => name.startsWith("inbox"))));
    for (const word of ["Lion", "roar", "goal", "audio"]) expect(stored).not.toContain(word);
    const app = await App.open(key, appTools(), {}, keys.publicKey);
    const item = (await app.nextOf("inbox")).items[0];
    expect(JSON.parse(await keys.open(item?.sealed ?? "", item?.id ?? ""))).toEqual(input);
    app.close();
  });

  it("20 free sounds are taken, 21 are refused with the sentence, and files of the person's own do not count", async () => {
    const { key, token } = await closedDevice();
    const own = Array.from({ length: 5 }, () => ({ audio: "A song of yours" }));
    const many = await callTool(token, "create_quiz", withClips([...Array.from({ length: INBOX_CLIPS_MAX + 1 }, () => LION), ...own]));
    expect(many).toEqual({ content: [{ type: "text", text: tooManyClips(INBOX_CLIPS_MAX + 1) }], isError: true });
    expect(many.content[0]?.text).toContain("names 21 free sounds, and a quiz made while Quizmage is closed can name at most 20");
    expect((await keptBy(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    expect((await callTool(token, "create_quiz", withClips([...Array.from({ length: INBOX_CLIPS_MAX }, () => LION), ...own]))).isError ?? false).toBe(false);
  });

  it("a wrong one is refused in the app's own sentences: the app never sees it", async () => {
    const { key, token } = await closedDevice();
    const bad = withClips([{ audio: { want: "A lion", free: "https://youtube.com/x" } }]);
    const refused = await callTool(token, "create_quiz", bad);
    expect(refused).toEqual({ content: [{ type: "text", text: (await runTool("create_quiz", bad, fakeWorkspace())).text }], isError: true });
    expect((await keptBy(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
  });

  it("an app whose last hello offered no set_media: the guide does not teach them, and a quiz with them is refused instead of losing them", async () => {
    const { key, token } = await closedDevice(oldTools());
    expect((await callTool(token, "get_guide")).content[0]?.text).toBe(guideWithoutClips({}).text);
    expect((await callTool(token, STATUS_TOOL)).content[0]?.text).toBe(closed(0, false));
    // Right or wrong in itself: the sentence is about the app, never about how to write a clip it cannot take.
    for (const fields of [LION, { video: "The final goal" }, { audio: { free: "https://youtube.com/x" } }]) {
      expect(await callTool(token, "create_quiz", withClips([fields]))).toEqual({ content: [{ type: "text", text: CLIPS_NEED_NEWER }], isError: true });
    }
    expect((await keptBy(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    expect((await callTool(token, "create_quiz", { quiz: QUIZ })).isError ?? false).toBe(false);
  });

  it("the app updated: its next hello offers set_media, and from then on they are taught and taken", async () => {
    const { key, token, keys } = await closedDevice(oldTools());
    const app = await App.open(key, appTools(), {}, keys.publicKey);
    app.close();
    await app.untilClosed();
    expect((await callTool(token, "get_guide")).content[0]?.text).toContain("## Audio and video");
    expect((await callTool(token, STATUS_TOOL)).content[0]?.text).toContain("and so do `audio` and `video`, with at most 20 free sounds");
    expect((await callTool(token, "create_quiz", withClips([LION]))).isError ?? false).toBe(false);
  });
});

describe("the other tools with the app closed", () => {
  it("get_guide is the app's own guide, for a device with or without an inbox", async () => {
    const guide = await runTool("get_guide", {}, fakeWorkspace());
    const withInbox = await closedDevice();
    expect(await callTool(withInbox.token, "get_guide")).toEqual({ content: [{ type: "text", text: guide.text }], isError: false });
    const without = await linked();
    without.app.close();
    await without.app.untilClosed();
    expect((await callTool(without.token, "get_guide")).content[0]?.text).toBe(guide.text);
    expect((await callTool(withInbox.token, "get_guide", { more: 1 })).isError).toBe(true);
  });

  it("list_quizzes says it is not open and how many wait — a count, never a name", async () => {
    const { token } = await closedDevice();
    expect(await callTool(token, "list_quizzes")).toEqual({ content: [{ type: "text", text: closedList(0) }], isError: true });
    await callTool(token, "create_quiz", { quiz: QUIZ });
    await callTool(token, "create_quiz", { quiz: QUIZ });
    const listed = await callTool(token, "list_quizzes");
    expect(listed.content[0]?.text).toBe(closedList(2));
    expect(listed.content[0]?.text).toContain("2 new quizzes are waiting");
    expect(JSON.stringify(listed)).not.toContain("Capitals");
  });

  it("every other tool of the catalogue answers the one sentence, and so does a name the app never listed", async () => {
    const { token } = await closedDevice();
    const others = appTools().map((tool: Pick<Tool, "name">) => tool.name).filter((name) => !["get_guide", "create_quiz", "list_quizzes"].includes(name));
    expect(others).toEqual(["get_quiz", "get_round", "check_quiz", "find_free_media", "add_round", "add_questions", "update_question", "set_media", "update_round", "update_quiz", "move_item", "remove_item", "open_in_app"]);
    for (const name of [...others, "made_up"]) expect(await callTool(token, name, { quizId: "q1" })).toEqual({ content: [{ type: "text", text: NEEDS_OPEN }], isError: true });
  });

  it("quizmage_status says which of the two states it is, and what works in each", async () => {
    const keys = await inboxKeys();
    const { key, app, token } = await linked(keys.publicKey);
    const open = (await callTool(token, STATUS_TOOL)).content[0]?.text ?? "";
    expect(open).toContain("Quizmage is open on the connected device");
    expect(open).toContain("every one works now");
    app.close();
    await app.untilClosed();
    expect(await callTool(token, STATUS_TOOL)).toEqual({ content: [{ type: "text", text: closed(0, true) }], isError: false });
    expect(closed(0)).toContain("Two tools work now: get_guide, and create_quiz");
    await callTool(token, "create_quiz", { quiz: QUIZ });
    expect((await callTool(token, STATUS_TOOL)).content[0]?.text).toBe(closed(1, true));
    const again = await App.open(key, appTools(), {}, keys.publicKey);
    expect((await callTool(token, STATUS_TOOL)).content[0]?.text).toContain("Quizmage is open");
    again.close();
  });

  it("with the app open nothing changes: create_quiz is the app's to answer, and nothing is kept here", async () => {
    const keys = await inboxKeys();
    const { key, app, token } = await linked(keys.publicKey);
    app.answer = (call) => ({ ok: true, text: `the app made ${call.name}`, data: { quizId: "q1" } });
    const result = await callTool(token, "create_quiz", { quiz: QUIZ });
    expect(result.content[0]?.text).toBe("the app made create_quiz");
    expect((await keptBy(key)).names.filter((name) => name.startsWith("inbox"))).toEqual([]);
    app.close();
  });
});
