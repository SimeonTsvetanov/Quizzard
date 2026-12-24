// @vitest-environment jsdom
// The inbox on the app's side (agent/inbox.ts, storage/agent-inbox.ts, agent/inbox-notice.ts; agents SPEC §4d),
// against a fake relay and fake-indexeddb: the device's key pair and its public half in the `hello`, a waiting quiz
// opened, read again and added with `took`, what cannot be opened or read `dropped`, nothing added over a game, a
// quiz handed over twice added once, the library's line with "Open" and "Remove", and the pair's end at "Stop".
import { INBOX_CLIPS_MAX, type InboxItem, SEAL_INFO, SEAL_NONCE_BYTES, base64url, fromBase64url, isInboxKey, sealSalt, writeSealed } from "@simeonts/quizzard-quiz-agent-link";
import { addQuestion } from "@simeonts/quizzard-quiz-core";
import { setWanted, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { GAME_CHECK_MS, PICTURES_AT_A_TIME, capClips, openSealed, quizIdOf } from "../src/agent/inbox.ts";
import { mountNotice } from "../src/agent/inbox-notice.ts";
import { AGENT_WORDS } from "../src/i18n/agent.ts";
import type { PictureOutcome, fetchPictures } from "../src/screens/ai/pictures.ts";
import { INBOX_DB_NAME, type InboxStore, inboxStore } from "../src/storage/agent-inbox.ts";
import { fakeApp, pubNight } from "./agent-app.ts";
import { type Made, connected, row, settle, stubDialogs } from "./agent-remote-door.ts";

const DRAFT = { quiz: { name: "Capitals", language: "en", rounds: [{ name: "Europe", questions: [{ q: "The capital of France?", a: "Paris" }, { q: "The capital of Italy?", a: "Rome" }] }] } };
const en = AGENT_WORDS.en;
const encoder = new TextEncoder();

stubDialogs();

/** Seals a text to a device's public key as the relay does (services/agents/src/seal.ts). */
async function seal(text: string, recipient: string, id: string): Promise<string> {
  const theirPoint = fromBase64url(recipient) ?? new Uint8Array();
  const theirs = await crypto.subtle.importKey("raw", new Uint8Array(theirPoint), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const once = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const point = new Uint8Array(await crypto.subtle.exportKey("raw", once.publicKey));
  const agreed = await crypto.subtle.deriveBits({ name: "ECDH", public: theirs }, once.privateKey, 256);
  const material = await crypto.subtle.importKey("raw", agreed, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(sealSalt(point, theirPoint)), info: encoder.encode(SEAL_INFO) }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const nonce = crypto.getRandomValues(new Uint8Array(SEAL_NONCE_BYTES));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: encoder.encode(id) }, key, encoder.encode(text)));
  return writeSealed({ point, nonce, body }, base64url) ?? "";
}

const idOf = (number: number): string => `inbox${String(number).padStart(17, "0")}`;

/** What `withInbox` can be given: the device's storage of an earlier visit, a creator, and how pictures are fetched. */
type Given = Parameters<typeof connected>[0] & { readonly factory?: IDBFactory };

/** A door that is on, over a device that can keep an inbox pair, with the library's lines mounted. */
async function withInbox(given: Given = {}): Promise<Made & { readonly inbox: InboxStore; readonly factory: IDBFactory; readonly publicKey: string; readonly opened: unknown[]; item(input: unknown, number?: number, from?: Pick<InboxItem, "link" | "host">): Promise<InboxItem> }> {
  const factory = given.factory ?? new IDBFactory();
  const inbox = inboxStore(factory);
  const made = await connected({ ...given, inbox });
  const opened: unknown[] = [];
  Object.assign(made.fake.app, { open: (route: unknown) => { opened.push(route); } });
  mountNotice(made.state, inbox);
  const publicKey = made.relay.last().framesOf("hello")[0]?.inboxKey ?? "";
  return { ...made, inbox, factory, publicKey, opened, item: async (input, number = 1, from = {}) => ({ id: idOf(number), sealed: await seal(JSON.stringify(input), publicKey, idOf(number)), since: made.relay.now, ...from }) };
}

