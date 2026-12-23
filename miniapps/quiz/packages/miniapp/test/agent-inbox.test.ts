// @vitest-environment jsdom
// The inbox on the app's side (agent/inbox.ts, storage/agent-inbox.ts, agent/inbox-notice.ts; agents SPEC §4d),
// against a fake relay and fake-indexeddb: the device's key pair and its public half in the `hello`, a waiting quiz
// opened, read again and added with `took`, what cannot be opened or read `dropped`, nothing added over a game, a
// quiz handed over twice added once, the library's line with "Open" and "Remove", and the pair's end at "Stop".
import { type InboxItem, SEAL_INFO, SEAL_NONCE_BYTES, base64url, fromBase64url, isInboxKey, sealSalt, writeSealed } from "@simeonts/quizzard-quiz-agent-link";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { GAME_CHECK_MS, openSealed } from "../src/agent/inbox.ts";
import { mountNotice } from "../src/agent/inbox-notice.ts";
import { AGENT_WORDS } from "../src/i18n/agent.ts";
import { type InboxStore, inboxStore } from "../src/storage/agent-inbox.ts";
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

/** A door that is on, over a device that can keep an inbox pair, with the library's lines mounted. */
async function withInbox(): Promise<Made & { readonly inbox: InboxStore; readonly publicKey: string; readonly opened: unknown[]; item(input: unknown, number?: number): Promise<InboxItem> }> {
  const inbox = inboxStore(new IDBFactory());
  const made = await connected({ inbox });
  const opened: unknown[] = [];
  Object.assign(made.fake.app, { open: (route: unknown) => { opened.push(route); } });
  mountNotice(made.state);
  const publicKey = made.relay.last().framesOf("hello")[0]?.inboxKey ?? "";
  return { ...made, inbox, publicKey, opened, item: async (input, number = 1) => ({ id: idOf(number), sealed: await seal(JSON.stringify(input), publicKey, idOf(number)), since: made.relay.now }) };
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
