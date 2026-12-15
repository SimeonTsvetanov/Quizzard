// @vitest-environment jsdom
// A room of a newer protocol version (SPEC B5 (b); online ARCHITECTURE §4 "Version (B5)"; PLAN ON-B5): the room writes its
// `bye version` in its own version, which the link's reader drops — the page still reads it (newer-room.ts), reloads once
// with `?v=<the room's version>` and the PIN, stops trying the room, shows "out of date" the second time, and never
// reloads in the middle of a question.
import { ONLINE_MARK, PROTOCOL, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEWER_BYE_MAX_CHARS, newerRoomVersion, watchNewerRoom } from "../src/phone/newer-room.ts";
import { JOIN_KEY, RELOAD_KEY } from "../src/phone/storage.ts";
import { FakeSocket } from "./fake-socket.ts";
import { closePages, openPage, press, settle, titleOf, typeInto } from "./phone-page.ts";
import { PhoneRoom, ROOM_PIN } from "./phone-room.ts";

const NEWER = PROTOCOL + 1;
const OUTDATED = "This page is out of date";
const newerBye = (v = NEWER): string => wrapFrame({ t: "bye", why: "version" }, v);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  closePages();
  vi.useRealTimers();
});

/** A page whose team "Owls" joined the room with the duck. */
async function joined(room: PhoneRoom): Promise<ReturnType<typeof openPage>> {
  const opened = openPage(room, { hash: `#${ROOM_PIN}` });
  await settle(room);
  typeInto(opened.root.querySelector<HTMLInputElement>("input[name=team]"), "Owls");
  opened.root.querySelector<HTMLButtonElement>(".join-hero:nth-child(6)")?.click();
  press(opened.root, "Join the game");
  await settle(room);
  return opened;
}

describe("newerRoomVersion", () => {
  it("reads a newer room's `bye version` and its version", () => {
    expect(newerRoomVersion(newerBye())).toBe(NEWER);
    expect(newerRoomVersion(newerBye(NEWER + 7))).toBe(NEWER + 7);
  });

  it("passes over everything else", () => {
    expect(newerRoomVersion(wrapFrame({ t: "bye", why: "version" }, PROTOCOL))).toBeNull();
    expect(newerRoomVersion(wrapFrame({ t: "bye", why: "version" }, PROTOCOL - 1))).toBeNull();
    expect(newerRoomVersion(wrapFrame({ t: "bye", why: "ended" }, NEWER))).toBeNull();
    expect(newerRoomVersion(JSON.stringify({ mark: "other", v: NEWER, t: "bye", why: "version" }))).toBeNull();
    expect(newerRoomVersion(JSON.stringify({ mark: ONLINE_MARK, v: NEWER + 0.5, t: "bye", why: "version" }))).toBeNull();
    expect(newerRoomVersion(`${newerBye()}${" ".repeat(NEWER_BYE_MAX_CHARS)}`)).toBeNull();
    expect(newerRoomVersion("ping")).toBeNull();
    expect(newerRoomVersion("null")).toBeNull();
    expect(newerRoomVersion(42)).toBeNull();
  });

  it("never throws, and returns only a safe integer above this page's version", () => {
    fc.assert(fc.property(fc.oneof(fc.string(), fc.json(), fc.anything()), (data) => {
      const v = newerRoomVersion(data);
      return v === null || (Number.isSafeInteger(v) && v > PROTOCOL);
    }));
    fc.assert(fc.property(fc.integer({ min: -5, max: 1_000_000 }), (v) => newerRoomVersion(newerBye(v)) === (v > PROTOCOL ? v : null)));
  });
});

describe("watchNewerRoom", () => {
  it("hands the link every event, and tells a newer room's `bye` after the link saw it", () => {
    const socket = new FakeSocket("ws://room");
    const order: string[] = [];
    const watched = watchNewerRoom(socket, (v) => { order.push(`newer ${String(v)}`); });
    watched.onopen = () => { order.push("open"); };
    watched.onmessage = (event) => { order.push(`message ${String(String(event.data).length)}`); };
    watched.onclose = () => { order.push("close"); };
    socket.open();
    expect(watched.readyState).toBe(1);
    socket.hear("ping");
    socket.hear(newerBye());
    watched.send("pong");
    watched.close(1000);
    socket.drop(1000);
    expect(order).toEqual(["open", "message 4", `message ${String(newerBye().length)}`, `newer ${String(NEWER)}`, "close"]);
    expect(socket.sent).toEqual(["pong"]);
    expect(socket.closedWith).toBe(1000);
  });
});

describe("the page and a newer room (B5)", () => {
  it("reloads once into the room's version with the PIN, and tries the room no more", async () => {
    const room = new PhoneRoom();
    const { replace } = openPage(room, { hash: `#${ROOM_PIN}` });
    await settle(room);
    room.sockets[0]?.hear(newerBye());
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(`/join/?v=${String(NEWER)}#${ROOM_PIN}`);
    expect(sessionStorage.getItem(RELOAD_KEY)).toBe("1");
    expect(room.sockets[0]?.closedWith).toBeDefined();
    room.sockets[0]?.drop(1000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(room.sockets).toHaveLength(1);
  });

  it("the second time says the page is out of date, and does not loop", async () => {
    sessionStorage.setItem(RELOAD_KEY, "1");
    const room = new PhoneRoom();
    const { root, replace } = openPage(room, { hash: `#${ROOM_PIN}` });
    await settle(room);
    room.sockets[0]?.hear(newerBye());
    await settle(room);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(replace).not.toHaveBeenCalled();
    expect(titleOf(root)).toBe(OUTDATED);
    expect(room.sockets).toHaveLength(1);
  });

  it("never reloads in the middle of a question: out of date, the seat kept for a reload by hand", async () => {
    const room = new PhoneRoom();
    const { root, replace } = await joined(room);
    room.show({ at: "question", q: { id: "q1", no: 1, of: 2, text: "Who?", type: "open" }, clock: null });
    await settle(room);
    expect(titleOf(root)).toBe("Who?");
    room.sockets.at(-1)?.hear(newerBye());
    await settle(room);
    expect(replace).not.toHaveBeenCalled();
    expect(titleOf(root)).toBe(OUTDATED);
    expect(localStorage.getItem(JOIN_KEY)).not.toBeNull();
    press(root, "Reload");
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("nor for a `bye version` in its own version in the middle of a question", async () => {
    const room = new PhoneRoom();
    const { root, replace } = await joined(room);
    room.show({ at: "question", q: { id: "q1", no: 1, of: 2, text: "Who?", type: "open" }, clock: null });
    await settle(room);
    room.sockets.at(-1)?.hear(wrapFrame({ t: "bye", why: "version" }));
    await settle(room);
    expect(replace).not.toHaveBeenCalled();
    expect(titleOf(root)).toBe(OUTDATED);
  });

  it("in the lobby, with a seat, it reloads once and comes back to the seat", async () => {
    const room = new PhoneRoom();
    const { replace } = await joined(room);
    room.sockets.at(-1)?.hear(newerBye());
    expect(replace).toHaveBeenCalledWith(`/join/?v=${String(NEWER)}#${ROOM_PIN}`);
    expect(localStorage.getItem(JOIN_KEY)).not.toBeNull();
  });
});