/** The names of the quizzes in the library. */
async function names(made: Made): Promise<string[]> {
  return (await made.fake.store.list()).map((line) => line.name);
}

describe("the device's inbox key", () => {
  it("is made once, kept as a key nobody can read out, and its public half goes in the hello", async () => {
    const made = await withInbox();
    expect(isInboxKey(made.publicKey)).toBe(true);
    const pair = await made.inbox.pair();
    if (!pair) throw new Error("no pair");
    expect(pair.publicKey).toBe(made.publicKey);
    expect(pair.privateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("pkcs8", pair.privateKey)).rejects.toThrow();
    expect(row(made.state).body.querySelector("[data-agent-remote-closed]")?.textContent).toBe(en.remoteClosed);
  });

  it("is left out where the browser cannot keep one: the door works as before, and the row promises nothing", async () => {
    const made = await connected();
    expect(made.relay.last().framesOf("hello")[0]).not.toHaveProperty("inboxKey");
    expect(row(made.state).body.querySelector("[data-agent-remote-closed]")).toBeNull();
    const none = inboxStore(undefined);
    expect(await none.pair()).toBeNull();
    expect(await none.wasTaken(idOf(1))).toBe(false);
  });

  it("ends with the device's key: after Stop the next connection has another pair", async () => {
    const made = await withInbox();
    made.door.stop();
    expect((await made.inbox.pair())?.publicKey).not.toBe(made.publicKey);
  });

  it("opens only what was sealed to it, under the id it was sealed for, unchanged", async () => {
    const made = await withInbox();
    const pair = await made.inbox.pair();
    if (!pair) throw new Error("no pair");
    const sealed = await seal("the text", pair.publicKey, idOf(1));
    expect(await openSealed(sealed, idOf(1), pair)).toBe("the text");
    expect(await openSealed(sealed, idOf(2), pair)).toBeNull();
    expect(await openSealed(`${sealed.slice(0, -2)}${sealed.endsWith("AA") ? "BB" : "AA"}`, idOf(1), pair)).toBeNull();
    const other = await inboxStore(new IDBFactory()).pair();
    if (!other) throw new Error("no pair");
    expect(await openSealed(await seal("the text", other.publicKey, idOf(1)), idOf(1), pair)).toBeNull();
    expect(await openSealed("not sealed", idOf(1), pair)).toBeNull();
  });
});

describe("a quiz made while Quizmage was closed", () => {
  it("is opened, read again, added to the library and taken off the relay; the list and the library say so", async () => {
    const made = await withInbox();
    const socket = made.relay.last();
    socket.say({ t: "inbox", items: [await made.item(DRAFT)] });
    await vi.waitFor(() => { expect(socket.framesOf("took")).toEqual([{ t: "took", id: idOf(1) }]); });
    expect(await names(made)).toEqual(["Capitals"]);
    expect(socket.framesOf("dropped")).toEqual([]);
    expect(made.state.log.at(-1)).toMatchObject({ tool: "create_quiz", quiz: "Capitals", outcome: "done", closed: true });
    expect(made.fake.toasts.at(-1)?.message).toBe("Your assistant made a quiz while Quizmage was closed: Capitals");
    const line = made.state.app.host.querySelector("[data-agent-arrived]");
    expect(line?.querySelector("p")?.textContent).toBe("Your assistant made a quiz while Quizmage was closed: Capitals");
    expect([...(line?.querySelectorAll("button") ?? [])].map((button) => button.textContent || button.getAttribute("aria-label"))).toEqual([en.inboxOpen, en.inboxRemove, "Close"]);
    expect(await made.inbox.wasTaken(idOf(1))).toBe(true);
  });

  it("gets a free name when the library has one of its name already", async () => {
    const made = await withInbox();
    const socket = made.relay.last();
    socket.say({ t: "inbox", items: [await made.item(DRAFT, 1), await made.item(DRAFT, 2)] });
    await vi.waitFor(() => { expect(socket.framesOf("took")).toHaveLength(2); });
    expect((await names(made)).sort()).toEqual(["Capitals", "Capitals 2"]);
    expect(made.state.app.host.querySelectorAll("[data-agent-arrived]")).toHaveLength(2);
  });

  it("is dropped when it cannot be opened: nothing is added", async () => {
    const made = await withInbox();
    const socket = made.relay.last();
    const good = await made.item(DRAFT, 1);
    const other = await inboxStore(new IDBFactory()).pair();
    socket.say({ t: "inbox", items: [{ ...good, id: idOf(2) }, { id: idOf(3), sealed: await seal(JSON.stringify(DRAFT), other?.publicKey ?? "", idOf(3)), since: 1 }, { id: idOf(4), sealed: await seal("no JSON", made.publicKey, idOf(4)), since: 1 }] });
    await vi.waitFor(() => { expect(socket.framesOf("dropped").map((frame) => frame.id).sort()).toEqual([idOf(2), idOf(3), idOf(4)]); });
    expect(await names(made)).toEqual([]);
    expect(socket.framesOf("took")).toEqual([]);
    expect(made.state.app.host.querySelector("[data-agent-arrived]")).toBeNull();
  });

  it("is checked again here: what the relay let through wrongly is dropped, with the reason in the list only as not done", async () => {
    const made = await withInbox();
    const socket = made.relay.last();
    const tampered = [{ quiz: { name: "Broken", rounds: "none" } }, { quiz: { name: "Unknown round", rounds: [{ type: "bingo", name: "B", questions: [] }] } }, { nothing: true }, "a text", { quiz: DRAFT.quiz, more: 1 }];
    socket.say({ t: "inbox", items: await Promise.all(tampered.map((input, index) => made.item(input, index + 1))) });
    await vi.waitFor(() => { expect(socket.framesOf("dropped")).toHaveLength(tampered.length); });
    expect(await names(made)).toEqual([]);
    expect(socket.framesOf("took")).toEqual([]);
    expect(made.state.log.filter((entry) => entry.closed === true).map((entry) => entry.outcome)).toEqual(tampered.map(() => "notDone"));
  });

  it("whose clips alone are wrong is kept, each asked for in plain words: a relay of before audio and video lets them through (MD-10)", async () => {
    const made = await withInbox();
    const socket = made.relay.last();
    const questions = [{ q: "Whose anthem?", a: "Bulgaria", audio: { want: "The anthem", free: "https://youtube.com/x" } }, { q: "Which film?", a: "Jaws", video: { from: 9, to: 2 } }];
    socket.say({ t: "inbox", items: [await made.item({ quiz: { name: "Sounds", rounds: [{ name: "One", questions }] } }, 1), await made.item({ quiz: { name: "Wrong anyway", rounds: [{ name: "One", questions: [{ a: "!", audio: "x" }, { q: "?" }] }] } }, 2)] });
    await vi.waitFor(() => { expect(socket.framesOf("dropped")).toEqual([{ t: "dropped", id: idOf(2) }]); });
    expect(socket.framesOf("took")).toEqual([{ t: "took", id: idOf(1) }]);
    const [line] = await made.fake.store.list();
    const stored = await made.fake.store.get(line?.id ?? "");
    expect(stored.ok && wantedFiles(stored.quiz).map(({ wanted }) => wanted)).toEqual([{ type: "audio", what: "The anthem" }, { type: "video", what: "Which film?" }]);
  });

  it("waits while a game is on the stage and is added when the game ends", async () => {
    const made = await withInbox();
    const socket = made.relay.last();
    Object.assign(made.fake.app, { route: { screen: "play", quiz: "q" } });
    socket.say({ t: "inbox", items: [await made.item(DRAFT)] });
    await new Promise((resolve) => { setTimeout(resolve, GAME_CHECK_MS + 200); });
    expect(await names(made)).toEqual([]);
    expect([...socket.framesOf("took"), ...socket.framesOf("dropped")]).toEqual([]);
    Object.assign(made.fake.app, { route: { screen: "library" } });
    await vi.waitFor(() => { expect(socket.framesOf("took")).toHaveLength(1); }, { timeout: GAME_CHECK_MS * 3 });
    expect(await names(made)).toEqual(["Capitals"]);
  });

  it("is added once when the relay hands it over again: the second time it is only taken", async () => {
    const made = await withInbox();
    const item = await made.item(DRAFT);
    made.relay.last().say({ t: "inbox", items: [item] });
    await vi.waitFor(() => { expect(made.relay.last().framesOf("took")).toHaveLength(1); });
    // The link is lost and comes back; the relay did not hear the `took`.
    made.relay.last().lose();
    await vi.waitFor(() => { expect(made.relay.sockets).toHaveLength(2); });
    const again = made.relay.last();
    again.open();
    again.say({ t: "welcome" });
    again.say({ t: "inbox", items: [item] });
    await vi.waitFor(() => { expect(again.framesOf("took")).toEqual([{ t: "took", id: item.id }]); });
    expect(await names(made)).toEqual(["Capitals"]);
  });

  it("is added without a picture that does not exist, and the line says so: no assistant is there to fix it", async () => {
    // Every source answers "nothing by that name".
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({})));
    try {
      const made = await withInbox();
      const socket = made.relay.last();
      const quiz = { name: "Towers", language: "en", rounds: [{ name: "Europe", questions: [{ q: "Which tower is this?", a: "The Eiffel Tower", picture: "No Such Article Anywhere" }, { q: "The capital of Italy?", a: "Rome" }] }] };
      socket.say({ t: "inbox", items: [await made.item({ quiz })] });
      await vi.waitFor(() => { expect(socket.framesOf("took")).toHaveLength(1); });
      const stored = await made.fake.store.get(made.state.arrived[0]?.quizId ?? "");
      if (!stored.ok) throw new Error("the quiz is not in the library");
      expect(stored.quiz.rounds[0]?.questions.map((question) => [question.kind, question.media])).toEqual([["text", undefined], ["text", undefined]]);
      expect(stored.media).toEqual([]);
      expect(made.state.arrived[0]?.isShort).toBe(true);
      expect(made.state.app.host.querySelector("[data-agent-arrived] p")?.textContent).toBe(`Your assistant made a quiz while Quizmage was closed: Towers ${en.inboxShort}`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("stays at the relay when the session ended before it could be kept", async () => {
    const made = await withInbox();
    const socket = made.relay.last();
    const item = await made.item(DRAFT);
    made.state.session?.stop();
    socket.say({ t: "inbox", items: [item] });
    await settle();
    expect(await names(made)).toEqual([]);
    expect([...socket.framesOf("took"), ...socket.framesOf("dropped")]).toEqual([]);
  });
});

describe("the library's line", () => {
  async function arrived(): Promise<Awaited<ReturnType<typeof withInbox>> & { readonly quizId: string; line(): Element | null; press(hook: string): void }> {
    const made = await withInbox();
    made.relay.last().say({ t: "inbox", items: [await made.item(DRAFT)] });
    await vi.waitFor(() => { expect(made.state.arrived).toHaveLength(1); });
    made.fake.app.library = await made.fake.store.list();
    const line = (): Element | null => made.state.app.host.querySelector("[data-agent-arrived]");
    return { ...made, quizId: made.state.arrived[0]?.quizId ?? "", line, press: (hook) => { line()?.querySelector<HTMLButtonElement>(`[data-agent-arrived-${hook}]`)?.click(); } };
  }

  it("opens the quiz with Open and goes away", async () => {
    const made = await arrived();
    made.press("open");
    expect(made.opened).toEqual([{ screen: "quiz", quiz: made.quizId }]);
    expect(made.line()).toBeNull();
    expect(await names(made)).toEqual(["Capitals"]);
  });

  it("deletes the quiz with Remove as the library does: the toast offers Undo, and Undo brings it back", async () => {
    const made = await arrived();
    made.press("remove");
    await vi.waitFor(async () => { expect(await names(made)).toEqual([]); });
    await vi.waitFor(() => { expect(made.line()).toBeNull(); });
    const toast = made.fake.toasts.at(-1);
    expect(toast?.message).toContain("Capitals");
    toast?.undo?.();
    await vi.waitFor(async () => { expect(await names(made)).toEqual(["Capitals"]); });
  });

  it("is put away with its close button, and the quiz stays", async () => {
    const made = await arrived();
    made.press("close");
    expect(made.line()).toBeNull();
    expect(await names(made)).toEqual(["Capitals"]);
  });

  /**
   * What a page that is loaded right after a press would read: a reading asked for in the very turn of the press, on a
   * connection of its own. The browser runs a database's transactions in the order they were made, so it tells of the
   * line's end only when that write was begun in the press itself — a write begun any later can be lost to a reload.
   */
  async function readAtOnce(made: Awaited<ReturnType<typeof arrived>>, hook: string): Promise<unknown> {
    await vi.waitFor(async () => { expect(await made.inbox.lines()).toHaveLength(1); });
    const opening = made.factory.open(INBOX_DB_NAME);
    await new Promise((resolve) => { opening.addEventListener("success", resolve); });
    made.press(hook);
    const reading = opening.result.transaction("inbox").objectStore("inbox").get("arrived");
    await new Promise((resolve) => { reading.addEventListener("success", resolve); });
    opening.result.close();
    return reading.result;
  }

  it("is closed for good in the very turn of the press: a reload right after ✕ or Open does not bring it back", async () => {
    for (const hook of ["close", "open"]) {
      const made = await arrived();
      expect(await readAtOnce(made, hook), hook).toBeUndefined();
      expect(made.line(), hook).toBeNull();
      // And a page opened after it has no line.
      const again = await withInbox({ factory: made.factory });
      await settle();
      expect(again.state.arrived, hook).toEqual([]);
    }
  });

  it("is closed at once also on the page that only read the lines of an earlier visit", async () => {
    const first = await arrived();
    await vi.waitFor(async () => { expect(await first.inbox.lines()).toHaveLength(1); });
    const again = await withInbox({ factory: first.factory });
    again.fake.app.library = await first.fake.store.list();
    await vi.waitFor(() => { expect(again.state.arrived).toHaveLength(1); });
    again.state.app.host.append(document.createElement("section"));
    const line = (): Element | null => again.state.app.host.querySelector("[data-agent-arrived]");
    await vi.waitFor(() => { expect(line()).not.toBeNull(); });
    const press = (hook: string): void => { line()?.querySelector<HTMLButtonElement>(`[data-agent-arrived-${hook}]`)?.click(); };
    expect(await readAtOnce({ ...again, quizId: first.quizId, line, press }, "close")).toBeUndefined();
  });

  it("shows only in the library and is the assistant's own element: a drawing of the screen keeps it", async () => {
    const made = await arrived();
    expect(made.state.notice).not.toBeNull();
    made.state.app.host.replaceChildren(document.createElement("section"));
    await vi.waitFor(() => { expect(made.line()).not.toBeNull(); });
    Object.assign(made.fake.app, { route: { screen: "quiz", quiz: made.quizId } });
    made.state.app.host.replaceChildren(document.createElement("section"));
    await vi.waitFor(() => { expect(made.line()).toBeNull(); });
    expect(made.state.notice).toBeNull();
  });
});

// The review of 2026-12-23 (S3, S4, S7, S8). Each of these failed on the code before it, but the two marked "holds".
describe("after the inbox's review", () => {
  const WITH_PICTURE = { quiz: { name: "Towers", language: "en", rounds: [{ name: "Europe", questions: [{ q: "Which tower is this?", a: "The Eiffel Tower", picture: "Eiffel Tower" }] }] } };
  /** A quiz whose every question names a picture. */
  const pictured = (count: number): unknown => ({ quiz: { name: "Many", language: "en", rounds: [{ name: "One", questions: Array.from({ length: count }, (_, n) => ({ q: `Question ${String(n)}?`, a: "Yes", picture: `Article ${String(n)}` })) }] } });
  /** A fetcher that hands every picture it is asked for over as a three-byte file. */
  const found: typeof fetchPictures = (pictures) => Promise.resolve({ ok: true, issues: [], entries: pictures.map((one) => ({ id: one.id, type: "image", mime: "image/jpeg", name: "p.jpg", bytes: 3, width: 4, height: 3 })), files: new Map(pictures.map((one) => [one.id, new Blob(["abc"], { type: "image/jpeg" })])) });
  /** A fetcher that answers only when the test says so (or its signal ends it). */
  function held(): { readonly fetch: typeof fetchPictures; readonly asked: number[]; release(): void } {
    const waiting: (() => void)[] = [];
    const asked: number[] = [];
    return {
      asked,
      fetch: (pictures, used, signal, progress) => new Promise<PictureOutcome>((resolve) => {
        asked.push(pictures.length);
        waiting.push(() => { void found(pictures, used, signal, progress).then(resolve); });
        signal.addEventListener("abort", () => { resolve({ ok: false, reason: "stopped" }); }, { once: true });
      }),
      release: () => { for (const go of waiting.splice(0)) go(); },
    };
  }

  it("S7: Stop stops the quizzes that already wait for their turn — also while another door keeps the session", async () => {
    const pictures = held();
    const made = await withInbox({ pictures: { fetch: pictures.fetch } });
    // Another door (the browser's own assistant) holds the same session: Stop here does not end it.
    const { joinSession } = await import("../src/agent/session.ts");
    joinSession(made.state, "browser");
    const socket = made.relay.last();
    socket.say({ t: "inbox", items: [await made.item(WITH_PICTURE, 1), await made.item(DRAFT, 2)] });
    await vi.waitFor(() => { expect(pictures.asked).toEqual([1]); });
    made.door.stop();
    expect(made.state.session).not.toBeNull();
    pictures.release();
    await settle();
    await settle();
    expect(await names(made)).toEqual([]);
    expect(socket.framesOf("took")).toEqual([]);
    expect(made.state.arrived).toEqual([]);
  });

  it("S7: a quiz gets its id from the item, so a page closed between keeping it and telling the relay does not add it twice", async () => {
    expect(await quizIdOf(idOf(1))).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
    expect(await quizIdOf(idOf(1))).toBe(await quizIdOf(idOf(1)));
    expect(await quizIdOf(idOf(2))).not.toBe(await quizIdOf(idOf(1)));
    const made = await withInbox();
    const socket = made.relay.last();
    // The page dies right after the quiz is stored: the id is not remembered as taken, and the relay hears nothing.
    const noteTaken = made.inbox.noteTaken.bind(made.inbox);
    Object.assign(made.inbox, { noteTaken: () => Promise.reject(new Error("the page was closed")) });
    socket.say({ t: "inbox", items: [await made.item(DRAFT)] });
    await vi.waitFor(async () => { expect(await names(made)).toEqual(["Capitals"]); });
    await settle();
    expect(socket.framesOf("took")).toEqual([]);
    expect((await made.fake.store.list()).map((line) => line.id)).toEqual([await quizIdOf(idOf(1))]);
    // The next link: the relay hands the same item over again, and the quiz is there under the item's own id.
    Object.assign(made.inbox, { noteTaken });
    socket.say({ t: "inbox", items: [await made.item(DRAFT)] });
    await vi.waitFor(() => { expect(socket.framesOf("took")).toEqual([{ t: "took", id: idOf(1) }]); });
    expect(await names(made)).toEqual(["Capitals"]);
    expect(made.state.arrived.map((one) => one.name)).toEqual(["Capitals"]);
  });

  it("the arrival's line is stored before the relay is told: a tab closed in that moment keeps the quiz and its line (review)", async () => {
    const made = await withInbox();
    const socket = made.relay.last();
    const keepLines = made.inbox.keepLines.bind(made.inbox);
    const tookWhenStored: number[] = [];
    Object.assign(made.inbox, { keepLines: (lines: Parameters<InboxStore["keepLines"]>[0]) => {
      tookWhenStored.push(socket.framesOf("took").length);
      return keepLines(lines);
    } });
    socket.say({ t: "inbox", items: [await made.item(DRAFT)] });
    await vi.waitFor(() => { expect(socket.framesOf("took")).toHaveLength(1); });
    expect(tookWhenStored).toEqual([0]);
    expect((await made.inbox.lines()).map((line) => line.name)).toEqual(["Capitals"]);
  });

  it("a quiz made while Quizmage was closed names at most INBOX_CLIPS_MAX free clips: for the rest the person is asked (review B3)", () => {
    const { env } = fakeApp();
    let quiz = pubNight(env);
    const roundId = quiz.rounds[0]?.id ?? "";
    while (quiz.rounds[0] && quiz.rounds[0].questions.length < INBOX_CLIPS_MAX + 3) quiz = addQuestion(quiz, roundId, {}, env);
    for (const [index, question] of (quiz.rounds[0]?.questions ?? []).entries()) quiz = setWanted(quiz, question.id, "question", { type: "audio", what: `Sound ${String(index)}`, free: { file: `File:S${String(index)}.ogg` } }, env);
    const capped = wantedFiles(capClips(quiz), env.registries);
    expect(capped).toHaveLength(INBOX_CLIPS_MAX + 3);
    expect(capped.map(({ wanted }) => wanted.free !== undefined)).toEqual([...Array.from({ length: INBOX_CLIPS_MAX }, () => true), false, false, false]);
    expect(capped.at(-1)?.wanted).toEqual({ type: "audio", what: `Sound ${String(INBOX_CLIPS_MAX + 2)}` });
  });

  it("S3: Disconnect next to one assistant stops what that assistant left waiting; another assistant's quiz is added", async () => {
    const pictures = held();
    const made = await withInbox({ pictures: { fetch: pictures.fetch } });
    const socket = made.relay.last();
    socket.say({ t: "inbox", items: [await made.item(WITH_PICTURE, 1, { link: "sign-in-number-one", host: "claude.ai" }), await made.item(DRAFT, 2, { link: "sign-in-number-two", host: "chatgpt.com" })] });
    await vi.waitFor(() => { expect(pictures.asked).toEqual([1]); });
    made.door.drop("sign-in-number-one");
    pictures.release();
    await vi.waitFor(() => { expect(socket.framesOf("took")).toEqual([{ t: "took", id: idOf(2) }]); });
    expect(await names(made)).toEqual(["Capitals"]);
    expect(made.state.app.host.querySelector("[data-agent-arrived] p")?.textContent).toBe("chatgpt.com made a quiz while Quizmage was closed: Capitals");
  });

  it("S4: pictures are fetched before the quiz's turn — a live call is answered meanwhile — and a slow source ends in a quiz without them", async () => {
    const pictures = held();
    const made = await withInbox({ pictures: { fetch: pictures.fetch, picturesWait: 500 } });
    const socket = made.relay.last();
    socket.say({ t: "inbox", items: [await made.item(WITH_PICTURE)] });
    await vi.waitFor(() => { expect(pictures.asked).toEqual([1]); });
    socket.say({ t: "call", id: "live-call-1", name: "list_quizzes", input: {} });
    await vi.waitFor(() => { expect(socket.framesOf("result").map((frame) => [frame.id, frame.ok])).toEqual([["live-call-1", true]]); });
    expect(socket.framesOf("took")).toEqual([]);
    // The source never answers: after the wait the quiz is kept as a text quiz, once, and is not tried again.
    await vi.waitFor(() => { expect(socket.framesOf("took")).toEqual([{ t: "took", id: idOf(1) }]); });
    const stored = await made.fake.store.get(await quizIdOf(idOf(1)));
    if (!stored.ok) throw new Error("the quiz is not in the library");
    expect(stored.quiz.rounds[0]?.questions.map((question) => [question.kind, question.media])).toEqual([["text", undefined]]);
    expect(made.state.arrived[0]?.isShort).toBe(true);
    expect(pictures.asked).toEqual([1]);
  });

  it("S4: what was fetched before a source failed is kept, and no more pictures are asked for than a waiting quiz may name", async () => {
    const asked: number[] = [];
    const fetch: typeof fetchPictures = (list, used, signal, progress) => {
      asked.push(list.length);
      return asked.length === 1 ? found(list, used, signal, progress) : Promise.resolve({ ok: false, reason: "offline" });
    };
    const made = await withInbox({ pictures: { fetch } });
    const socket = made.relay.last();
    socket.say({ t: "inbox", items: [await made.item(pictured(PICTURES_AT_A_TIME + 2), 1), await made.item(pictured(45), 2)] });
    await vi.waitFor(() => { expect(socket.framesOf("took")).toHaveLength(2); });
    const stored = await made.fake.store.get(await quizIdOf(idOf(1)));
    if (!stored.ok) throw new Error("the quiz is not in the library");
    expect(stored.media).toHaveLength(PICTURES_AT_A_TIME);
    expect(stored.quiz.rounds[0]?.questions.map((question) => question.kind)).toEqual([...Array.from({ length: PICTURES_AT_A_TIME }, () => "picture"), "text", "text"]);
    expect(made.state.arrived.map((one) => one.isShort)).toEqual([true, true]);
    expect(asked).toEqual([PICTURES_AT_A_TIME, 2, PICTURES_AT_A_TIME]);
  });

  it("S4: a waiting quiz names at most forty pictures here too (the relay refuses more): the rest is left out", async () => {
    const asked: number[] = [];
    const made = await withInbox({ pictures: { fetch: (list, ...rest) => { asked.push(list.length); return found(list, ...rest); } } });
    const socket = made.relay.last();
    socket.say({ t: "inbox", items: [await made.item(pictured(45))] });
    await vi.waitFor(() => { expect(socket.framesOf("took")).toHaveLength(1); });
    expect(asked.reduce((sum, one) => sum + one, 0)).toBe(40);
    const stored = await made.fake.store.get(await quizIdOf(idOf(1)));
    expect(stored.ok && stored.media.length).toBe(40);
    expect(made.state.arrived[0]?.isShort).toBe(true);
  });

  it("S8: after a reload the library still says which quiz came and from whom, until Open, Remove or Close", async () => {
    const factory = new IDBFactory();
    const first = await withInbox({ factory });
    first.relay.last().say({ t: "inbox", items: [await first.item(DRAFT, 1, { link: "sign-in-number-one", host: "claude.ai" })] });
    await vi.waitFor(() => { expect(first.relay.last().framesOf("took")).toHaveLength(1); });
    expect(await first.inbox.lines()).toEqual([{ quizId: await quizIdOf(idOf(1)), name: "Capitals", isShort: false, host: "claude.ai" }]);
    // The next visit: a new page over the same device (its storage) and the same library.
    const page = fakeApp();
    const kept = await first.fake.store.get(await quizIdOf(idOf(1)));
    if (!kept.ok) throw new Error("the quiz is not in the library");
    await page.store.put(kept.quiz, []);
    const again = await withInbox({ factory, fake: page });
    again.fake.app.library = await again.fake.store.list();
    again.state.app.host.append(document.createElement("section"));
    await vi.waitFor(() => { expect(again.state.app.host.querySelector("[data-agent-arrived] p")?.textContent).toBe("claude.ai made a quiz while Quizmage was closed: Capitals"); });
    // Stop ends the pair, not the line: the quiz is in the library and the person has not been told for good.
    again.door.stop();
    await again.inbox.clear();
    expect(await again.inbox.lines()).toHaveLength(1);
    expect((await factory.databases()).map((one) => one.name)).toEqual([INBOX_DB_NAME]);
    again.state.app.host.querySelector<HTMLButtonElement>("[data-agent-arrived-close]")?.click();
    await vi.waitFor(async () => { expect(await again.inbox.lines()).toEqual([]); });
    const third = await withInbox({ factory });
    await settle();
    expect(third.state.arrived).toEqual([]);
    // With no line left, Stop takes the whole database away, as before.
    third.door.stop();
    await third.inbox.clear();
    expect(await factory.databases()).toEqual([]);
  });

  it("S8 holds: a device that never had an inbox gets no database from the lines' reading", async () => {
    const factory = new IDBFactory();
    const store = inboxStore(factory);
    expect(await store.lines()).toEqual([]);
    await store.keepLines([]);
    expect(await factory.databases()).toEqual([]);
  });
});
